"use client";
import { plural, pluralWord } from "@/lib/domain/plural";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  contractBreakdown, DOMAIN_OPTIONS, domainPricing,
  generateContractMarkdown, validateContract, type ContractItem,
} from "@/lib/domain/contracts";
import {
  gatewayForMethod, PAYMENT_METHODS, paymentMethodLabel,
  planContractPayments, type PaymentMethodId,
} from "@/lib/domain/finance";
import { contractStockSale } from "@/lib/domain/inventory";
import { CONTRACT_STATUS_LABELS, summarizeStock } from "@/lib/domain/modules";
import {
  createModulesData, type ClientRow, type ClosedLeadOption,
  type ContractRow, type MovementRow, type PersonOption,
  type ProductRow, type UnitRow,
} from "@/lib/data/modules";
import { Accordion, brl, downloadText, STATUS_LABELS, useModuleLoad } from "./shared";
import { createOperationsData } from "@/lib/data/operations";
import { renewalAlert } from "@/lib/domain/operations";
import { DateInputBR } from "@/components/ui";

const SERVICES = [
  "Criação de site",
  "Otimização do Perfil da Empresa no Google",
  "Otimização do Google Maps (São José dos Campos e Jacareí)",
  "Placa NFC (São José dos Campos e Jacareí)",
  "Mini app / solução para empresa",
];

interface ContractsData {
  contracts: ContractRow[]; leads: ClosedLeadOption[];
  people: PersonOption[]; clients: ClientRow[];
  products: ProductRow[]; movements: MovementRow[]; units: UnitRow[];
}

interface ServiceLine { name: string; amount: number }
interface ItemLine { quantity: number; unitAmount: number }

/**
 * Fechar o cliente: lead interessado/em negociação/fechado vira contrato
 * completo — serviços, domínio Registro.br, produtos do estoque e forma de
 * pagamento. Gerar o contrato cria cliente e projeto, lança o(s)
 * pagamento(s) no Financeiro, baixa o estoque (podendo negativar com
 * faltante visível) e enfileira a planilha.
 */
