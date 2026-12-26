"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  createModulesData, type ClientRow, type ContractRow,
  type ContractSignatureRow,
} from "@/lib/data/modules";
import {
  SIGNATURE_LINK_TTL_MINUTES, signatureLinkState,
  type SignatureLinkState,
} from "@/lib/domain/contract-signature";
import { ModuleState, brl, useModuleLoad } from "./shared";

interface SignaturesData {
  contracts: ContractRow[];
  clients: ClientRow[];
  signatures: ContractSignatureRow[];
}

const STATE_LABEL: Record<SignatureLinkState, string> = {
  active: "Link ativo, aguardando assinatura",
  expired: "Link expirado",
  signed: "Assinado",
  revoked: "Link substituído",
};

const dateTime = (iso: string) => new Date(iso).toLocaleString("pt-BR");

/**
 * Aba própria de assinatura de contratos: gera o link único temporário
 * (15 minutos) de cada contrato, mostra quem já assinou e quem está
 * aguardando. O cliente assina na página pública do link, com todas as
 * cláusulas, desenho da assinatura, caixas de aceite e download do PDF
 * assinado ao finalizar.
 */
export function ContractSignaturesModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad<SignaturesData>(async () => {
    const [contracts, clients, signatures] = await Promise.all([
      db.listContracts(), db.listClients(), db.listContractSignatures(),
    ]);
    return {
      data: {
        contracts: contracts.data,
        clients: clients.data,
        signatures: signatures.data,
      },
      configured: contracts.configured,
      error: contracts.error ?? signatures.error,
    };
  }, { contracts: [], clients: [], signatures: [] });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<{
    contractId: string; url: string; expiresAt: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const clientName = (contract: ContractRow) =>
    state.data.clients.find((c) => c.id === contract.client_id)?.company_name
    ?? "Cliente";

  const signaturesOf = (contractId: string) => state.data.signatures
    .filter((s) => s.contract_id === contractId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const signedOf = (contractId: string) =>
    signaturesOf(contractId).find((s) => s.signed_at) ?? null;

  const latestOf = (contractId: string) => signaturesOf(contractId)[0] ?? null;

  const signedCount = state.data.contracts
    .filter((c) => signedOf(c.id)).length;
  const waitingCount = state.data.contracts.filter((c) => {
    const latest = latestOf(c.id);
    return latest && signatureLinkState(latest) === "active";
  }).length;

  async function generate(contract: ContractRow) {
    setBusyId(contract.id);
    setActionError(null);
    setCopied(false);
    try {
      const response = await fetch(
        `/api/contracts/${contract.id}/signature-link`, { method: "POST" });
      const body = await response.json().catch(() => ({})) as {
        ok?: boolean; url?: string; expiresAt?: string; error?: string;
      };
      if (!body.ok || !body.url) {
        setActionError(body.error ?? "Falha ao gerar o link de assinatura.");
        return;
      }
      setGenerated({
        contractId: contract.id,
        url: body.url,
        expiresAt: body.expiresAt ?? "",
      });
      await navigator.clipboard.writeText(body.url)
        .then(() => setCopied(true)).catch(() => undefined);
      state.reload();
    } catch {
      setActionError("Falha ao gerar o link de assinatura.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Link único temporário</p>
        <h1>Assinatura de contratos</h1>
        <p className="lead">
          Gere o link e mande para o cliente: ele lê todas as cláusulas,
          desenha a assinatura, marca os aceites e finaliza. O link vale{" "}
          {SIGNATURE_LINK_TTL_MINUTES} minutos, expira se ele não assinar e
          deixa de funcionar depois da assinatura — ao finalizar, ele baixa
          o contrato assinado em PDF na mesma tela.
        </p>
      </header>

      <ModuleState {...state}
        empty={state.data.contracts.length === 0}
        emptyTitle="Nenhum contrato ainda"
        emptyText="Feche um cliente em Contratos e o contrato aparece aqui para gerar o link de assinatura." />
      {actionError && (
        <p className="alert alert-error" role="alert">{actionError}</p>
      )}

      {!state.loading && state.configured && !state.error
        && state.data.contracts.length > 0 && (
        <>
          <section className="card compact-card">
            <p className="note">
              {signedCount} contrato(s) assinado(s) · {waitingCount} link(s)
              ativo(s) aguardando assinatura. Gerar um link novo invalida o
              anterior do mesmo contrato.
            </p>
          </section>

          <section className="card">
            <h2>Contratos ({state.data.contracts.length})</h2>
            <ul className="rows">
              {state.data.contracts.map((contract) => {
                const signed = signedOf(contract.id);
                const latest = latestOf(contract.id);
                const linkState = latest ? signatureLinkState(latest) : null;
                const canGenerate = !signed
                  && contract.status !== "cancelado"
                  && Boolean(contract.markdown?.trim());
                return (
                  <li key={contract.id} className="row">
                    <span>
                      <strong>{clientName(contract)}</strong>
                      <small>
                        {" · "}
                        {contract.total_amount != null
                          ? brl(Number(contract.total_amount))
                          : "sem valor"}
                        {" · "}
                        {signed
                          ? `Assinado por ${signed.signer_name ?? "cliente"} em ${dateTime(signed.signed_at!)}`
                          : linkState
                            ? `${STATE_LABEL[linkState]}`
                              + (linkState === "active"
                                ? ` · expira às ${new Date(latest!.expires_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
                                : "")
                            : "Sem link de assinatura ainda"}
                        {contract.status === "cancelado"
                          ? " · contrato cancelado" : ""}
                        {!contract.markdown?.trim()
                          ? " · cláusulas ainda não geradas" : ""}
                      </small>
                      {generated?.contractId === contract.id && (
                        <small>
                          Link gerado{copied ? " e copiado" : ""}, válido até{" "}
                          {dateTime(generated.expiresAt)}: {generated.url}
                        </small>
                      )}
                    </span>
                    <span className="actions">
                      {generated?.contractId === contract.id && (
                        <>
                          <button type="button" className="btn btn-ghost"
                            onClick={async () => {
                              await navigator.clipboard
                                .writeText(generated.url)
                                .then(() => setCopied(true))
                                .catch(() => undefined);
                            }}>
                            {copied ? "Copiado" : "Copiar link"}
                          </button>
                          <a className="btn btn-ghost" href={generated.url}
                            target="_blank" rel="noreferrer">
                            Abrir
                          </a>
                        </>
                      )}
                      {canGenerate && (
                        <button type="button" className="btn btn-secondary"
                          disabled={busyId === contract.id}
                          onClick={() => void generate(contract)}>
                          {busyId === contract.id
                            ? "Gerando…"
                            : latest
                              ? "Gerar novo link"
                              : "Gerar link de assinatura"}
                        </button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="note">
              Contrato novo nasce em{" "}
              <Link href="/contratos">Contratos</Link>. A assinatura por
              link é registro simples de aceite (nome, desenho, data/hora e
              IP); provedor jurídico de assinatura eletrônica segue
              pendente de contratação.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
