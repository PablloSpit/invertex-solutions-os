"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  createModulesData, type BillingReminderRow,
} from "@/lib/data/modules";
import {
  BILLING_SERVICES, billingKindFor, billingReminderMessage,
  billingServiceLabel, billingUrgency, billingWhatsappLink,
  dateInSaoPaulo, monthlyCentsForService,
  type BillingReminderStatus, type BillingService,
} from "@/lib/domain/billing-reminders";
import { caktoSellerLabel, type CaktoSellerKey } from "@/lib/domain/cakto";
import { DEFAULT_PRICING, formatPriceCents } from "@/lib/domain/pricing";
import { ModuleState, useModuleLoad } from "./shared";
import { CurrencySelector, PeriodFilter, useDisplayCurrency, useListPeriod } from "./SalesOverview";

const FILTERS = [
  { id: "abertos", label: "Abertos" },
  { id: "vencidos", label: "Vencidos" },
  { id: "hoje", label: "Hoje" },
  { id: "proximos", label: "Próximos 7 dias" },
  { id: "pagos", label: "Pagos" },
  { id: "todos", label: "Todos" },
] as const;
type Filter = (typeof FILTERS)[number]["id"];

const STATUS_LABEL: Record<BillingReminderStatus, string> = {
  pendente: "Pendente", cobrado: "Cobrado",
  pago: "Pago", cancelado: "Cancelado",
};

const formatDate = (yyyyMmDd: string): string =>
  yyyyMmDd.split("-").reverse().join("/");

/**
 * Cobranças de mensalidade: lembrete 30 dias após a venda (Cakto ou
 * manual), recorrente, com contato do cliente e WhatsApp aberto com
 * a mensagem pronta + link da mensalidade do dono. Se a Cakto cobrar
 * sozinha após 30 dias, o interruptor transforma em conferência.
 */
