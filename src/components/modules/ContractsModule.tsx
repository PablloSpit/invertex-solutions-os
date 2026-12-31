"use client";
import { useAccount } from "@/lib/client/account";
import { personOfAccount } from "@/lib/domain/partner";
import { confirmar } from "@/components/ui/confirm";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import { plural, pluralWord } from "@/lib/domain/plural";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  contractBreakdown, DOMAIN_OPTIONS, domainPricing,
  generateContractMarkdown, validateContract, type ContractItem,
} from "@/lib/domain/contracts";
import {
  contractDateBr, contractNumberLabel, defaultScope, isFullContract,
  serviceKind,
} from "@/lib/domain/contract-document";
import { DEFAULT_PRICING, type PricingSettings } from "@/lib/domain/pricing";
import {
  gatewayForMethod, PAYMENT_METHODS, paymentMethodLabel,
  planContractPayments, type PaymentMethodId,
} from "@/lib/domain/finance";
import { contractStockSale } from "@/lib/domain/inventory";
import { MAKERS_PACKAGES, makersPackageForName } from "@/lib/domain/makers";
import { CONTRACT_STATUS_LABELS, summarizeStock } from "@/lib/domain/modules";
import {
  createModulesData, type ClientRow, type ClosedLeadOption,
  type ContractRow, type ContractSignatureRow, type MovementRow, type PaymentRow,
  type PersonOption,
  type ProductRow, type UnitRow,
} from "@/lib/data/modules";
import {
  Accordion, AddBox, brl, downloadBlob, downloadText, shareFile, useIsNativeApp,
  STATUS_LABELS, useModuleLoad,
} from "./shared";
import { makePdf } from "./documentPdf";
import {
  CurrencySelector, formatNativeMoney, PeriodFilter, useDisplayCurrency,
  useListPeriod,
} from "./SalesOverview";
import {
  CompactFacts, CompactGrid, CompactTools, ExpandCard, useCompactList,
} from "./CompactList";
import Link from "next/link";
import { useExpand } from "@/lib/client/motion";
import { ContractBox } from "./ContractView";
import { createOperationsData } from "@/lib/data/operations";
import { renewalAlert } from "@/lib/domain/operations";
import { DateInputBR } from "@/components/ui";

const SERVICES = [
  "Criação de site",
  "Otimização do Perfil da Empresa no Google",
  "Otimização do Google Maps (São José dos Campos e Jacareí)",
  "Fideliza: cartão de fidelidade com plaquinha NFC",
  "Placa NFC (São José dos Campos e Jacareí)",
  "Mini app / solução para empresa",
  ...MAKERS_PACKAGES.map((pkg) => pkg.contractName),
];

interface ContractsData {
  contracts: ContractRow[]; leads: ClosedLeadOption[];
  people: PersonOption[]; clients: ClientRow[];
  products: ProductRow[]; movements: MovementRow[]; units: UnitRow[];
  signatures: ContractSignatureRow[]; pricing: PricingSettings;
  payments: PaymentRow[];
}

