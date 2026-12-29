"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  createModulesData, type ClientRow, type ContractRow,
  type ContractSignatureRow,
} from "@/lib/data/modules";
import {
  SIGNATURE_LINK_TTL_MINUTES, signatureLinkState,
  type SignatureLinkState,
} from "@/lib/domain/contract-signature";
import { contractNumberLabel } from "@/lib/domain/contract-document";
import { friendlyError } from "@/lib/domain/display-text";
import { confirmar } from "@/components/ui/confirm";
import { StatusBadge } from "@/components/ui";
import { CompactCard, CompactGrid, CompactTools, useCompactList } from "./CompactList";
import { ContractBox } from "./ContractView";
import { ModuleState, brl, useModuleLoad } from "./shared";

interface SignaturesData {
  contracts: ContractRow[];
  clients: ClientRow[];
  signatures: ContractSignatureRow[];
}

const STATE_LABEL: Record<SignatureLinkState, string> = {
  active: "Aguardando assinatura",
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
  const [openContract, setOpenContract] = useState<string | null>(null);
  // Vindo de Contratos: /assinatura-contratos?contrato=<id> mostra só ele.
  const wanted = useSyncExternalStore(() => () => {},
    () => new URLSearchParams(window.location.search).get("contrato"), () => null);
  const [showAll, setShowAll] = useState(false);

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

  const only = !showAll && wanted
    && state.data.contracts.some((c) => c.id === wanted) ? wanted : null;
  const list = useCompactList(state.data.contracts.filter((c) => !only || c.id === only), {
    search: (c) => [clientName(c),
      contractNumberLabel(c.contract_number, c.created_at)].join(" "),
    filter: (c) => {
      const latest = latestOf(c.id);
      return signedOf(c.id) ? "signed" : latest ? signatureLinkState(latest) : "none";
    },
  });

  async function generate(contract: ContractRow) {
    setBusyId(contract.id);
    setActionError(null);
    setCopied(false);
    try {
      const document = await db.getContractBundle(contract.id);
      if (document.error !== undefined) { setActionError(document.error); return; }
      const missing = document.data.pendencies.map((p) => p.field);
      if (missing.length > 0 && !await confirmar(
        `Faltam dados no contrato: ${missing.join(", ")}. Gerar o link mesmo assim?`)) {
        return;
      }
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
        <p className="alert alert-error" role="alert">{friendlyError(actionError)}</p>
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
            {only
              ? <p><button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => setShowAll(true)}>Ver todos os contratos</button></p>
              : (
                <CompactTools list={list} label="Buscar contrato" filterLabel="Todas as situações"
                  options={[["none", "Sem link"], ...Object.entries(STATE_LABEL)]} />
              )}
            {list.total === 0 && <p className="note">Nenhum contrato encontrado.</p>}
            <CompactGrid>
              {list.visible.map((contract) => {
                const signed = signedOf(contract.id);
                const latest = latestOf(contract.id);
                const linkState = latest ? signatureLinkState(latest) : null;
                const cancelled = contract.status === "cancelado";
                const link = generated?.contractId === contract.id ? generated : null;
                return (
                  <CompactCard key={contract.id} title={clientName(contract)}
                    badge={(
                      <StatusBadge tone={signed ? "ok" : linkState === "active" ? "info" : "neutral"}>
                        {signed ? "Assinado" : cancelled ? "Cancelado"
                          : linkState ? STATE_LABEL[linkState] : "Sem link"}
                      </StatusBadge>
                    )}
                    meta={[
                      contractNumberLabel(contract.contract_number, contract.created_at),
                      contract.total_amount != null
                        ? brl(Number(contract.total_amount)) : "sem valor",
                    ]}
                    text={signed
                      ? `Assinado por ${signed.signer_name ?? "cliente"}`
                        + `${signed.signer_document ? ` (${signed.signer_document})` : ""}`
                        + ` em ${dateTime(signed.signed_at!)}`
                      : linkState === "active"
                        ? `O link expira às ${new Date(latest!.expires_at).toLocaleTimeString("pt-BR", {
                          hour: "2-digit", minute: "2-digit" })}`
                        : null}
                    actions={(
                      <>
                        <button type="button" className="btn btn-ghost btn-sm"
                          onClick={() => setOpenContract(contract.id)}>Ver contrato</button>
                        {link && (
                          <>
                            <button type="button" className="btn btn-secondary btn-sm"
                              onClick={() => void navigator.clipboard.writeText(link.url)
                                .then(() => setCopied(true)).catch(() => undefined)}>
                              {copied ? "Link copiado" : "Copiar link"}
                            </button>
                            <a className="btn btn-ghost btn-sm" href={link.url}
                              target="_blank" rel="noreferrer">Abrir</a>
                          </>
                        )}
                        {!signed && !cancelled && (
                          <button type="button" className="btn btn-secondary btn-sm"
                            disabled={busyId === contract.id}
                            onClick={() => void generate(contract)}>
                            {busyId === contract.id ? "Gerando…"
                              : latest ? "Gerar novo link" : "Gerar link de assinatura"}
                          </button>
                        )}
                      </>
                    )} />
                );
              })}
            </CompactGrid>
          </section>
          <ContractBox contractId={openContract} onClose={() => setOpenContract(null)}
            onChanged={state.reload} />
        </>
      )}
    </div>
  );
}
