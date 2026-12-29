"use client";
import { confirmar } from "@/components/ui/confirm";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Tabs } from "@/components/ui";
import { useExpand } from "@/lib/client/motion";
import {
  createModulesData, type ContractRow, type PaymentRow, type ProjectRow,
} from "@/lib/data/modules";
import {
  createOperationsData, type ClientContactRow, type DeliverableRow,
  type LeadOptionRow, type OnboardingItemRow, type OnboardingRow,
  type OpsClientRow, type OpportunityRow, type ProposalItemRow,
  type ProposalRow, type TaskRow, type TicketRow,
} from "@/lib/data/operations";
import {
  amountToCents, canTransitionProposal, centsToAmount, clientHealth,
  findClientDuplicates, mergeTimeline, proposalEffectiveStatus,
  proposalTotals, validateProposal, PROPOSAL_STATUS_LABELS,
  PROPOSAL_TRANSITIONS, type ProposalStatus, type TimelineEvent,
} from "@/lib/domain/operations";
import { contractNumberLabel } from "@/lib/domain/contract-document";
import {
  CompactCard, CompactFacts, CompactGrid, CompactTools, ExpandCard, useCompactList,
} from "./CompactList";
import { ContractBox } from "./ContractView";
import {
  brl, CreateBox, downloadBlob, ModuleState, shareFile, useIsNativeApp, STATUS_LABELS,
  useModuleLoad,
} from "./shared";
import { makePdf } from "./documentPdf";
import {
  CurrencySelector, formatNativeMoney, PeriodFilter, useDisplayCurrency,
  useListPeriod,
} from "./SalesOverview";

const leadStatus = (status: string) => STATUS_LABELS[status] ?? displayLabel(status);

const dateBr = (iso: string | null) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};
const todayIso = () => new Date().toISOString();

function useFeedback() {
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return { error, setError, message, setMessage, busy, setBusy };
}

interface ClientsData {
  clients: OpsClientRow[]; contacts: ClientContactRow[];
  leads: LeadOptionRow[]; contracts: ContractRow[]; projects: ProjectRow[];
  payments: PaymentRow[]; proposals: ProposalRow[]; tickets: TicketRow[];
  tasks: TaskRow[]; onboardings: OnboardingRow[];
  onboardingItems: OnboardingItemRow[]; opportunities: OpportunityRow[];
  deliverables: DeliverableRow[];
}