const CLIENT_FIELDS = [
  ["legal_name", "Razão social ou nome completo"], ["document", "CNPJ ou CPF"],
  ["contact_name", "Responsável"], ["address", "Endereço"],
  ["phone", "Telefone"], ["email", "E-mail"],
] as const;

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
  const nativeApp = useIsNativeApp();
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
    const [contracts, leads, people, clients, products, movements, units,
      signatures, pricing, payments] = await Promise.all([
      db.listContracts(), db.listContractLeads(), db.listPeople(), db.listClients(),
      db.listProducts(), db.listMovements(), db.listUnits(),
      db.listContractSignatures(), db.getPricingSettings(), db.listPayments(),
    ]);
    return {
      data: {
        contracts: contracts.data, leads: leads.data, people: people.data,
        clients: clients.data, products: products.data.filter((p) => p.status !== "archived"),
        movements: movements.data, units: units.data,
        signatures: signatures.data, pricing: pricing.data, payments: payments.data,
      },
      configured: contracts.configured,
      error: contracts.error ?? leads.error,
    };
  }, {
    contracts: [], leads: [], people: [], clients: [],
    products: [], movements: [], units: [],
    signatures: [], pricing: DEFAULT_PRICING, payments: [],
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
  const [discountPercent, setDiscountPercent] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [increasePercent, setIncreasePercent] = useState(0);
  const [increaseAmount, setIncreaseAmount] = useState(0);
  const [contractSeller, setContractSeller] = useState("todos");
  const [docBusy, setDocBusy] = useState("");
  const [method, setMethod] = useState<PaymentMethodId>("pix");
  const [paymentLink, setPaymentLink] = useState("");
  const [installments, setInstallments] = useState(1);
  const [manualFee, setManualFee] = useState<number | null>(null);
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deadline, setDeadline] = useState("");
  const account = useAccount();
  const [sellerChoice, setSellerId] = useState<string | null>(null);
  const me = personOfAccount(state.data.people, account);
  const sellerId = sellerChoice ?? me?.id ?? "";
  const [entry, setEntry] = useState("");
  const [monthlyChoice, setMonthlyChoice] = useState<string | null>(null);
  const [monthlyStart, setMonthlyStart] = useState("");
  const [scopeIncluded, setScopeIncluded] = useState("");
  const [scopeExcluded, setScopeExcluded] = useState("");
  const [clientForm, setClientForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Vindo da ficha do cliente ou da proposta: /contratos?abrir=<id>.
  const [openChoice, setOpenContract] = useState<string | null | undefined>(undefined);
  const openContract = openChoice === undefined
    ? new URLSearchParams(search).get("abrir") : openChoice;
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

  // O cliente já cadastrado deste lead preenche o que ele já informou.
  const knownClient = state.data.clients.find((c) => c.lead_id === leadId);
  const clientValue = (key: (typeof CLIENT_FIELDS)[number][0]) =>
    clientForm[key] ?? knownClient?.[key]
    ?? (key === "phone" ? lead?.phone : key === "email" ? lead?.email : "") ?? "";
  const kinds = new Set(services.map((service) => serviceKind(service.name)));
  const makersMonthlyCents = services.reduce((sum, service) => {
    const pkg = makersPackageForName(service.name);
    if (!pkg) return sum;
    return sum + (pkg.id === "makers-captacao"
      ? state.data.pricing.makersCaptacaoMonthlyCents
      : pkg.id === "makers-conteudo"
        ? state.data.pricing.makersConteudoMonthlyCents
        : state.data.pricing.makersCompletoMonthlyCents);
  }, 0);
  const hasMakers = makersMonthlyCents > 0;
  const suggestedMonthly = (
    (kinds.has("google") ? state.data.pricing.otimizacaoMonthlyCents : 0)
    + (kinds.has("fideliza") ? state.data.pricing.fidelizaMonthlyCents : 0)
    + makersMonthlyCents) / 100;
  const monthlyText = monthlyChoice ?? (suggestedMonthly > 0 ? String(suggestedMonthly) : "0");
  const monthlyAmount = monthlyText.trim() === "" ? null : Number(monthlyText);
  const entryAmount = entry.trim() === "" ? null : Number(entry);
  const scope = defaultScope([
    ...services.map((service) => service.name), ...items.map((item) => item.name)]);

  const input = {
    companyName: lead?.companyName ?? "",
    city: lead?.city ?? "",
    state: lead?.state ?? undefined,
    legalName: clientValue("legal_name"), document: clientValue("document"),
    contactName: clientValue("contact_name"), address: clientValue("address"),
    phone: clientValue("phone"), email: clientValue("email"),
    entryAmount, monthlyAmount,
    monthlyStartsOn: monthlyStart || (hasMakers ? dueDate : undefined),
    scopeIncluded, scopeExcluded,
    services, items, domainYears,
    discountPercent, discountAmount, increasePercent, increaseAmount,
    paymentMethod: paymentMethodLabel(method),
    paymentMethodId: method,
    paymentLink: method === "cakto" ? paymentLink.trim() : undefined,
    installments,
    dueDate,
    deadline: deadline || undefined,
    sellerName: seller?.fullName ?? account.name ?? "quem vendeu",
  };
  const breakdown = contractBreakdown(input);
  const domain = domainPricing(domainYears);
  const plan = breakdown.total > 0
    ? planContractPayments({
      netAmount: breakdown.total, method, installments,
      manualFeePercent: manualFee,
      paymentLink: method === "cakto" ? paymentLink.trim() : null,
      dueDate, entryAmount,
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

  function completeContract(contract: ContractRow) {
    const client=state.data.clients.find(c=>c.id===contract.client_id);
    const leadRow=state.data.leads.find(l=>l.id===contract.lead_id);
    const name=client?.company_name??leadRow?.companyName??"Cliente";
    const fictional=/demonstra|fict[ií]cio|exemplo/i.test(`${name} ${client?.email??""} ${contract.markdown??""}`);
    const generated=generateContractMarkdown({companyName:name,legalName:fictional?`${name} LTDA (fictício)`:undefined,document:fictional?"CNPJ fictício":undefined,contactName:fictional?"Responsável Demonstração":undefined,email:client?.email??leadRow?.email??undefined,phone:client?.phone??leadRow?.phone??undefined,city:contract.city??client?.city??leadRow?.city??"",state:client?.state??leadRow?.state??undefined,contractNumber:`CT-${new Date(contract.created_at).getFullYear()}-${contract.id.slice(0,4).toUpperCase()}`,issuedAt:contract.created_at,fictional,services:contract.services?.length?contract.services:[{name:"Serviço contratado",amount:Number(contract.total_amount??0)}],items:contract.items??[],domainYears:contract.domain_years??1,discountPercent:Number(contract.discount_percent??0),discountAmount:Number(contract.discount_amount??0),increasePercent:Number(contract.increase_percent??0),increaseAmount:Number(contract.increase_amount??0),paymentMethod:paymentMethodLabel(contract.payment_method),paymentMethodId:(contract.payment_method as PaymentMethodId|undefined),paymentLink:contract.payment_link??undefined,installments:contract.installments??1,dueDate:contract.created_at,deadline:contract.deadline??undefined,sellerName:personName(contract.sold_by)==="—"?"InVertex Solutions":personName(contract.sold_by)});
    // Contrato completo já gravado manda; o regenerado cobre o antigo/vazio.
    if (isFullContract(contract.markdown) && !fictional) return contract.markdown!;
    return generated.ok?generated.value:(contract.markdown??"Contrato sem dados suficientes.");
  }
  async function contractPdf(contract:ContractRow,share=false){setDocBusy(contract.id);setError(null);try{const text=completeContract(contract);const blob=await makePdf({title:`Contrato — ${clientName(contract)}`,subtitle:"InVertex Solutions · Contrato completo",lines:text.split("\n").filter(l=>!l.startsWith("!["))});const file=`contrato-${clientName(contract).toLowerCase().replace(/[^a-z0-9]+/gi,"-")}.pdf`;const r=share?await shareFile(file,blob,"Contrato InVertex Solutions"):((await downloadBlob(file,blob))?"downloaded":"cancelled");setMessage(r==="shared"?"Contrato compartilhado.":r==="cancelled"?"Compartilhamento cancelado.":"PDF baixado.");}catch{setError("Não foi possível gerar o PDF agora. Tente Baixar texto.");}finally{setDocBusy("")}}

  async function create() {
    if (!lead) { setError("Selecione o lead interessado, em negociação ou fechado."); return false; }
    const valid = validateContract(input);
    if (!valid.ok) { setError(valid.error); return false; }
    if (!plan || !plan.ok) {
      setError(plan && !plan.ok ? plan.error : "Confira valor, forma de pagamento e vencimento.");
      return false;
    }
    const generated = generateContractMarkdown({
      ...input,
      chargeAmount: plan.value.charge.chargeAmount,
      feeAmount: plan.value.charge.feeAmount,
      feePercent: plan.value.charge.feePercent,
      installmentValue: plan.value.charge.installmentValue,
    });
    if (!generated.ok) { setError(generated.error); return false; }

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
      entryAmount: entryAmount || null, monthlyAmount,
      monthlyStartsOn: monthlyAmount ? monthlyStart || null : null,
      scopeIncluded: scopeIncluded.trim() || null,
      scopeExcluded: scopeExcluded.trim() || null,
      clientDetails: Object.fromEntries(CLIENT_FIELDS
        .map(([key]) => [key, clientValue(key).trim()])
        .filter(([, value]) => value)),
      markdown: generated.value, soldByPersonId: sellerId || null,
    });
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error ?? "Falha ao fechar o contrato.");
      return false;
    }
    // Com aviso (ex.: uma etapa falhou), mantém a mesma chave: clicar de
    // novo completa o que faltou sem duplicar contrato/cobrança/estoque.
    if (!result.warning) contractId.current = crypto.randomUUID();
    const shortfallText = result.stockShortfalls.length > 0
      ? ` Estoque negativo: ${result.stockShortfalls.map(
        (s) => `${s.name} faltam ${s.shortfall} (saldo ${s.balanceAfter})`).join("; ")} — repor quando chegar.`
      : "";
    const summary =
      `Contrato de ${lead.companyName} fechado: cliente e projeto criados, ` +
      `${plural(plan.value.payments.length, "pagamento lançado", "pagamentos lançados")} no Financeiro` +
      (items.length > 0 ? ", estoque baixado" : "") +
      ` e planilha na fila de atualização.${shortfallText}`;
    state.reload();
    // Com aviso a caixa fica aberta, com tudo preenchido, para completar.
    if (result.warning) {
      setError(`${summary} Aviso: ${result.warning} Clique em fechar de novo para completar sem duplicar.`);
      return false;
    }
    setMessage(summary);
    setOpenContract(result.data.id);
    setClientForm({}); setEntry(""); setMonthlyChoice(null); setMonthlyStart("");
    setScopeIncluded(""); setScopeExcluded("");
    setDiscountPercent(0); setDiscountAmount(0);
    setIncreasePercent(0); setIncreaseAmount(0);
    return true;
  }

  const signedOf = (id: string) =>
    state.data.signatures.find((s) => s.contract_id === id && s.signed_at);
  const [expanded, setExpanded] = useState<string | null>(null);
  const markExpand = useExpand(expanded);
  const paymentsOf = (id: string) => state.data.payments
    .filter((p) => p.contract_id === id)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const { currency } = useDisplayCurrency();
  const periodState = useListPeriod(
    new Date().toISOString(),
    state.data.contracts.map((c) => c.created_at));
  const visibleContracts = state.data.contracts.filter((c) =>
    (c.currency ?? "BRL").toUpperCase() === currency.code
    && periodState.inRange(c.created_at)
    && (contractSeller === "todos" || c.sold_by === contractSeller));
  const list = useCompactList(visibleContracts, {
    search: (c) => [clientName(c), contractNumberLabel(c.contract_number, c.created_at),
      personName(c.sold_by), c.services.map((s) => s.name).join(" ")].join(" "),
    filter: (c) => signedOf(c.id) ? "assinado" : c.status,
  });

  async function changeStatus(contract: ContractRow, status: string) {
    setBusy(true);
    const result = await db.updateContractStatus(contract, status);
    setBusy(false);
    if (result.error) setError(result.error);
    else {
      setMessage(`Contrato marcado como ${CONTRACT_STATUS_LABELS[status] ?? displayLabel(status)}.`);
      state.reload();
    }
  }

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <h1>Contratos</h1>
        {state.configured && !state.error && (
          <AddBox key={deepLeadId || "novo"} defaultOpen={Boolean(deepLeadId)}
            label="Adicionar contrato" submitLabel="Fechar contrato"
            onSubmit={create} error={error}
            onToggle={() => { setError(null); setMessage(null); }}
            wide canSubmit={Boolean(lead)}>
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
                          {l.companyName} · {STATUS_LABELS[l.status] ?? displayLabel(l.status)}
                          {l.city ? ` · ${l.city}` : ""}
                        </option>
                      ))}
                    </select></label>
                  <label className="field">Quem vendeu
                    <select value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
                      {!me && <option value="">{account.name ?? "Selecione…"}</option>}
                      {state.data.people.map((p) => (
                        <option key={p.id} value={p.id}>{p.fullName}</option>
                      ))}
                    </select></label>
                </div>

                {lead && (
                  <>
                    <h3>Dados do cliente</h3>
                    <div className="form-grid">
                      {CLIENT_FIELDS.map(([key, label]) => (
                        <label key={key} className="field">{label}
                          <input value={clientValue(key)}
                            type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                            onChange={(e) => setClientForm({ ...clientForm, [key]: e.target.value })} />
                        </label>
                      ))}
                    </div>
                  </>
                )}

                <h3>Serviços</h3>
                {services.map((line, index) => (
                  <div className="form-grid" key={index}>
                    <label className="field">Serviço
                      <select value={line.name}
                        onChange={(e) => {
                          const pkg = makersPackageForName(e.target.value);
                          setServiceLine(index, pkg
                            ? { name: e.target.value, amount: pkg.monthlyPriceCents / 100 }
                            : { name: e.target.value });
                          if (pkg) setMethod("cakto");
                        }}>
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
                {hasMakers && (
                  <p className="note">
                    Social Media / Makers: Captação R$ 157/mês, Conteúdo
                    R$ 257/mês, Completo R$ 357/mês — mínimo de 3 meses,
                    anúncio à parte, mensalidade pela Cakto. Lançamento: primeiros 5 clientes de cada sócio ou até 31/01/2027, preço mantido nas 3 primeiras mensalidades, quantidades fechadas, 2 revisões por peça e extras à parte. As cláusulas
                    detalhadas do pacote entram no contrato gerado; cole o
                    link Cakto da assinatura em Pagamento.
                  </p>
                )}

                <Accordion title="Escopo no contrato" inline>
                  <label className="field">O que está incluso (um por linha)
                    <textarea rows={4} value={scopeIncluded}
                      placeholder={scope.included.join("\n")}
                      onChange={(e) => setScopeIncluded(e.target.value)} /></label>
                  <label className="field">O que não está incluso (um por linha)
                    <textarea rows={3} value={scopeExcluded}
                      placeholder={scope.excluded.join("\n")}
                      onChange={(e) => setScopeExcluded(e.target.value)} /></label>
                </Accordion>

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

                <h3>Desconto e aumento</h3>
                <div className="form-grid">
                  <label className="field">Desconto (%)
                    <input type="number" min={0} max={100} step="0.01"
                      value={discountPercent}
                      onChange={(e) => setDiscountPercent(Number(e.target.value))} /></label>
                  <label className="field">Desconto extra (R$)
                    <input type="number" min={0} step="0.01" value={discountAmount}
                      onChange={(e) => setDiscountAmount(Number(e.target.value))} /></label>
                  <label className="field">Aumento (%)
                    <input type="number" min={0} step="0.01" value={increasePercent}
                      onChange={(e) => setIncreasePercent(Number(e.target.value))} /></label>
                  <label className="field">Aumento extra (R$)
                    <input type="number" min={0} step="0.01" value={increaseAmount}
                      onChange={(e) => setIncreaseAmount(Number(e.target.value))} /></label>
                </div>
                <p className="note">Automático: subtotal + aumento − desconto
                  + adicional de domínio. Financeiro, contrato e Cofre usam o
                  mesmo total.</p>

                <h3>Produtos adicionais do estoque</h3>
                {state.data.products.length === 0 ? (
                  <p className="note">
                    Nenhum produto cadastrado. Cadastre a placa NFC em{" "}
                    <strong>Estoque</strong> para vender junto no contrato.
                  </p>
                ) : (
                  <>
                  <label className="field">Adicionar produto
                    <select value="" onChange={(e) => {
                      if (e.target.value) setItemLine(e.target.value, { quantity: 1 });
                    }}>
                      <option value="">Selecione…</option>
                      {state.data.products.filter((p) => !itemLines[p.id]?.quantity)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · {stockOf(p).available} disponíveis
                          </option>
                        ))}
                    </select></label>
                  {state.data.products.filter((p) => itemLines[p.id]?.quantity)
                    .map((product) => {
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
                        <button type="button" className="btn btn-ghost btn-sm"
                          onClick={() => setItemLine(product.id, { quantity: 0, unitAmount: 0 })}>
                          Remover produto
                        </button>
                      </div>
                    );
                  })}
                  </>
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
                  <label className="field">Entrada no Pix (R$), se houver
                    <input type="number" min={0} step="0.01" value={entry}
                      onChange={(e) => setEntry(e.target.value)} /></label>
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
                    Vencimento{entryAmount ? " da entrada" : installments > 1 ? " da 1ª parcela" : ""} (dd/mm/aaaa)
                    <DateInputBR value={dueDate} onValueChange={setDueDate}
                      aria-label="Vencimento em dia, mês e ano" /></label>
                  <label className="field">Prazo de entrega
                    <input value={deadline} placeholder="Ex.: 7 dias úteis"
                      onChange={(e) => setDeadline(e.target.value)} /></label>
                  <label className="field">Mensalidade (R$)
                    <input type="number" min={0} step="0.01" value={monthlyText}
                      onChange={(e) => setMonthlyChoice(e.target.value)} /></label>
                  {Number(monthlyText) > 0 && (
                    <label className="field">Mensalidade começa em
                      <DateInputBR value={monthlyStart} onValueChange={setMonthlyStart}
                        aria-label="Início da mensalidade em dia, mês e ano" /></label>
                  )}
                </div>

                <ul className="scope-list" aria-live="polite">
                  <li>Serviços: {brl(breakdown.servicesTotal)}</li>
                  {breakdown.itemsTotal > 0 && (
                    <li>Produtos adicionais: {brl(breakdown.itemsTotal)}</li>
                  )}
                  <li>Subtotal: {brl(breakdown.subtotal)}</li>
                  {breakdown.increaseAmount > 0 && (
                    <li>Aumento{breakdown.increasePercent
                      ? ` de ${breakdown.increasePercent}%` : ""}:
                      {" "}+{brl(breakdown.increaseAmount)}</li>
                  )}
                  {breakdown.discountAmount > 0 && (
                    <li>Desconto{breakdown.discountPercent
                      ? ` de ${breakdown.discountPercent}%` : ""}:
                      {" "}−{brl(breakdown.discountAmount)}</li>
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
              </>
            )}
          </AddBox>
        )}
      </header>
      {lead && (
        <section className="card" aria-label="Lead selecionado para o contrato">
          <div className="card-head">
            <h2>{lead.companyName}</h2>
            <span className="badge">{STATUS_LABELS[lead.status] ?? displayLabel(lead.status)}</span>
          </div>
          <p className="note">
            {[lead.niche, [lead.city, lead.state].filter(Boolean).join("/"), lead.phone, lead.email]
              .filter(Boolean).join(" · ")}
          </p>
        </section>
      )}

      {state.loading && <p className="loading-note" role="status">Carregando…</p>}
      {!state.loading && !state.configured && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Conexão não configurada neste ambiente</h2>
          <p>Nada é exibido nem salvo sem conexão. Fale com o administrador.</p>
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
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card">
            <h2>Contratos ({list.total} de {visibleContracts.length})</h2>
            <p className="note">
              No período/moeda: {visibleContracts.length} · Fechados:{" "}
              {visibleContracts.filter((c) => c.status === "fechado").length}
              {" "}· Gerados:{" "}
              {visibleContracts.filter((c) => c.status === "gerado").length}
              {" "}· Cancelados:{" "}
              {visibleContracts.filter((c) => c.status === "cancelado").length}
            </p>
            <PeriodFilter state={periodState} />
            <CurrencySelector />
            <label className="field">Quem vendeu
              <select value={contractSeller}
                onChange={(e) => setContractSeller(e.target.value)}>
                <option value="todos">Todos</option>
                {state.data.people.map((person) => (
                  <option key={person.id} value={person.id}>{person.fullName}</option>
                ))}
              </select></label>
            {state.data.contracts.length === 0 ? (
              <p className="note">Nenhum contrato ainda. O primeiro aparece aqui ao fechar um cliente.</p>
            ) : (
              <>
                <CompactTools list={list} label="Buscar contrato" filterLabel="Todas as situações"
                  options={[...Object.entries(CONTRACT_STATUS_LABELS), ["assinado", "Assinado"]]} />
                {list.total === 0 && <p className="note">Nenhum contrato com essa busca/filtro neste período e nesta moeda.</p>}
                <CompactGrid>
                  {list.visible.map((contract) => {
                    const signed = signedOf(contract.id);
                    const open = contract.status !== "cancelado";
                    return (
                      <ExpandCard key={contract.id} title={clientName(contract)}
                        open={expanded === contract.id}
                        onToggle={(touched) => {
                          markExpand(touched);
                          setExpanded(expanded === contract.id ? null : contract.id);
                        }}
                        badge={<span className={`badge${signed ? " badge-ok" : ""}`}>
                          {signed ? "Assinado" : CONTRACT_STATUS_LABELS[contract.status]
                            ?? displayLabel(contract.status)}</span>}
                        meta={[
                          contractNumberLabel(contract.contract_number, contract.created_at),
                          contract.total_amount != null ? formatNativeMoney(Number(contract.total_amount), currency.code) : "sem valor",
                          contractDateBr(contract.created_at),
                        ]}
                        actions={(
                          <>
                            <button type="button" className="btn btn-primary btn-sm"
                              onClick={() => setOpenContract(contract.id)}>Abrir contrato</button>
                            <Link className="btn btn-ghost btn-sm" href="/financeiro">Financeiro</Link>
                            {open && !signed && (
                              <a className="btn btn-ghost btn-sm"
                                href={`/assinatura-contratos?contrato=${contract.id}`}>Assinatura</a>
                            )}
                            <button type="button" className="btn btn-ghost btn-sm"
                              disabled={docBusy === contract.id}
                              onClick={() => void contractPdf(contract)}>
                              {docBusy === contract.id ? "Gerando…" : "Baixar PDF"}</button>
                            {nativeApp && <button type="button" className="btn btn-ghost btn-sm" disabled={docBusy === contract.id} onClick={() => void contractPdf(contract, true)}>Compartilhar</button>}
                            <button type="button" className="btn btn-ghost btn-sm"
                              onClick={() => downloadText("contrato.txt", completeContract(contract))}>
                              Baixar texto</button>
                            {contract.payment_link && (
                              <a className="btn btn-ghost btn-sm"
                                href={/^https:\/\/(pay\.cakto\.com\.br|www\.cakto\.com\.br)\//.test(contract.payment_link)
                                  ? contract.payment_link : "#"}
                                target="_blank" rel="noreferrer"
                                onClick={(e) => {
                                  if (!/^https:\/\/(pay\.cakto\.com\.br|www\.cakto\.com\.br)\//.test(contract.payment_link ?? "")) {
                                    e.preventDefault();
                                    setError("Link Cakto inválido neste contrato.");
                                  }
                                }}>Link Cakto</a>
                            )}
                            {open && contract.status !== "fechado" && (
                              <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                                onClick={() => void changeStatus(contract, "fechado")}>Marcar fechado</button>
                            )}
                            {open && (
                              <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                                onClick={async () => {
                                  if (await confirmar(`Cancelar o contrato de ${clientName(contract)}?`)) {
                                    void changeStatus(contract, "cancelado");
                                  }
                                }}>Cancelar contrato</button>
                            )}
                          </>
                        )}>
                        <CompactFacts facts={[
                          ["Serviços", [...contract.services.map((s) => s.name),
                            ...(contract.items ?? []).map((i) => `${i.quantity}x ${i.name}`)].join(", ")],
                          ["Pagamento", contract.payment_method
                            && paymentMethodLabel(contract.payment_method)
                              + (contract.installments && contract.installments > 1
                                ? ` em ${contract.installments}x` : "")],
                          ["Mensalidade", Number(contract.monthly_amount) > 0
                            && brl(Number(contract.monthly_amount))],
                          ["Quem vendeu", contract.sold_by && personName(contract.sold_by)],
                          ["Desconto", Number(contract.discount_amount ?? 0) > 0
                            && `−${formatNativeMoney(Number(contract.discount_amount), currency.code)}`],
                          ["Aumento", Number(contract.increase_amount ?? 0) > 0
                            && `+${formatNativeMoney(Number(contract.increase_amount), currency.code)}`],
                          ["Domínio", contract.domain_years
                            && plural(contract.domain_years, "ano", "anos")
                              + (Number(contract.domain_additional_amount ?? 0) > 0
                                ? ` (+${formatNativeMoney(Number(contract.domain_additional_amount), currency.code)})`
                                : " incluso")],
                          ["Modelo", contract.template_version
                            && `v${contract.template_version}`],
                          ["Vigência até", contract.ends_on && contractDateBr(contract.ends_on)],
                          ["Origem", contract.proposal_id && "Proposta aprovada"],
                        ]} />
                        {paymentsOf(contract.id).length > 0 && (
                          <ul className="rows" aria-label="Pagamentos do contrato">
                            {paymentsOf(contract.id).map((payment) => (
                              <li key={payment.id} className="row">
                                <span><strong>{formatNativeMoney(Number(payment.amount), currency.code)}</strong>
                                  <small> · vencimento {payment.due_date
                                    ? contractDateBr(payment.due_date) : "a definir"}</small></span>
                                <span className={`badge${payment.status === "pago" ? " badge-ok"
                                  : payment.status === "atrasado" ? " badge-danger" : ""}`}>
                                  {displayLabel(payment.status)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </ExpandCard>
                    );
                  })}
                </CompactGrid>
              </>
            )}
          </section>
          <ContractBox contractId={openContract} onClose={() => setOpenContract(null)}
            onChanged={state.reload} />

          <Accordion title="Faturamento e renovação">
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
                    : `vence em ${plural(alert!.daysLeft, "dia", "dias")}`}.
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
                if (!await confirmar(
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