export function BillingRemindersModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad(async () => {
    const [reminders, pricing, clients] = await Promise.all([
      db.listBillingReminders(), db.getPricingSettings(), db.listClients(),
    ]);
    return {
      data: {
        reminders: reminders.data.reminders,
        caktoChargesAfter30Days: reminders.data.caktoChargesAfter30Days,
        senderName: reminders.data.senderName,
        pricing: pricing.data, clients: clients.data,
      },
      configured: reminders.configured,
      error: reminders.error ?? pricing.error,
    };
  }, {
    reminders: [] as BillingReminderRow[],
    caktoChargesAfter30Days: false, senderName: null as string | null,
    pricing: DEFAULT_PRICING,
    clients: [] as Awaited<ReturnType<typeof db.listClients>>["data"],
  });

  const [filter, setFilter] = useState<Filter>("abertos");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false); const [confirmId,setConfirmId]=useState(""); const [notice,setNotice]=useState("");
  const [form, setForm] = useState({
    service: "otimizacao_google" as BillingService,
    clientId: "", customerName: "", customerPhone: "",
    customerEmail: "", soldOn: dateInSaoPaulo(new Date().toISOString()),
  });

  // Rede de segurança do cron das 07h: ao abrir Cobranças, o servidor
  // confere mensalidades vencendo e avisa o dono (push celular/desktop,
  // deduplicado por dia; falha não bloqueia a tela).
  useEffect(() => {
    void fetch("/api/notifications/event", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "cobrancas" }), keepalive: true,
    }).catch(() => undefined);
  }, []);

  const today = dateInSaoPaulo(new Date().toISOString());
  const { currency } = useDisplayCurrency();
  const periodState = useListPeriod(
    new Date().toISOString(), state.data.reminders.map((r) => r.due_on));
  const kind = billingKindFor(state.data.caktoChargesAfter30Days);
  const visible = state.data.reminders.filter((r) => {
    if ((r.currency ?? "BRL").toUpperCase() !== currency.code) return false;
    if (!periodState.inRange(r.due_on)) return false;
    const urgency = billingUrgency(
      { dueOn: r.due_on, status: r.status }, today);
    switch (filter) {
      case "abertos": return urgency !== "fechado";
      case "vencidos": return urgency === "vencido";
      case "hoje": return urgency === "hoje";
      case "proximos": return urgency === "proximo" || urgency === "hoje";
      case "pagos": return r.status === "pago";
      default: return true;
    }
  });
  const overdueCount = state.data.reminders.filter(
    (r) => billingUrgency({ dueOn: r.due_on, status: r.status }, today)
      === "vencido").length;

  async function changeStatus(
    reminder: BillingReminderRow, status: BillingReminderStatus,
  ) {
    setBusyId(reminder.id);
    setActionError(null);
    const result = await db.updateBillingReminderStatus(reminder, status);
    setBusyId(null);
    if (result.error) setActionError(result.error);
    else {state.setData({...state.data,reminders:state.data.reminders.map(r=>r.id===reminder.id?{...r,status}:r)});setNotice(status==="pago"?"Conferido e marcado como pago.":status==="cancelado"?"Cobrança cancelada.":"Cobrança marcada como cobrada.");}
  }

  async function toggleAutoCharge() {
    setActionError(null);
    const result = await db.saveBillingReminderSettings(
      !state.data.caktoChargesAfter30Days);
    if (result.error) setActionError(result.error);
    else state.setData({...state.data,caktoChargesAfter30Days:!state.data.caktoChargesAfter30Days});
  }

  async function submitManual(event: React.FormEvent) {
    event.preventDefault();
    setBusyId("manual");
    setActionError(null);
    const result = await db.createBillingReminder({
      service: form.service,
      clientId: form.clientId || null,
      customerName: form.customerName,
      customerPhone: form.customerPhone,
      customerEmail: form.customerEmail,
      monthlyCents: monthlyCentsForService(form.service, state.data.pricing),
      soldOn: form.soldOn,
    });
    setBusyId(null);
    if (result.error) {
      setActionError(result.error);
    } else {
      setShowForm(false);
      state.reload();
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Mensalidade sem esquecer</p>
        <h1>Cobranças</h1>
        <p className="lead">
          Venda de entrada ou assinatura gera lembrete para 30 dias
          depois, recorrente todo mês, com o contato do cliente e a
          mensagem pronta com o link da mensalidade. O aviso chega por
          notificação no celular e no computador/notebook (ative em
          Configurações em cada aparelho).
          {overdueCount > 0 ? ` ${overdueCount} vencido(s) agora.` : ""}
        </p>
      </header>

      <ModuleState {...state} />
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}
      {actionError && (
        <p className="alert alert-error" role="alert">{actionError}</p>
      )}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card compact-card">
            <div className="paylink-head">
              <h2>
                {state.data.caktoChargesAfter30Days
                  ? "Conferência ativa"
                  : "Cobrança manual ativa"}
              </h2>
              <button type="button" className="btn btn-ghost"
                onClick={() => void toggleAutoCharge()}>
                {state.data.caktoChargesAfter30Days
                  ? "Voltar para cobrança manual"
                  : "A Cakto já cobra após 30 dias"}
              </button>
            </div>
            <p className="note">
              {state.data.caktoChargesAfter30Days
                ? "A Cakto cobra a mensalidade sozinha após 30 dias: aqui você só confere se caiu, sem cobrar de novo."
                : "Enquanto a Cakto não cobra a mensalidade só após 30 dias, o lembrete é para você cobrar pelo WhatsApp com o link pronto."}
            </p>
          </section>

          <PeriodFilter state={periodState} />
          <CurrencySelector />
          <div className="paylink-filters" role="group"
            aria-label="Filtrar cobranças">
            {FILTERS.map((f) => (
              <button key={f.id} type="button"
                className={`btn ${filter === f.id ? "btn-secondary" : "btn-ghost"}`}
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
            <button type="button" className="btn btn-primary"
              onClick={() => setShowForm((v) => !v)}>
              {showForm ? "Fechar cadastro" : "Cadastrar venda manual"}
            </button>
          </div>

          {showForm && (
            <form className="card compact-card" onSubmit={submitManual}>
              <h2>Nova mensalidade manual</h2>
              <p className="note">
                O lembrete nasce para 30 dias depois da data da venda e
                repete todo mês.
              </p>
              <label className="field">Serviço
                <select value={form.service}
                  onChange={(e) => setForm({
                    ...form, service: e.target.value as BillingService,
                  })}>
                  {BILLING_SERVICES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} — {formatPriceCents(
                        monthlyCentsForService(s.id, state.data.pricing))}/mês
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">Cliente já cadastrado (opcional)
                <select value={form.clientId} onChange={(e) => {
                  const client = state.data.clients
                    .find((c) => c.id === e.target.value);
                  setForm({
                    ...form, clientId: e.target.value,
                    customerName: client?.company_name ?? form.customerName,
                    customerPhone: client?.phone ?? form.customerPhone,
                    customerEmail: client?.email ?? form.customerEmail,
                  });
                }}>
                  <option value="">Sem vínculo</option>
                  {state.data.clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.company_name}</option>
                  ))}
                </select>
              </label>
              <label className="field">Nome do cliente
                <input required value={form.customerName}
                  onChange={(e) => setForm(
                    { ...form, customerName: e.target.value })} />
              </label>
              <label className="field">WhatsApp (com DDD)
                <input required inputMode="tel" value={form.customerPhone}
                  onChange={(e) => setForm(
                    { ...form, customerPhone: e.target.value })} />
              </label>
              <label className="field">E-mail (opcional)
                <input type="email" value={form.customerEmail}
                  onChange={(e) => setForm(
                    { ...form, customerEmail: e.target.value })} />
              </label>
              <label className="field">Data da venda/entrada
                <input type="date" required value={form.soldOn}
                  onChange={(e) => setForm(
                    { ...form, soldOn: e.target.value })} />
              </label>
              <span className="actions">
                <button type="submit" className="btn btn-primary"
                  disabled={busyId === "manual"}>
                  Criar lembrete (+30 dias)
                </button>
              </span>
            </form>
          )}

          <div className="paylink-grid">
            {visible.map((reminder) => {
              const urgency = billingUrgency(
                { dueOn: reminder.due_on, status: reminder.status }, today);
              const message = billingReminderMessage({
                customerName: reminder.customer_name,
                service: reminder.service,
                monthlyCents: reminder.monthly_cents
                  ?? monthlyCentsForService(
                    reminder.service, state.data.pricing),
                paymentLink: reminder.paymentLink,
                senderName: state.data.senderName,
                kind,
              });
              const whatsapp = billingWhatsappLink(
                reminder.customer_phone, message);
              const open = urgency !== "fechado";
              return (
                <section className="card compact-card paylink-card billing-card"
                  key={reminder.id}>
                  <div className="paylink-head billing-card-head">
                    <h2>{reminder.customer_name ?? "Cliente sem nome"}</h2>
                    <span className="badge billing-amount">
                      {formatPriceCents(reminder.monthly_cents ?? 0, currency.code)}/mês
                    </span>
                  </div>
                  <p className="note">
                    {billingServiceLabel(reminder.service)} · ciclo{" "}
                    {reminder.cycle} · vence {formatDate(reminder.due_on)}
                    {urgency === "vencido" ? " (vencido)" : ""}
                    {urgency === "hoje" ? " (hoje)" : ""}
                    {" · "}{STATUS_LABEL[reminder.status]}
                    {reminder.seller
                      ? ` · venda de ${caktoSellerLabel(
                        reminder.seller as CaktoSellerKey)}` : ""}
                    {reminder.origin === "manual" ? " · manual" : " · Cakto"}
                  </p>
                  <p className="note">
                    {reminder.customer_phone ?? "Sem telefone"}
                    {reminder.customer_email
                      ? ` · ${reminder.customer_email}` : ""}
                  </p>
                  {open && !reminder.paymentLink
                    && kind === "cobranca" && (
                    <p className="note">
                      Link da mensalidade ainda não cadastrado para o
                      dono desta venda.{" "}
                      <Link href="/configuracoes">
                        Cadastrar em Configurações
                      </Link>
                    </p>
                  )}
                  {open && (
                    <span className="actions billing-actions">
                      {whatsapp ? (
                        <a className="btn btn-primary" href={whatsapp}
                          target="_blank" rel="noreferrer">
                          {kind === "conferencia"
                            ? "Conferir no WhatsApp"
                            : "Cobrar no WhatsApp"}
                        </a>
                      ) : (
                        <span className="note">
                          Telefone inválido para WhatsApp.
                        </span>
                      )}
                      {kind === "cobranca"
                        && reminder.status === "pendente" && (
                        <button type="button" className="btn btn-secondary"
                          disabled={busyId === reminder.id}
                          onClick={() => void changeStatus(
                            reminder, "cobrado")}>
                          Marcar cobrado
                        </button>
                      )}
                      {confirmId===reminder.id ? <>
                        <button type="button" className="btn btn-primary" disabled={busyId===reminder.id} onClick={()=>{setConfirmId("");void changeStatus(reminder,"pago")}}>Confirmar que caiu</button>
                        <button type="button" className="btn btn-ghost" onClick={()=>setConfirmId("")}>Voltar</button></> :
                      <button type="button" className="btn btn-secondary" disabled={busyId===reminder.id} onClick={()=>setConfirmId(reminder.id)}>{kind==="conferencia"?"Conferido, caiu":"Marcar pago"}</button>}
                      {confirmId===`cancel-${reminder.id}` ? <>
                        <button type="button" className="btn btn-danger" disabled={busyId===reminder.id} onClick={()=>{setConfirmId("");void changeStatus(reminder,"cancelado")}}>Confirmar cancelamento</button>
                        <button type="button" className="btn btn-ghost" onClick={()=>setConfirmId("")}>Voltar</button></> :
                      <button type="button" className="btn btn-ghost" disabled={busyId===reminder.id} onClick={()=>setConfirmId(`cancel-${reminder.id}`)}>Cancelar</button>}
                    </span>
                  )}
                </section>
              );
            })}
          </div>
          {visible.length === 0 && (
            <p className="note">
              Nenhuma cobrança neste filtro. Venda de entrada/assinatura
              na Cakto cria o lembrete sozinha; ou cadastre a venda
              manual acima.
            </p>
          )}
        </>
      )}
    </div>
  );
}