export function ClientsModule() {
  const [openContract, setOpenContract] = useState<string | null>(null);
  const db = useMemo(() => createModulesData(), []);
  const ops = useMemo(() => createOperationsData(), []);
  const fb = useFeedback();
  const state = useModuleLoad<ClientsData>(async () => {
    const [clients, contacts, leads, contracts, projects, payments,
      proposals, tickets, tasks, onboardings, onboardingItems,
      opportunities, deliverables] = await Promise.all([
      ops.listOpsClients(), ops.listClientContacts(), ops.listLeadOptions(),
      db.listContracts(), db.listProjects(), db.listPayments(),
      ops.listProposals(), ops.listTickets(), ops.listTasks(),
      ops.listOnboardings(), ops.listOnboardingItems(),
      ops.listOpportunities(), ops.listDeliverables(),
    ]);
    return {
      data: {
        clients: clients.data, contacts: contacts.data, leads: leads.data,
        contracts: contracts.data, projects: projects.data,
        payments: payments.data, proposals: proposals.data,
        tickets: tickets.data, tasks: tasks.data,
        onboardings: onboardings.data,
        onboardingItems: onboardingItems.data,
        opportunities: opportunities.data, deliverables: deliverables.data,
      },
      configured: clients.configured,
      error: clients.error ?? contacts.error,
    };
  }, {
    clients: [], contacts: [], leads: [], contracts: [], projects: [],
    payments: [], proposals: [], tickets: [], tasks: [], onboardings: [],
    onboardingItems: [], opportunities: [], deliverables: [],
  });

  const [fichaTab, setFichaTab] = useState<
    "comercial" | "financeiro" | "projetos" | "chamados" | "contatos" | "historico">("comercial");
  const [selectedId, setSelectedId] = useState("");
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [leadId, setLeadId] = useState("");
  const [form, setForm] = useState({
    companyName: "", document: "", contactName: "", email: "", phone: "",
    city: "", state: "",
  });
  const [contactForm, setContactForm] = useState({
    name: "", role: "", email: "", phone: "",
  });
  const [box, setBox] = useState<"cliente" | "lead" | "contato" | null>(null);
  const openBox = (next: typeof box) => {
    fb.setError(null); fb.setMessage(null); setBox(next);
  };

  const data = state.data;
  const healthOf = (client: OpsClientRow) => {
    const now = todayIso();
    const clientOnboardingIds = data.onboardings
      .filter((o) => o.client_id === client.id).map((o) => o.id);
    const renewals = data.contracts
      .filter((c) => c.client_id === client.id && c.status !== "cancelado")
      .map((c) => (c as ContractRow & { ends_on?: string | null }).ends_on)
      .filter(Boolean).sort();
    return clientHealth({
      overduePayments: data.payments.filter((p) =>
        p.client_id === client.id
        && (p.status === "atrasado"
          || (p.status === "previsto" && p.due_date
            && p.due_date < now.slice(0, 10)))).length,
      openCriticalTickets: data.tickets.filter((t) =>
        t.client_id === client.id && t.priority === "critica"
        && !["resolvido", "fechado", "cancelado"].includes(t.status)).length,
      openTickets: data.tickets.filter((t) =>
        t.client_id === client.id
        && !["resolvido", "fechado", "cancelado"].includes(t.status)).length,
      lastContactAt: client.last_contact_at
        ?? data.leads.find((l) => l.id === client.lead_id)?.last_contact_at
        ?? null,
      nextRenewalAt: renewals[0] ?? null,
      pendingOnboardingItems: data.onboardingItems.filter((i) =>
        clientOnboardingIds.includes(i.onboarding_id) && i.required
        && !["concluido", "nao_aplicavel"].includes(i.status)).length,
      overdueTasks: data.tasks.filter((t) =>
        t.client_id === client.id
        && !["concluida", "cancelada"].includes(t.status)
        && t.due_at && t.due_at < now).length,
      todayIso: now,
    });
  };

  const { currency } = useDisplayCurrency();
  const periodState = useListPeriod(
    todayIso(), data.clients.map((c) => c.created_at));
  const list = useCompactList(
    data.clients.filter((c) => periodState.inRange(c.created_at)), {
    search: (c) => [c.company_name, c.email, c.phone, c.city].join(" "),
    filter: (c) => healthOf(c).level,
  });
  const markExpand = useExpand(selectedId || null);
  const selected = data.clients.find((c) => c.id === selectedId);
  const lead = data.leads.find((l) => l.id === leadId);
  const leadDuplicates = lead
    ? findClientDuplicates({
      companyName: lead.company_name, email: lead.email, phone: lead.phone,
      city: lead.city,
    }, data.clients.map((c) => ({
      id: c.id, companyName: c.company_name, document: c.document,
      email: c.email, phone: c.phone, city: c.city,
    })).filter((c) => c.id !== selectedId))
    : [];
  const formDuplicates = form.companyName
    ? findClientDuplicates(form, data.clients.map((c) => ({
      id: c.id, companyName: c.company_name, document: c.document,
      email: c.email, phone: c.phone, city: c.city,
    })))
    : [];

  async function openClient(client: OpsClientRow) {
    setSelectedId(client.id); setTimeline([]); setFichaTab("comercial");
    const result = await ops.clientTimeline(client.id, client.lead_id);
    setTimeline(mergeTimeline(result.data));
  }

  async function convert(clientId?: string, confirmDuplicate = false) {
    if (!lead) return;
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.convertLead(lead.id, clientId ?? null,
      confirmDuplicate);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Cliente pronto: ${result.data?.company_name ?? lead.company_name}.`);
      setBox(null); setLeadId("");
      state.reload();
    }
  }

  async function createClient() {
    if (!form.companyName.trim()) {
      fb.setError("Informe o nome da empresa."); return;
    }
    if (formDuplicates.length > 0 && !await confirmar(
      `Possível duplicidade: ${formDuplicates.map((d) =>
        `${d.companyName} (${d.reasons.join(", ")})`).join("; ")}. `
      + "Criar mesmo assim?")) return;
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.createClient(form);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Cliente adicionado.");
      setBox(null);
      setForm({
        companyName: "", document: "", contactName: "", email: "",
        phone: "", city: "", state: "",
      });
      state.reload();
    }
  }

  async function addContact() {
    if (!selected) return;
    if (!contactForm.name.trim()) {
      fb.setError("Informe o nome do contato."); return;
    }
    fb.setBusy(true); fb.setError(null);
    const result = await ops.createContact({
      clientId: selected.id, ...contactForm,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Contato adicionado à ficha.");
      setBox(null);
      setContactForm({ name: "", role: "", email: "", phone: "" });
      state.reload();
    }
  }

  const related = selected ? {
    contacts: data.contacts.filter((c) => c.client_id === selected.id),
    proposals: data.proposals.filter((p) => p.client_id === selected.id),
    contracts: data.contracts.filter((c) => c.client_id === selected.id
      && (c.currency ?? "BRL").toUpperCase() === currency.code
      && periodState.inRange(c.created_at)),
    projects: data.projects.filter((p) => p.client_id === selected.id),
    tickets: data.tickets.filter((t) => t.client_id === selected.id),
    payments: data.payments.filter((p) => p.client_id === selected.id),
    opportunities: data.opportunities.filter((o) => o.client_id === selected.id),
    deliverables: data.deliverables.filter((d) => d.client_id === selected.id),
    lead: data.leads.find((l) => l.id === selected.lead_id),
  } : null;

  const row = (id: string, title: string, detail: (string | null | undefined | false)[],
    action?: ReactNode) => (
    <li key={id} className="row">
      <span><strong>{title}</strong>
        <small>{detail.filter(Boolean).map((part) => ` · ${part}`).join("")}</small></span>
      {action}
    </li>
  );
  const fichaTabs = related ? {
    comercial: [
      ...related.proposals.map((p) => row(p.id, p.number, [
        p.title, PROPOSAL_STATUS_LABELS[p.status] ?? displayLabel(p.status),
        brl(Number(p.total_amount))])),
      ...related.contracts.map((c) => row(c.id,
        `Contrato ${contractNumberLabel(c.contract_number, c.created_at) ?? ""}`,
        [displayLabel(c.status), formatNativeMoney(Number(c.total_amount ?? 0), currency.code), dateBr(c.created_at)],
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => setOpenContract(c.id)}>Abrir contrato</button>)),
      ...related.opportunities.map((o) => row(o.id, o.title,
        [displayLabel(o.kind), displayLabel(o.status)])),
    ],
    financeiro: related.payments.map((p) => row(p.id, brl(Number(p.amount)),
      [displayLabel(p.status), `vencimento ${dateBr(p.due_date)}`])),
    projetos: [
      ...related.projects.map((p) => row(p.id, p.name, ["projeto", displayLabel(p.status)])),
      ...related.deliverables.map((d) => row(d.id, `${d.title} v${d.version}`,
        [displayLabel(d.status)],
        d.url && <a className="btn btn-ghost btn-sm" href={d.url}
          target="_blank" rel="noreferrer">Abrir</a>)),
    ],
    chamados: related.tickets.map((t) => row(t.id, t.number,
      [t.subject, displayLabel(t.status)])),
    contatos: related.contacts.map((c) => row(c.id, c.name, [c.role, c.email, c.phone],
      c.is_primary && <span className="badge">Principal</span>)),
    historico: timeline.map((event) => row(event.id, event.title,
      [dateBr(event.at), event.detail])),
  } : null;
  const ficha = selected && related && fichaTabs && (
    <>
      <CompactFacts facts={[
        ["Razão social", selected.legal_name],
        ["CNPJ/CPF", selected.document],
        ["E-mail", selected.email],
        ["Telefone", selected.phone],
        ["Lead de origem", related.lead
          ? `${related.lead.company_name} (${leadStatus(related.lead.status)})` : "sem lead"],
      ]} />
      <Tabs label="Ficha do cliente" value={fichaTab} onChange={setFichaTab} tabs={[
        { id: "comercial", label: "Propostas e contratos", count: fichaTabs.comercial.length },
        { id: "financeiro", label: "Pagamentos", count: fichaTabs.financeiro.length },
        { id: "projetos", label: "Projetos e entregas", count: fichaTabs.projetos.length },
        { id: "chamados", label: "Chamados", count: fichaTabs.chamados.length },
        { id: "contatos", label: "Contatos", count: fichaTabs.contatos.length },
        { id: "historico", label: "Linha do tempo", count: fichaTabs.historico.length },
      ]} />
      {fichaTabs[fichaTab].length > 0
        ? <ul className="rows">{fichaTabs[fichaTab]}</ul>
        : <p className="note">Nada registrado ainda.</p>}
    </>
  );

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <h1>Clientes</h1>
        {state.configured && !state.error && (
          <div className="actions">
            <button type="button" className="btn btn-secondary"
              onClick={() => openBox("lead")}>Converter lead</button>
            <button type="button" className="btn btn-primary"
              onClick={() => openBox("cliente")}>Adicionar cliente</button>
          </div>
        )}
      </header>
      <ModuleState {...state} />
      {fb.error && !box && <p className="alert alert-error" role="alert">{friendlyError(fb.error)}</p>}
      {fb.message && <p className="alert alert-ok" role="status">{fb.message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card">
            <PeriodFilter state={periodState} />
            <CurrencySelector />
            <h2>Carteira ({list.total})</h2>
            <CompactTools list={list} label="Buscar cliente" filterLabel="Todas as saúdes"
              options={[["boa", "Boa"], ["atencao", "Atenção"], ["risco", "Em risco"]]} />
            {list.total === 0 ? (
              <p className="note">Nenhum cliente encontrado.</p>
            ) : (
              <CompactGrid>
                {list.visible.map((client) => {
                  const health = healthOf(client);
                  const open = client.id === selectedId;
                  return (
                    <ExpandCard key={client.id} title={client.company_name} open={open}
                      badge={<span className={`badge ${health.level === "risco"
                        ? "badge-danger" : health.level === "atencao"
                          ? "badge-warn" : "badge-ok"}`}>{health.label}</span>}
                      meta={[client.city, client.phone, health.reasons.join("; ")]}
                      onToggle={(touched) => {
                        markExpand(touched);
                        if (open) setSelectedId("");
                        else void openClient(client);
                      }}
                      actions={open && (
                        <>
                          {related && related.contracts[0] ? (
                            <button type="button" className="btn btn-primary btn-sm"
                              onClick={() => setOpenContract(related.contracts[0].id)}>
                              Abrir contrato
                            </button>
                          ) : (
                            <Link className="btn btn-primary btn-sm"
                              href={`/propostas?cliente=${client.id}`}>Criar proposta</Link>
                          )}
                          <button type="button" className="btn btn-secondary btn-sm"
                            onClick={() => openBox("contato")}>Adicionar contato</button>
                          <Link className="btn btn-ghost btn-sm" href="/financeiro">Financeiro</Link>
                        </>
                      )}>
                      {open && ficha}
                    </ExpandCard>
                  );
                })}
              </CompactGrid>
            )}
          </section>

          <CreateBox open={box === "contato"} title="Adicionar contato"
            submitLabel="Salvar contato" onSubmit={() => void addContact()}
            onClose={() => openBox(null)} busy={fb.busy} error={fb.error}>
            <div className="form-grid">
              {([
                ["name", "Nome do contato"], ["role", "Cargo"],
                ["email", "E-mail"], ["phone", "Telefone"],
              ] as const).map(([key, label]) => (
                <label key={key} className="field">{label}
                  <input value={contactForm[key]}
                    onChange={(e) => setContactForm({ ...contactForm, [key]: e.target.value })} />
                </label>
              ))}
            </div>
          </CreateBox>

          <CreateBox open={box === "lead"} title="Converter lead em cliente"
            submitLabel={lead && leadDuplicates.length === 0
              ? "Converter em cliente" : undefined}
            onSubmit={() => void convert()} onClose={() => openBox(null)}
            busy={fb.busy} error={fb.error}>
            <label className="field">Lead
              <select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                <option value="">Selecione…</option>
                {data.leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.company_name} — {leadStatus(l.status)}
                  </option>
                ))}
              </select></label>
            {lead && leadDuplicates.length > 0 && (
              <>
                <p className="alert alert-warn" role="status">
                  Possível duplicidade: {leadDuplicates.map((d) =>
                    `${d.companyName} (${d.reasons.join(", ")})`).join("; ")}.
                  Vincule ao cliente existente ou crie mesmo assim.
                </p>
                <span className="actions">
                  {leadDuplicates.map((d) => (
                    <button key={d.clientId} type="button"
                      className="btn btn-secondary" disabled={fb.busy}
                      onClick={async () => {
                        if (await confirmar(
                          `Vincular o lead ao cliente ${d.companyName}?`)) {
                          void convert(d.clientId, true);
                        }
                      }}>
                      Vincular a {d.companyName}
                    </button>
                  ))}
                  <button type="button" className="btn btn-ghost" disabled={fb.busy}
                    onClick={async () => {
                      if (await confirmar("Criar cliente novo mesmo com duplicidade possível?")) {
                        void convert(undefined, true);
                      }
                    }}>
                    Criar mesmo assim
                  </button>
                </span>
              </>
            )}
          </CreateBox>

          <CreateBox open={box === "cliente"} title="Adicionar cliente"
            submitLabel="Salvar cliente" onSubmit={() => void createClient()}
            onClose={() => openBox(null)} busy={fb.busy} error={fb.error}>
            <div className="form-grid">
              {([
                ["companyName", "Empresa"], ["document", "CNPJ/CPF"],
                ["contactName", "Responsável"], ["email", "E-mail"],
                ["phone", "Telefone"], ["city", "Cidade"], ["state", "UF"],
              ] as const).map(([key, label]) => (
                <label key={key} className="field">{label}
                  <input value={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                </label>
              ))}
            </div>
            {formDuplicates.length > 0 && (
              <p className="alert alert-warn" role="status">
                Possível duplicidade: {formDuplicates.map((d) =>
                  `${d.companyName} (${d.reasons.join(", ")})`).join("; ")}.
              </p>
            )}
          </CreateBox>
        </>
      )}
      <ContractBox contractId={openContract} onClose={() => setOpenContract(null)}
        onChanged={state.reload} />
    </div>
  );
}

/* -------------------------------------------------------------- propostas */

interface ItemLine {
  name: string; description: string; quantity: number;
  unitAmount: number; discount: number;
}

export function ProposalsModule() {
  const nativeApp = useIsNativeApp();
  const [openContract, setOpenContract] = useState<string | null>(null);
  const ops = useMemo(() => createOperationsData(), []);
  const fb = useFeedback();
  const state = useModuleLoad<{
    proposals: ProposalRow[]; items: ProposalItemRow[];
    clients: OpsClientRow[]; leads: LeadOptionRow[];
  }>(async () => {
    const [proposals, items, clients, leads] = await Promise.all([
      ops.listProposals(), ops.listProposalItems(), ops.listOpsClients(),
      ops.listLeadOptions(),
    ]);
    return {
      data: {
        proposals: proposals.data, items: items.data,
        clients: clients.data, leads: leads.data,
      },
      configured: proposals.configured, error: proposals.error,
    };
  }, { proposals: [], items: [], clients: [], leads: [] });

  const [editingId, setEditingId] = useState<string>("");
  // Vindo do cartão do cliente ou do lead: a caixa já abre com ele escolhido.
  const search = useSyncExternalStore(
    () => () => undefined, () => window.location.search, () => "");
  const deepClient = new URLSearchParams(search).get("cliente") ?? "";
  const deepLead = new URLSearchParams(search).get("lead") ?? "";
  const [clientChoice, setClientId] = useState<string | null>(null);
  const clientId = clientChoice ?? deepClient;
  const [leadChoice, setLeadId] = useState<string | null>(null);
  const leadId = leadChoice ?? deepLead;
  const [title, setTitle] = useState("Proposta comercial");
  const [validUntil, setValidUntil] = useState("");
  const [conditions, setConditions] = useState("");
  const [discount, setDiscount] = useState(0);
  const [lines, setLines] = useState<ItemLine[]>([
    { name: "", description: "", quantity: 1, unitAmount: 0, discount: 0 },
  ]);
  const [statusFilter, setStatusFilter] = useState("todas");
  const [docBusy, setDocBusy] = useState("");
  const [boxChoice, setBoxOpen] = useState<boolean | null>(null);
  const boxOpen = boxChoice ?? Boolean(deepClient || deepLead);

  const data = state.data;
  const itemInputs = lines.map((line) => ({
    name: line.name, description: line.description,
    quantity: line.quantity,
    unitAmountCents: amountToCents(line.unitAmount),
    discountCents: amountToCents(line.discount),
  }));
  const totals = proposalTotals(itemInputs, amountToCents(discount));
  const clientName = (id: string | null) =>
    data.clients.find((c) => c.id === id)?.company_name;
  const leadName = (id: string | null) =>
    data.leads.find((l) => l.id === id)?.company_name;

  function clearForm() {
    setEditingId(""); setClientId(""); setLeadId("");
    setTitle("Proposta comercial"); setValidUntil(""); setConditions("");
    setDiscount(0);
    setLines([{ name: "", description: "", quantity: 1, unitAmount: 0, discount: 0 }]);
  }

  function openNew() {
    fb.setError(null); fb.setMessage(null);
    if (editingId) clearForm();
    setBoxOpen(true);
  }

  function closeBox() {
    fb.setError(null); setBoxOpen(false);
    if (editingId) clearForm();
  }

  function edit(proposal: ProposalRow) {
    fb.setError(null); fb.setMessage(null); setBoxOpen(true);
    setEditingId(proposal.id);
    setClientId(proposal.client_id ?? "");
    setLeadId(proposal.lead_id ?? "");
    setTitle(proposal.title);
    setValidUntil(proposal.valid_until ?? "");
    setConditions(proposal.conditions ?? "");
    const items = data.items.filter((i) => i.proposal_id === proposal.id);
    const itemDiscount = items.reduce(
      (sum, i) => sum + Number(i.discount_amount), 0);
    setDiscount(Math.max(0, Number(proposal.discount_amount) - itemDiscount));
    setLines(items.length > 0 ? items.map((i) => ({
      name: i.name, description: i.description ?? "",
      quantity: i.quantity, unitAmount: Number(i.unit_amount),
      discount: Number(i.discount_amount),
    })) : [{ name: "", description: "", quantity: 1, unitAmount: 0, discount: 0 }]);
  }

  async function save() {
    const invalid = validateProposal({
      clientId: clientId || null, leadId: leadId || null,
      validUntil: validUntil || null, items: itemInputs,
      discountCents: amountToCents(discount),
      discountAuthorizedBy: totals.discountCents > 0 ? "sessao" : null,
    });
    if (invalid) { fb.setError(invalid); return; }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.saveProposal({
      id: editingId || undefined, clientId: clientId || null,
      leadId: leadId || null, title, validUntil: validUntil || null,
      conditions, discountCents: amountToCents(discount), items: itemInputs,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Proposta ${result.data?.number ?? ""} gravada.`);
      setBoxOpen(false); clearForm();
      state.reload();
    }
  }

  async function changeStatus(proposal: ProposalRow, status: ProposalStatus) {
    if (!canTransitionProposal(proposal.status, status)) {
      fb.setError(`Uma proposta ${displayLabel(proposal.status).toLowerCase()} não pode passar para ${displayLabel(status).toLowerCase()}.`);
      return;
    }
    if (["aprovada", "recusada", "cancelada"].includes(status)
      && !await confirmar(
        `Marcar a proposta ${proposal.number} como ${PROPOSAL_STATUS_LABELS[status]}?`)) {
      return;
    }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.setProposalStatus(proposal.id, status);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Proposta ${proposal.number}: ${PROPOSAL_STATUS_LABELS[status]}.`);
      state.reload();
    }
  }

  async function duplicate(proposal: ProposalRow) {
    fb.setBusy(true);
    const result = await ops.duplicateProposal(
      proposal, data.items.filter((i) => i.proposal_id === proposal.id));
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Cópia criada: ${result.data?.number ?? ""} (rascunho).`);
      state.reload();
    }
  }

  async function convert(proposal: ProposalRow) {
    if (!await confirmar(
      `Converter a proposta ${proposal.number} em contrato, preservando itens e valores?`)) {
      return;
    }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.convertProposal(proposal.id);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Contrato gerado a partir da proposta.");
      if (result.data) setOpenContract(result.data.id);
      state.reload();
    }
  }

  function preview(proposal: ProposalRow) {
    openPreview(proposal, data.items.filter((i) => i.proposal_id === proposal.id));
  }

  /** Prévia do que está na caixa, antes de gravar. */
  function previewForm() {
    openPreview({
      number: data.proposals.find((p) => p.id === editingId)?.number ?? "em rascunho",
      title, client_id: clientId || null, lead_id: leadId || null,
      valid_until: validUntil || null, conditions: conditions || null,
      subtotal_amount: centsToAmount(totals.subtotalCents),
      discount_amount: centsToAmount(totals.discountCents),
      total_amount: centsToAmount(totals.totalCents),
    }, lines.filter((line) => line.name.trim()).map((line) => ({
      name: line.name, description: line.description, quantity: line.quantity,
      unit_amount: line.unitAmount, discount_amount: line.discount,
    })));
  }

  function openPreview(
    proposal: Pick<ProposalRow, "number" | "title" | "client_id" | "lead_id"
      | "valid_until" | "conditions" | "subtotal_amount" | "discount_amount"
      | "total_amount">,
    items: Pick<ProposalItemRow, "name" | "description" | "quantity"
      | "unit_amount" | "discount_amount">[],
  ) {
    const esc = (v: string) => v.replace(/&/g, "&amp;")
      .replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const rows = items.map((i) => `<tr><td>${esc(i.name)}`
      + `${i.description ? `<br><small>${esc(i.description)}</small>` : ""}</td>`
      + `<td>${i.quantity}</td><td>${brl(Number(i.unit_amount))}</td>`
      + `<td>${brl(i.quantity * Number(i.unit_amount) - Number(i.discount_amount))}</td></tr>`)
      .join("");
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">`
      + `<title>Proposta ${esc(proposal.number)}</title><style>`
      + `body{font-family:Arial,sans-serif;color:#0A1628;margin:48px;line-height:1.55}`
      + `h1{font-size:26px;margin:0 0 4px}h2{color:#0057FF;font-size:16px}`
      + `.meta{color:#5B6B82}table{width:100%;border-collapse:collapse}`
      + `td,th{border-bottom:1px solid #dbe3ef;padding:8px;text-align:left}`
      + `.total{font-size:20px;font-weight:bold}@media print{button{display:none}}`
      + `</style></head><body><p class="meta">InVertex Solutions · Proposta ${esc(proposal.number)}</p>`
      + `<h1>${esc(proposal.title)}</h1>`
      + `<p class="meta">${esc(clientName(proposal.client_id) ?? leadName(proposal.lead_id) ?? "")}`
      + `${proposal.valid_until ? ` · válida até ${dateBr(proposal.valid_until)}` : ""}</p>`
      + `<h2>Itens</h2><table><thead><tr><th>Serviço</th><th>Qtd.</th>`
      + `<th>Unitário</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>`
      + `<p>Subtotal: ${brl(Number(proposal.subtotal_amount))}`
      + `${Number(proposal.discount_amount) > 0
        ? `<br>Desconto: −${brl(Number(proposal.discount_amount))}` : ""}</p>`
      + `<p class="total">Total: ${brl(Number(proposal.total_amount))}</p>`
      + `${proposal.conditions ? `<h2>Condições</h2><p>${esc(proposal.conditions)}</p>` : ""}`
      + `<button onclick="window.print()">Imprimir / salvar PDF</button></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    window.open(url, "_blank", "noreferrer");
  }

  async function proposalPdf(proposal: ProposalRow, share=false) {
    setDocBusy(proposal.id); fb.setError(null);
    try {
      const items=data.items.filter(i=>i.proposal_id===proposal.id);
      const lines=[`Cliente: ${clientName(proposal.client_id)??leadName(proposal.lead_id)??"[preencher]"}`,proposal.valid_until?`Validade: ${dateBr(proposal.valid_until)}`:"","", "Itens",...items.map(i=>`${i.quantity}x ${i.name}${i.description?` — ${i.description}`:""}: ${brl(i.quantity*Number(i.unit_amount)-Number(i.discount_amount))}`),"",`Subtotal: ${brl(Number(proposal.subtotal_amount))}`,Number(proposal.discount_amount)>0?`Desconto: -${brl(Number(proposal.discount_amount))}`:"",`Total: ${brl(Number(proposal.total_amount))}`,"",proposal.conditions?`Condições: ${proposal.conditions}`:"","Garantia de 15 dias e 2 alterações gratuitas em até 1 semana, quando aplicáveis ao escopo."].filter(Boolean);
      const blob=await makePdf({title:`Proposta ${proposal.number} — ${proposal.title}`,subtitle:"InVertex Solutions · Proposta comercial",lines});
      const file=`proposta-${proposal.number}.pdf`;
      const r=share?await shareFile(file,blob,"Proposta InVertex Solutions"):((await downloadBlob(file,blob))?"downloaded":"cancelled");
      fb.setMessage(r==="shared"?"Proposta compartilhada.":r==="cancelled"?"Compartilhamento cancelado.":"PDF baixado.");
    } catch { fb.setError("Não foi possível gerar o PDF agora."); } finally { setDocBusy(""); }
  }

  const { currency } = useDisplayCurrency();
  const periodState = useListPeriod(
    todayIso(), data.proposals.map((p) => p.created_at));
  // Proposta é em real: em USD ela sai da lista, sem converter valor.
  const visible = data.proposals.filter((p) =>
    currency.code === "BRL" && periodState.inRange(p.created_at)
    && (statusFilter === "todas"
    || proposalEffectiveStatus(p.status, p.valid_until, todayIso()) === statusFilter));

  return (
    <div className="page">
      <header className="page-head page-head-row">
        <h1>Propostas</h1>
        {state.configured && !state.error && (
          <div className="actions">
            <button type="button" className="btn btn-primary"
              onClick={openNew}>Adicionar proposta</button>
          </div>
        )}
      </header>
      <ModuleState {...state} />
      {fb.error && !boxOpen && <p className="alert alert-error" role="alert">{friendlyError(fb.error)}</p>}
      {fb.message && <p className="alert alert-ok" role="status">{fb.message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card">
            <PeriodFilter state={periodState} />
            <CurrencySelector />
            <label className="field">Filtrar por status
              <select value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="todas">Todas</option>
                {Object.entries(PROPOSAL_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select></label>
            <h2>Propostas ({visible.length})</h2>
            {visible.length === 0 ? (
              <p className="note">Nenhuma proposta encontrada.</p>
            ) : (
              <CompactGrid>
                {visible.map((proposal) => {
                  const effective = proposalEffectiveStatus(
                    proposal.status, proposal.valid_until, todayIso());
                  const contractId = proposal.converted_contract_id;
                  return (
                    <CompactCard key={proposal.id} title={proposal.title}
                      badge={<span className={`badge${effective === "aprovada" ? " badge-ok" : ""}`}>
                        {PROPOSAL_STATUS_LABELS[effective] ?? displayLabel(effective)}</span>}
                      meta={[proposal.number,
                        clientName(proposal.client_id) ?? leadName(proposal.lead_id) ?? "sem vínculo",
                        brl(Number(proposal.total_amount)),
                        proposal.valid_until && `validade ${dateBr(proposal.valid_until)}`]}
                      actions={(
                        <>
                          <button type="button" className="btn btn-ghost btn-sm"
                            onClick={() => edit(proposal)}>Editar</button>
                          <button type="button" className="btn btn-ghost btn-sm"
                            onClick={() => preview(proposal)}>Prévia/PDF</button>
                          <button type="button" className="btn btn-primary btn-sm"
                            disabled={docBusy === proposal.id}
                            onClick={() => void proposalPdf(proposal)}>
                            {docBusy === proposal.id ? "Gerando…" : "Baixar PDF"}</button>
                          {nativeApp && <button type="button" className="btn btn-ghost btn-sm" disabled={docBusy === proposal.id} onClick={() => void proposalPdf(proposal, true)}>Compartilhar</button>}
                          <button type="button" className="btn btn-ghost btn-sm"
                            disabled={fb.busy}
                            onClick={() => void duplicate(proposal)}>Duplicar</button>
                          {(PROPOSAL_TRANSITIONS[proposal.status as ProposalStatus] ?? [])
                            .map((next) => (
                              <button key={next} type="button"
                                className="btn btn-secondary btn-sm" disabled={fb.busy}
                                onClick={() => void changeStatus(proposal, next)}>
                                {PROPOSAL_STATUS_LABELS[next]}
                              </button>
                            ))}
                          {proposal.status === "aprovada" && !contractId && (
                            <button type="button" className="btn btn-primary btn-sm"
                              disabled={fb.busy}
                              onClick={() => void convert(proposal)}>Gerar contrato</button>
                          )}
                          {contractId && (
                            <button type="button" className="btn btn-secondary btn-sm"
                              onClick={() => setOpenContract(contractId)}>Abrir contrato</button>
                          )}
                        </>
                      )} />
                  );
                })}
              </CompactGrid>
            )}
          </section>

          <CreateBox open={boxOpen} wide
            title={editingId ? "Editar proposta" : "Adicionar proposta"}
            submitLabel="Salvar proposta" onSubmit={() => void save()}
            onClose={closeBox} busy={fb.busy} error={fb.error}
            extraActions={(
              <button type="button" className="btn btn-secondary"
                disabled={fb.busy || !lines.some((line) => line.name.trim())}
                onClick={previewForm}>Prévia/PDF</button>
            )}>
            <div className="form-grid">
              <label className="field">Cliente
                <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {data.clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.company_name}</option>
                  ))}
                </select></label>
              <label className="field">ou Lead
                <select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {data.leads.map((l) => (
                    <option key={l.id} value={l.id}>{l.company_name}</option>
                  ))}
                </select></label>
              <label className="field">Título
                <input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
              <label className="field">Validade
                <input type="date" value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)} /></label>
            </div>
            <h3>Itens</h3>
            {lines.map((line, index) => (
              <div key={index} className="form-grid">
                <label className="field">Serviço/item
                  <input value={line.name} onChange={(e) => setLines(
                    lines.map((l, i) => i === index
                      ? { ...l, name: e.target.value } : l))} /></label>
                <label className="field">Quantidade
                  <input type="number" min={1} value={line.quantity}
                    onChange={(e) => setLines(lines.map((l, i) =>
                      i === index ? { ...l, quantity: Number(e.target.value) } : l))} /></label>
                <label className="field">Preço unitário (R$)
                  <input type="number" min={0} step="0.01" value={line.unitAmount}
                    onChange={(e) => setLines(lines.map((l, i) =>
                      i === index ? { ...l, unitAmount: Number(e.target.value) } : l))} /></label>
                <label className="field">Desconto do item (R$)
                  <input type="number" min={0} step="0.01" value={line.discount}
                    onChange={(e) => setLines(lines.map((l, i) =>
                      i === index ? { ...l, discount: Number(e.target.value) } : l))} /></label>
                <button type="button" className="btn btn-ghost"
                  onClick={() => setLines(lines.filter((_, i) => i !== index))}>
                  Remover item
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost"
              onClick={() => setLines([...lines, {
                name: "", description: "", quantity: 1, unitAmount: 0, discount: 0,
              }])}>
              Adicionar item
            </button>
            <div className="form-grid">
              <label className="field">Desconto geral autorizado (R$)
                <input type="number" min={0} step="0.01" value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value))} /></label>
              <label className="field">Condições
                <input value={conditions}
                  onChange={(e) => setConditions(e.target.value)}
                  placeholder="Ex.: 50% na assinatura, 50% na entrega" /></label>
            </div>
            <p className="note">
              Subtotal {brl(centsToAmount(totals.subtotalCents))}
              {totals.discountCents > 0
                ? ` · desconto −${brl(centsToAmount(totals.discountCents))}` : ""}
              {" · "}<strong>Total {brl(centsToAmount(totals.totalCents))}</strong>
            </p>
          </CreateBox>
        </>
      )}
      <ContractBox contractId={openContract} onClose={() => setOpenContract(null)}
        onChanged={state.reload} />
    </div>
  );
}