export function ContractsModule() {
  const db = useMemo(() => createModulesData(), []);
  const ops = useMemo(() => createOperationsData(), []);
  const [billingContractId, setBillingContractId] = useState("");
  const [billingMethod, setBillingMethod] = useState("pix");
  const [billingInstallments, setBillingInstallments] = useState(1);
  const [billingDue, setBillingDue] = useState(
    () => new Date().toISOString().slice(0, 10));
  const [billingCharge, setBillingCharge] = useState("");
  const [billingLink, setBillingLink] = useState("");
  const state = useModuleLoad<ContractsData>(async () => {
    const [contracts, leads, people, clients, products, movements, units] = await Promise.all([
      db.listContracts(), db.listContractLeads(), db.listPeople(), db.listClients(),
      db.listProducts(), db.listMovements(), db.listUnits(),
    ]);
    return {
      data: {
        contracts: contracts.data, leads: leads.data, people: people.data,
        clients: clients.data, products: products.data,
        movements: movements.data, units: units.data,
      },
      configured: contracts.configured,
      error: contracts.error ?? leads.error,
    };
  }, {
    contracts: [], leads: [], people: [], clients: [],
    products: [], movements: [], units: [],
  });

  // Vindo de Leads ("Fechou contrato"): /contratos?lead=<id> já seleciona
  // o lead com todas as informações para gerar o contrato.
  const search = useSyncExternalStore(
    () => () => undefined,
    () => window.location.search,
    () => "",
  );
  const deepLeadId = new URLSearchParams(search).get("lead") ?? "";
  const [leadChoice, setLeadId] = useState<string | null>(null);
  const leadId = leadChoice ?? deepLeadId;
  const [services, setServices] = useState<ServiceLine[]>([{ name: SERVICES[0], amount: 0 }]);
  const [itemLines, setItemLines] = useState<Record<string, ItemLine>>({});
  const [domainYears, setDomainYears] = useState(1);
  const [method, setMethod] = useState<PaymentMethodId>("pix");
  const [paymentLink, setPaymentLink] = useState("");
  const [installments, setInstallments] = useState(1);
  const [manualFee, setManualFee] = useState<number | null>(null);
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deadline, setDeadline] = useState("");
  const [sellerId, setSellerId] = useState("");
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [openMarkdown, setOpenMarkdown] = useState<string | null>(null);
  // Uma chave por fechamento: repetir o clique não duplica contrato,
  // cobrança nem baixa de estoque. Renova depois do sucesso.
  const contractId = useRef<string>(crypto.randomUUID());

  const lead = state.data.leads.find((l) => l.id === leadId);
  const seller = state.data.people.find((p) => p.id === sellerId);
  const clientName = (contract: ContractRow) =>
    state.data.clients.find((c) => c.id === contract.client_id)?.company_name
    ?? state.data.leads.find((l) => l.id === contract.lead_id)?.companyName
    ?? "Cliente";
  const personName = (id: string | null) =>
    id ? state.data.people.find((p) => p.id === id)?.fullName ?? "—" : "—";
  const stockOf = (product: ProductRow) =>
    summarizeStock(product, state.data.movements, state.data.units);

  const items: ContractItem[] = state.data.products
    .map((product) => {
      const line = itemLines[product.id];
      return {
        productId: product.id, sku: product.sku, name: product.name,
        quantity: line?.quantity ?? 0, unitAmount: line?.unitAmount ?? 0,
      };
    })
    .filter((item) => item.quantity > 0);

  const input = {
    companyName: lead?.companyName ?? "",
    city: lead?.city ?? "",
    services, items, domainYears,
    paymentMethod: paymentMethodLabel(method),
    paymentMethodId: method,
    paymentLink: method === "cakto" ? paymentLink.trim() : undefined,
    installments,
    dueDate,
    deadline: deadline || undefined,
    sellerName: seller?.fullName ?? "quem vendeu",
  };
  const breakdown = contractBreakdown(input);
  const domain = domainPricing(domainYears);
  const plan = breakdown.total > 0
    ? planContractPayments({
      netAmount: breakdown.total, method, installments,
      manualFeePercent: manualFee,
      paymentLink: method === "cakto" ? paymentLink.trim() : null,
      dueDate,
    })
    : null;
  const needsManualFee = method === "infinity"
    || (method === "cakto" && installments > 1 && installments < 12);

  function setServiceLine(index: number, patch: Partial<ServiceLine>) {
    setServices((lines) => lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }
  function setItemLine(productId: string, patch: Partial<ItemLine>) {
    setItemLines((lines) => {
      const current: ItemLine = lines[productId] ?? { quantity: 0, unitAmount: 0 };
      return { ...lines, [productId]: { ...current, ...patch } };
    });
  }

  async function create() {
    if (!lead) { setError("Selecione o lead interessado, em negociação ou fechado."); return; }
    const valid = validateContract(input);
    if (!valid.ok) { setError(valid.error); return; }
    if (!plan || !plan.ok) {
      setError(plan && !plan.ok ? plan.error : "Confira valor, forma de pagamento e vencimento.");
      return;
    }
    const generated = generateContractMarkdown({
      ...input,
      chargeAmount: plan.value.charge.chargeAmount,
      feeAmount: plan.value.charge.feeAmount,
      feePercent: plan.value.charge.feePercent,
      installmentValue: plan.value.charge.installmentValue,
    });
    if (!generated.ok) { setError(generated.error); return; }

    setBusy(true); setError(null); setMessage(null);
    const result = await db.createContract({
      contractId: contractId.current,
      lead, services, items, breakdown,
      city: lead.city ?? "", paymentMethod: method,
      gateway: gatewayForMethod(method),
      paymentLink: method === "cakto" ? paymentLink.trim() : undefined,
      installments,
      chargeAmount: plan.value.charge.chargeAmount,
      feeAmount: plan.value.charge.feeAmount,
      dueDate, payments: plan.value.payments,
      deadline: deadline || undefined,
      markdown: generated.value, soldByPersonId: sellerId || null,
    });
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error ?? "Falha ao fechar o contrato.");
      return;
    }
    // Com aviso (ex.: uma etapa falhou), mantém a mesma chave: clicar de
    // novo completa o que faltou sem duplicar contrato/cobrança/estoque.
    if (!result.warning) contractId.current = crypto.randomUUID();
    setMarkdown(generated.value);
    setCopied(false);
    const shortfallText = result.stockShortfalls.length > 0
      ? ` Estoque negativo: ${result.stockShortfalls.map(
        (s) => `${s.name} faltam ${s.shortfall} (saldo ${s.balanceAfter})`).join("; ")} — repor quando chegar.`
      : "";
    setMessage(
      `Contrato de ${lead.companyName} fechado: cliente e projeto criados, ` +
      `${plural(plan.value.payments.length, "pagamento lançado", "pagamentos lançados")} no Financeiro` +
      (items.length > 0 ? ", estoque baixado" : "") +
      ` e job na fila da planilha.${shortfallText}` +
      (result.warning
        ? ` Aviso: ${result.warning} Clique em fechar de novo para completar sem duplicar.`
        : ""),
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
        <p className="eyebrow">Lead fechado → contrato → Financeiro + Estoque + Studio</p>
        <h1>Contratos</h1>
        <p className="lead">Feche o cliente e gere o contrato.</p>
      </header>
      {lead && (
        <section className="card" aria-label="Lead selecionado para o contrato">
          <div className="card-head">
            <h2>{lead.companyName}</h2>
            <span className="badge">{STATUS_LABELS[lead.status] ?? lead.status}</span>
          </div>
          <p className="note">
            {[lead.niche, [lead.city, lead.state].filter(Boolean).join("/"), lead.phone, lead.email]
              .filter(Boolean).join(" · ")}
            {" "}— confira serviços, valor e pagamento abaixo e gere o contrato.
            Ao gerar, o lead vai para a aba Fechou contrato e a planilha sincroniza na hora.
          </p>
        </section>
      )}

      {state.loading && <p className="loading-note" role="status">Carregando…</p>}
      {!state.loading && !state.configured && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Conexão não configurada neste ambiente</h2>
          <p>Nada é exibido nem salvo sem a conexão real.</p>
        </section>
      )}
      {!state.loading && state.configured && state.error && (
        <section className="empty-state" role="alert">
          <div className="empty-line" aria-hidden="true" />
          <h2>Não foi possível carregar</h2>
          <p>{state.error}</p>
          <button type="button" className="btn btn-secondary" onClick={state.reload}>
            Tentar de novo
          </button>
        </section>
      )}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card">
            <h2>Fechar cliente</h2>
            {state.data.leads.length === 0 ? (
              <p className="note">
                Nenhum lead interessado, em negociação ou fechado ainda.
                Quando um lead avançar em Leads e CRM, ele aparece aqui para
                fechar o contrato.
              </p>
            ) : (
              <>
                <div className="form-grid">
                  <label className="field">Empresa (lead)
                    <select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                      <option value="">Selecione…</option>
                      {state.data.leads.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.companyName} · {STATUS_LABELS[l.status] ?? l.status}
                          {l.city ? ` · ${l.city}` : ""}
                        </option>
                      ))}
                    </select></label>
                  <label className="field">Quem vendeu
                    <select value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
                      <option value="">Selecione…</option>
                      {state.data.people.map((p) => (
                        <option key={p.id} value={p.id}>{p.fullName}</option>
                      ))}
                    </select></label>
                </div>

                <h3>Serviços</h3>
                {services.map((line, index) => (
                  <div className="form-grid" key={index}>
                    <label className="field">Serviço
                      <select value={line.name}
                        onChange={(e) => setServiceLine(index, { name: e.target.value })}>
                        {SERVICES.map((s) => <option key={s}>{s}</option>)}
                      </select></label>
                    <label className="field">Valor do serviço (R$)
                      <input type="number" min={0} step="0.01" value={line.amount}
                        onChange={(e) => setServiceLine(index, { amount: Number(e.target.value) })} /></label>
                    {services.length > 1 && (
                      <button type="button" className="btn btn-ghost"
                        onClick={() => setServices(services.filter((_, i) => i !== index))}>
                        Remover serviço
                      </button>
                    )}
                  </div>
                ))}
                <button type="button" className="btn btn-ghost"
                  onClick={() => setServices([...services, { name: SERVICES[0], amount: 0 }])}>
                  Adicionar serviço
                </button>

                <h3>Domínio (Registro.br)</h3>
                <div className="form-grid">
                  <label className="field">Período do domínio
                    <select value={domainYears}
                      onChange={(e) => setDomainYears(Number(e.target.value))}>
                      {DOMAIN_OPTIONS.map((option) => {
                        const pricing = domainPricing(option.years);
                        return (
                          <option key={option.years} value={option.years}>
                            {plural(option.years, "ano", "anos")} — Registro.br {brl(option.totalAmount)}
                            {pricing && pricing.clientAdditionalAmount > 0
                              ? ` · cliente paga +${brl(pricing.clientAdditionalAmount)}`
                              : " · incluso"}
                          </option>
                        );
                      })}
                    </select></label>
                </div>
                {domain && (
                  <p className="note">
                    1º ano incluso ({brl(domain.includedAmount)}).
                    {domain.clientAdditionalAmount > 0
                      ? ` Cliente paga a diferença além do 1º ano: ${brl(domain.clientAdditionalAmount)} ` +
                        `(${brl(domain.totalAmount)} − ${brl(domain.includedAmount)}), já somada no total.`
                      : " Sem adicional para o cliente."}
                  </p>
                )}

                <h3>Produtos adicionais do estoque</h3>
                {state.data.products.length === 0 ? (
                  <p className="note">
                    Nenhum produto cadastrado. Cadastre a placa NFC em{" "}
                    <strong>Estoque</strong> para vender junto no contrato.
                  </p>
                ) : (
                  state.data.products.map((product) => {
                    const line = itemLines[product.id] ?? { quantity: 0, unitAmount: 0 };
                    const stock = stockOf(product);
                    const sale = line.quantity > 0
                      ? contractStockSale(stock, line.quantity) : null;
                    return (
                      <div key={product.id}>
                        <div className="form-grid">
                          <label className="field">
                            {product.name}{product.sku ? ` · ${product.sku}` : ""} — quantidade
                            <input type="number" min={0} step={1} value={line.quantity}
                              onChange={(e) => setItemLine(product.id, { quantity: Number(e.target.value) })} />
                          </label>
                          <label className="field">Valor unitário (R$)
                            <input type="number" min={0} step="0.01" value={line.unitAmount}
                              onChange={(e) => setItemLine(product.id, { unitAmount: Number(e.target.value) })} />
                          </label>
                        </div>
                        <p className="note">
                          Saldo físico {stock.balance} · disponível {stock.available}
                          {sale && (
                            <> · após a venda: saldo {sale.balanceAfter}
                              {sale.shortfall > 0 && (
                                <strong>
                                  {" "}— {pluralWord(sale.shortfall, "falta", "faltam")} {plural(sale.shortfall, "unidade", "unidades")}: o estoque
                                  ficará negativo até repor, sem travar o fechamento.
                                </strong>
                              )}
                            </>
                          )}
                        </p>
                      </div>
                    );
                  })
                )}

                <h3>Pagamento</h3>
                <div className="form-grid">
                  <label className="field">Forma de pagamento
                    <select value={method}
                      onChange={(e) => setMethod(e.target.value as PaymentMethodId)}>
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select></label>
                  <label className="field">Parcelas (1–12)
                    <input type="number" min={1} max={12} value={installments}
                      onChange={(e) => setInstallments(Number(e.target.value))} /></label>
                  {method === "cakto" && (
                    <label className="field">Link Cakto da cobrança
                      <input type="url" value={paymentLink} placeholder="https://pay.cakto.com.br/…"
                        onChange={(e) => setPaymentLink(e.target.value)} /></label>
                  )}
                  {needsManualFee && (
                    <label className="field">
                      {method === "infinity"
                        ? "Taxa Infinity Pay nesta operação (%)"
                        : `Taxa Cakto de ${installments}x (%)`}
                      <input type="number" min={0} max={99} step="0.01"
                        value={manualFee ?? ""} placeholder="Taxa real da operadora"
                        onChange={(e) => setManualFee(
                          e.target.value === "" ? null : Number(e.target.value))} /></label>
                  )}
                  <label className="field">
                    Vencimento{installments > 1 ? " da 1ª parcela" : ""} (dd/mm/aaaa)
                    <DateInputBR value={dueDate} onValueChange={setDueDate}
                      aria-label="Vencimento em dia, mês e ano" /></label>
                  <label className="field">Prazo de entrega
                    <input value={deadline} placeholder="Ex.: 7 dias úteis"
                      onChange={(e) => setDeadline(e.target.value)} /></label>
                </div>

                <ul className="scope-list" aria-live="polite">
                  <li>Serviços: {brl(breakdown.servicesTotal)}</li>
                  {breakdown.itemsTotal > 0 && (
                    <li>Produtos adicionais: {brl(breakdown.itemsTotal)}</li>
                  )}
                  {breakdown.domain.clientAdditionalAmount > 0 && (
                    <li>Adicional de domínio: {brl(breakdown.domain.clientAdditionalAmount)}</li>
                  )}
                  <li><strong>Total do contrato: {brl(breakdown.total)}</strong></li>
                  {plan && (plan.ok ? (
                    <li>
                      Cobrar <strong>{brl(plan.value.charge.chargeAmount)}</strong> via{" "}
                      {paymentMethodLabel(method)}
                      {installments > 1 && plan.value.charge.installmentValue
                        ? ` em ${installments}x de ${brl(plan.value.charge.installmentValue)}`
                        : " à vista"}
                      {plan.value.charge.feePercent > 0
                        ? ` (taxa de ${plan.value.charge.feePercent}% = ${brl(plan.value.charge.feeAmount)}, repassada ao cliente)`
                        : " (sem taxa)"}
                      {" "}— lançado no Financeiro ao fechar.
                    </li>
                  ) : (
                    <li>{plan.error}</li>
                  ))}
                </ul>
                <button type="button" className="btn btn-secondary" disabled={busy || !lead}
                  onClick={() => void create()}>
                  {busy ? "Fechando…" : "Fechar contrato e gerar Markdown"}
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
              <p className="note">Nenhum contrato ainda. O primeiro aparece aqui ao fechar um cliente.</p>
            ) : (
              <ul className="rows">
                {state.data.contracts.map((contract) => (
                  <li key={contract.id} className="row">
                    <span>
                      <strong>{clientName(contract)}</strong>
                      <small>
                        {" · "}{CONTRACT_STATUS_LABELS[contract.status] ?? contract.status}
                        {" · "}{contract.total_amount != null ? brl(Number(contract.total_amount)) : "sem valor"}
                        {" · "}{paymentMethodLabel(contract.payment_method)}
                        {contract.installments && contract.installments > 1
                          ? ` em ${contract.installments}x` : ""}
                        {contract.domain_years
                          ? ` · domínio de ${plural(contract.domain_years, "ano", "anos")}` +
                            (Number(contract.domain_additional_amount ?? 0) > 0
                              ? ` (+${brl(Number(contract.domain_additional_amount))})` : " incluso")
                          : ""}
                        {contract.items && contract.items.length > 0
                          ? ` · ${contract.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}`
                          : ""}
                        {contract.payment_link
                          ? <> · <a className="btn btn-ghost btn-sm" href={contract.payment_link} target="_blank" rel="noreferrer">link Cakto</a></>
                          : ""}
                        {contract.proposal_id ? " · veio da proposta" : ""}
                        {contract.template_version
                          ? ` · modelo v${contract.template_version}` : ""}
                        {contract.ends_on
                          ? ` · vigência até ${contract.ends_on}` : ""}
                        {" · vendeu: "}{personName(contract.sold_by)}
                        {" · "}{new Date(contract.created_at).toLocaleDateString("pt-BR")}
                      </small>
                    </span>
                    <span className="actions">
                      <button type="button" className="btn btn-ghost" disabled={busy}
                        onClick={() => void (async () => {
                          const response = await fetch(
                            `/api/contracts/${contract.id}/signature-link`,
                            { method: "POST" });
                          const body = await response.json().catch(() => ({})) as {
                            ok?: boolean; url?: string; error?: string;
                          };
                          if (body.ok && body.url) {
                            await navigator.clipboard.writeText(body.url).catch(() => undefined);
                            window.prompt("Link de assinatura (copiado):", body.url);
                          } else {
                            window.alert(body.error ?? "Falha ao gerar link de assinatura.");
                          }
                        })()}>
                        Link de assinatura
                      </button>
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

          <Accordion title="Faturamento e renovação">
            <p className="note">
              Assinatura eletrônica com provedor jurídico: pendente de
              configuração. O link de assinatura atual é aceite interno,
              não assinatura validada.
            </p>
            {state.data.contracts
              .map((contract) => ({
                contract,
                alert: renewalAlert(contract.ends_on ?? null,
                  contract.renewal_alert_days ?? 30,
                  new Date().toISOString()),
              }))
              .filter(({ alert }) => alert && alert.level !== "ok")
              .map(({ contract, alert }) => (
                <p key={contract.id} className="alert alert-warn" role="status">
                  Renovação de {clientName(contract)}:{" "}
                  {alert!.level === "vencido"
                    ? `vencida há ${plural(Math.abs(alert!.daysLeft), "dia", "dias")}`
                    : `vence em ${alert!.daysLeft} dia(s)`}.
                </p>
              ))}
            <div className="form-grid">
              <label className="field">Contrato
                <select value={billingContractId}
                  onChange={(e) => setBillingContractId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {state.data.contracts
                    .filter((c) => c.status !== "cancelado")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {clientName(c)} · {brl(Number(c.total_amount ?? 0))}
                        {c.proposal_id ? " · da proposta" : ""}
                      </option>
                    ))}
                </select></label>
              <label className="field">Forma de pagamento
                <select value={billingMethod}
                  onChange={(e) => setBillingMethod(e.target.value)}>
                  <option value="pix">Pix no banco</option>
                  <option value="cartao">Cartão via Cakto</option>
                  <option value="presencial">Presencial Infinity Pay</option>
                </select></label>
              <label className="field">Parcelas (1 a 12)
                <input type="number" min={1} max={12}
                  value={billingInstallments}
                  onChange={(e) => setBillingInstallments(Number(e.target.value))} /></label>
              <label className="field">Primeiro vencimento (dd/mm/aaaa)
                <DateInputBR value={billingDue} onValueChange={setBillingDue}
                  aria-label="Primeiro vencimento em dia, mês e ano" /></label>
              <label className="field">Total cobrado com taxa do cliente (R$, opcional)
                <input type="number" min={0} step="0.01" value={billingCharge}
                  onChange={(e) => setBillingCharge(e.target.value)} /></label>
              <label className="field">Link Cakto (se cartão)
                <input value={billingLink}
                  onChange={(e) => setBillingLink(e.target.value)} /></label>
            </div>
            <button type="button" className="btn btn-primary" disabled={busy}
              onClick={async () => {
                if (!billingContractId) {
                  setError("Selecione o contrato para faturar."); return;
                }
                if (!window.confirm(
                  "Gerar os lançamentos no Financeiro? Repetir não duplica.")) return;
                setBusy(true); setError(null); setMessage(null);
                const result = await ops.generateBilling({
                  contractId: billingContractId,
                  method: billingMethod,
                  gateway: billingMethod === "cartao" ? "cakto"
                    : billingMethod === "presencial" ? "infinity_pay" : null,
                  installments: billingInstallments,
                  firstDue: billingDue,
                  paymentLink: billingLink || null,
                  chargeAmount: billingCharge ? Number(billingCharge) : null,
                });
                setBusy(false);
                if (result.error) setError(result.error);
                else {
                  setMessage(result.data && result.data > 0
                    ? `${plural(result.data, "lançamento gerado", "lançamentos gerados")} no Financeiro.`
                    : "Faturamento já existia: nada duplicado.");
                  state.reload();
                }
              }}>
              Gerar faturamento sem duplicar
            </button>
          </Accordion>
        </>
      )}
    </div>
  );
}
