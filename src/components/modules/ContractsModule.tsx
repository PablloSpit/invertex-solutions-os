"use client";
import { useMemo, useState } from "react";
import { contractTotal, generateContractMarkdown } from "@/lib/domain/contracts";
import { CONTRACT_STATUS_LABELS } from "@/lib/domain/modules";
import {
  createModulesData, type ClientRow, type ClosedLeadOption,
  type ContractRow, type PersonOption,
} from "@/lib/data/modules";
import { Accordion, brl, downloadText, ModuleState, useModuleLoad } from "./shared";

const SERVICES = [
  "Criação de site",
  "Otimização do Google Maps (São José dos Campos e Jacareí)",
  "Placa NFC (São José dos Campos e Jacareí)",
  "Mini app / solução para empresa",
];

interface ContractsData {
  contracts: ContractRow[]; leads: ClosedLeadOption[];
  people: PersonOption[]; clients: ClientRow[];
}

export function ContractsModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad<ContractsData>(async () => {
    const [contracts, leads, people, clients] = await Promise.all([
      db.listContracts(), db.listContractLeads(), db.listPeople(), db.listClients(),
    ]);
    return {
      data: { contracts: contracts.data, leads: leads.data, people: people.data, clients: clients.data },
      configured: contracts.configured,
      error: contracts.error ?? leads.error,
    };
  }, { contracts: [], leads: [], people: [], clients: [] });

  const [leadId, setLeadId] = useState("");
  const [service, setService] = useState(SERVICES[0]);
  const [amount, setAmount] = useState(0);
  const [domainYears, setDomainYears] = useState(1);
  const [payment, setPayment] = useState("pix");
  const [paymentLink, setPaymentLink] = useState("");
  const [installments, setInstallments] = useState(1);
  const [sellerId, setSellerId] = useState("");
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [openMarkdown, setOpenMarkdown] = useState<string | null>(null);

  const lead = state.data.leads.find((l) => l.id === leadId);
  const seller = state.data.people.find((p) => p.id === sellerId);
  const clientName = (contract: ContractRow) =>
    state.data.clients.find((c) => c.id === contract.client_id)?.company_name
    ?? state.data.leads.find((l) => l.id === contract.lead_id)?.companyName
    ?? "Cliente";
  const personName = (id: string | null) =>
    id ? state.data.people.find((p) => p.id === id)?.fullName ?? "—" : "—";

  const input = {
    companyName: lead?.companyName ?? "",
    city: lead?.city ?? "",
    services: [{ name: service, amount }],
    domainYears, paymentMethod: payment === "cakto" ? "Cartão via link Cakto (taxas repassadas ao cliente)" : payment === "infinity" ? "Cartão presencial Infinity Pay (taxas repassadas ao cliente)" : "Pix direto no banco",
    installments: payment === "pix" ? undefined : installments,
    sellerName: seller?.fullName ?? "quem vendeu",
  };

  async function create() {
    if (!lead) { setError("Selecione o lead fechado/em negociação."); return; }
    const generated = generateContractMarkdown(input);
    if (!generated.ok) { setError(generated.error); return; }
    setBusy(true); setError(null); setMessage(null);
    const result = await db.createContract({
      lead, services: input.services, totalAmount: contractTotal(input),
      city: lead.city ?? "", paymentMethod: payment,
      gateway: payment === "cakto" ? "Cakto" : payment === "infinity" ? "Infinity Pay" : undefined,
      paymentLink: payment === "cakto" ? paymentLink.trim() || undefined : undefined,
      installments: payment === "pix" ? undefined : installments,
      markdown: generated.value, soldByPersonId: sellerId || null,
    });
    setBusy(false);
    if (result.error || !result.data) { setError(result.error ?? "Falha ao criar contrato."); return; }
    setMarkdown(generated.value);
    setCopied(false);
    setMessage(
      `Contrato de ${lead.companyName} gravado, cliente e projeto criados sem duplicar, ` +
      `lead marcado como fechado e job na fila da planilha (aba Contratos).` +
      (result.warning ? ` Aviso: ${result.warning}` : ""),
    );
    state.reload();
  }

  async function changeStatus(contract: ContractRow, status: string) {
    setBusy(true);
    const result = await db.updateContractStatus(contract, status);
    setBusy(false);
    if (result.error) setError(result.error);
    else {
      setMessage(`Contrato marcado como ${CONTRACT_STATUS_LABELS[status] ?? status}.`);
      state.reload();
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Lead fechado → contrato → Studio + Financeiro</p>
        <h1>Contratos</h1>
        <p className="lead">Contratos reais do Supabase. Criar contrato gera o Markdown, cria cliente e projeto sem duplicar e enfileira a planilha.</p>
        <span className="phase-badge">Dados reais do Supabase</span>
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card">
            <h2>Novo contrato a partir de lead</h2>
            {state.data.leads.length === 0 ? (
              <p className="note">
                Nenhum lead fechado, em negociação, interessado ou que respondeu ainda.
                Quando um lead avançar em Leads e CRM, ele aparece aqui para virar contrato.
              </p>
            ) : (
              <>
                <div className="form-grid">
                  <label className="field">Empresa (lead)
                    <select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                      <option value="">Selecione…</option>
                      {state.data.leads.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.companyName} · {l.status}{l.city ? ` · ${l.city}` : ""}
                        </option>
                      ))}
                    </select></label>
                  <label className="field">Serviço
                    <select value={service} onChange={(e) => setService(e.target.value)}>
                      {SERVICES.map((s) => <option key={s}>{s}</option>)}
                    </select></label>
                  <label className="field">Valor do serviço (R$)
                    <input type="number" min={0} step="0.01" value={amount}
                      onChange={(e) => setAmount(Number(e.target.value))} /></label>
                  <label className="field">Domínio (anos; 1º incluso, extras R$ 40/ano)
                    <input type="number" min={1} value={domainYears}
                      onChange={(e) => setDomainYears(Number(e.target.value))} /></label>
                  <label className="field">Pagamento
                    <select value={payment} onChange={(e) => setPayment(e.target.value)}>
                      <option value="pix">Pix direto no banco</option>
                      <option value="cakto">Cartão via link Cakto</option>
                      <option value="infinity">Cartão presencial Infinity Pay</option>
                    </select></label>
                  {payment !== "pix" && (
                    <label className="field">Parcelas (1–12)
                      <input type="number" min={1} max={12} value={installments}
                        onChange={(e) => setInstallments(Number(e.target.value))} /></label>
                  )}
                  {payment === "cakto" && (
                    <label className="field">Link Cakto da cobrança
                      <input type="url" value={paymentLink} placeholder="https://pay.cakto.com.br/…"
                        onChange={(e) => setPaymentLink(e.target.value)} /></label>
                  )}
                  <label className="field">Quem vendeu
                    <select value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
                      <option value="">Selecione…</option>
                      {state.data.people.map((p) => (
                        <option key={p.id} value={p.id}>{p.fullName}</option>
                      ))}
                    </select></label>
                </div>
                <p className="metric-label">Total calculado: <strong>{brl(contractTotal(input))}</strong></p>
                <button type="button" className="btn btn-secondary" disabled={busy || !lead}
                  onClick={() => void create()}>
                  {busy ? "Gravando…" : "Criar contrato e gerar Markdown"}
                </button>
              </>
            )}
          </section>

          {markdown && (
            <Accordion title="Markdown do contrato criado" hint="Copie ou baixe para gerar o PDF." defaultOpen>
              <div className="actions">
                <button type="button" className="btn btn-ghost" onClick={async () => {
                  await navigator.clipboard.writeText(markdown); setCopied(true);
                }}>{copied ? "Copiado" : "Copiar"}</button>
                <button type="button" className="btn btn-ghost"
                  onClick={() => downloadText("contrato.md", markdown)}>Baixar .md</button>
              </div>
              <pre className="markdown-preview">{markdown}</pre>
            </Accordion>
          )}

          <section className="card">
            <h2>Contratos ({state.data.contracts.length})</h2>
            {state.data.contracts.length === 0 ? (
              <p className="note">Nenhum contrato real ainda. O primeiro aparece aqui ao fechar um lead.</p>
            ) : (
              <ul className="rows">
                {state.data.contracts.map((contract) => (
                  <li key={contract.id} className="row">
                    <span>
                      <strong>{clientName(contract)}</strong>
                      <small>
                        {" · "}{CONTRACT_STATUS_LABELS[contract.status] ?? contract.status}
                        {" · "}{contract.total_amount != null ? brl(Number(contract.total_amount)) : "sem valor"}
                        {" · "}{contract.payment_method === "cakto" ? "Cartão via link Cakto" : contract.payment_method === "infinity" ? "Cartão presencial Infinity Pay" : contract.payment_method === "pix" ? "Pix direto no banco" : contract.payment_method ?? "pagamento não informado"}{contract.payment_link ? <> · <a href={contract.payment_link} target="_blank" rel="noreferrer">link Cakto</a></> : ""}
                        {contract.installments ? ` em ${contract.installments}x` : ""}
                        {" · vendeu: "}{personName(contract.sold_by)}
                        {" · "}{new Date(contract.created_at).toLocaleDateString("pt-BR")}
                      </small>
                    </span>
                    <span className="actions">
                      {contract.markdown && (
                        <button type="button" className="btn btn-ghost"
                          onClick={() => setOpenMarkdown(openMarkdown === contract.id ? null : contract.id)}>
                          Markdown
                        </button>
                      )}
                      {contract.status !== "fechado" && contract.status !== "cancelado" && (
                        <button type="button" className="btn btn-ghost" disabled={busy}
                          onClick={() => void changeStatus(contract, "fechado")}>
                          Marcar fechado
                        </button>
                      )}
                      {contract.status !== "cancelado" && (
                        <button type="button" className="btn btn-ghost" disabled={busy}
                          onClick={() => void changeStatus(contract, "cancelado")}>
                          Cancelar
                        </button>
                      )}
                    </span>
                    {openMarkdown === contract.id && contract.markdown && (
                      <pre className="markdown-preview">{contract.markdown}</pre>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
