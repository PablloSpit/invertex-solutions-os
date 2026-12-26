"use client";
import { plural } from "@/lib/domain/plural";
import { useMemo, useState } from "react";
import {
  deriveFinance, paymentMethodLabel, profitSplit, profitSplitDefined,
} from "@/lib/domain/finance";
import { saoPauloDay } from "@/lib/domain/dashboard";
import type { FinanceSettingsValue } from "@/lib/domain/modules";
import {
  createModulesData, type ClientRow, type ContractRow, type CostRow,
  type PaymentRow, type ProjectRow,
} from "@/lib/data/modules";
import { brl, useModuleLoad } from "./shared";
import { centsToAmount, summarizeBilling } from "@/lib/domain/operations";
import {
  CurrencySelector, SalesChartCard, SalesKpis, SalesPeriodFilter, SalesRankings, useSalesPeriod,
} from "./SalesOverview";

interface FinanceData {
  payments: PaymentRow[]; costs: CostRow[]; contracts: ContractRow[];
  projects: ProjectRow[]; clients: ClientRow[];
  people: { id: string; fullName: string }[];
  settings: FinanceSettingsValue;
}

const PAYMENT_STATUS: Record<string, string> = {
  previsto: "Previsto", pago: "Pago", atrasado: "Atrasado",
  cancelado: "Cancelado", estornado: "Estornado",
};
const CONTRACT_STATUS: Record<string, string> = {
  rascunho: "Rascunho", gerado: "Gerado", fechado: "Fechado", cancelado: "Cancelado",
};
const dateBr = (iso: string | null) => {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

/**
 * Financeiro derivado: nada é cadastrado à mão aqui. Vendas, recebido, a
 * receber e custos nascem do fechamento do contrato em Contratos; aqui se
 * acompanha por período (hoje, ontem, 7/15/30 dias ou por mês), vê o que
 * mais vendeu e quem vendeu, e marca parcela paga.
 */
export function FinanceModule() {
  const db = useMemo(() => createModulesData(), []);
  const nowIso = useMemo(() => new Date().toISOString(), []);
  const state = useModuleLoad<FinanceData>(async () => {
    const [payments, costs, projects, clients, settings, contracts, people] =
      await Promise.all([
        db.listPayments(), db.listCosts(), db.listProjects(),
        db.listClients(), db.getFinanceSettings(), db.listContracts(),
        db.listPeople(),
      ]);
    return {
      data: {
        payments: payments.data, costs: costs.data, projects: projects.data,
        clients: clients.data, settings: settings.data, contracts: contracts.data,
        people: people.data.map((p) => ({ id: p.id, fullName: p.fullName })),
      },
      configured: payments.configured, error: payments.error ?? costs.error ?? contracts.error,
    };
  }, {
    payments: [], costs: [], projects: [], clients: [], contracts: [], people: [],
    settings: { profitSharePercent: {}, commissionPercent: null, cashReserveAmount: null, cashReservePercent: null, monthlyGoal: null },
  });

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const periodState = useSalesPeriod({
    contracts: state.data.contracts, payments: state.data.payments,
    costs: state.data.costs, people: state.data.people, nowIso,
  });
  const summary = periodState.summary;
  const range = periodState.range;

  // Totais gerais (sem recorte) para o contrato antigo sem cobrança gerada.
  const totals = useMemo(
    () => deriveFinance({
      payments: state.data.payments, contracts: state.data.contracts,
      costs: state.data.costs, todayIso: nowIso,
    }),
    [state.data.payments, state.data.contracts, state.data.costs, nowIso],
  );

  const splitDefined = profitSplitDefined(state.data.settings);
  const split = splitDefined && summary
    ? profitSplit({
      netRevenue: summary.received, costs: summary.costs, commissions: 0,
      settings: state.data.settings,
    })
    : null;

  const inPeriod = (day: string | null) =>
    range !== null && day !== null && day >= range.startDay && day <= range.endDay;
  const periodContracts = state.data.contracts.filter(
    (contract) => inPeriod(saoPauloDay(contract.created_at)));
  // Pagamentos: em aberto sempre visíveis (para marcar pago) + pagos do período.
  const visiblePayments = state.data.payments.filter((payment) =>
    payment.status === "previsto" || payment.status === "atrasado"
    || (payment.status === "pago" && payment.paid_at
      && inPeriod(saoPauloDay(payment.paid_at))));
  const periodCosts = state.data.costs.filter(
    (cost) => inPeriod(cost.incurred_at.slice(0, 10)));

  const clientName = (contract: ContractRow) =>
    state.data.clients.find((c) => c.id === contract.client_id)?.company_name ?? "Cliente";
  const sellerName = (contract: ContractRow) =>
    contract.sold_by
      ? state.data.people.find((p) => p.id === contract.sold_by)?.fullName ?? null
      : null;
  const projectName = (id: string | null) =>
    id ? state.data.projects.find((p) => p.id === id)?.name ?? "Projeto" : null;
  const paymentClientName = (payment: PaymentRow) =>
    state.data.clients.find((c) => c.id === payment.client_id)?.company_name
    ?? projectName(payment.project_id);
  const contractPayments = (contractId: string) =>
    state.data.payments.filter((p) => p.contract_id === contractId);

  async function changePaymentStatus(payment: PaymentRow, next: string) {
    setBusy(true); setError(null); setMessage(null);
    const result = await db.updatePaymentStatus(payment, next);
    setBusy(false);
    if (result.error) setError(result.error);
    else {
      setMessage(next === "pago" ? "Parcela marcada como paga." : "Pagamento atualizado.");
      state.reload();
    }
  }

  return (
    <div className="page dash">
      <header className="page-head">
        <p className="eyebrow">Vendas e caixa derivados dos contratos fechados</p>
        <h1>Financeiro</h1>
        <p className="lead">Vendas, recebimentos e caixa.</p>
      </header>

      <SalesPeriodFilter state={periodState} />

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

      {!state.loading && state.configured && !state.error && summary && (
        <>
          <CurrencySelector />
          <SalesKpis summary={summary} />
          {(() => {
            const billing = summarizeBilling({
              contracts: state.data.contracts.map((c) => ({
                totalAmount: c.total_amount, status: c.status,
              })),
              payments: state.data.payments.map((p) => ({
                amount: Number(p.amount), status: p.status,
                dueDate: p.due_date, paidAt: p.paid_at,
              })),
              todayIso: nowIso,
            });
            return (
              <section className="grid" aria-label="Faturado, recebido e previsto">
                {([
                  ["Faturado (contratos)", billing.billedCents],
                  ["Recebido", billing.receivedCents],
                  ["Previsto a receber", billing.forecastCents],
                  ["Vencido", billing.overdueCents],
                ] as const).map(([label, cents]) => (
                  <article key={label} className="card">
                    <p className="metric-label">{label}</p>
                    <p className="metric-value">{brl(centsToAmount(cents))}</p>
                  </article>
                ))}
              </section>
            );
          })()}
          <SalesChartCard summary={summary} />
          <SalesRankings summary={summary} />

          {totals.pendingFromContractsWithoutPayments > 0 && (
            <p className="dash-note">
              Além das parcelas, há {brl(totals.pendingFromContractsWithoutPayments)} de{" "}
              {plural(totals.contractsWithoutPayments, "contrato antigo", "contratos antigos")} sem cobrança
              gerada, contados uma única vez no a receber geral (
              {brl(totals.receivable)}).
            </p>
          )}
          {state.data.settings.monthlyGoal != null && (
            <p className="dash-note">
              Meta mensal definida: {brl(state.data.settings.monthlyGoal)}.
            </p>
          )}

          <section className="card">
            <h2>Divisão de lucro do período</h2>
            {split?.ok ? (
              <ul className="scope-list">
                <li>
                  Reserva de caixa: {brl(split.value.reserve)}
                  {split.value.reserveMode === "amount" ? (
                    <small>
                      {" "}(valor fixo configurado: {brl(split.value.reserveConfigured)}
                      {split.value.reserve < split.value.reserveConfigured
                        ? "; separada até o limite do lucro do período" : ""})
                    </small>
                  ) : (
                    <small>
                      {" "}({split.value.reserveConfigured}% — formato antigo; regrave
                      em <strong>Configurações</strong> para virar valor em R$)
                    </small>
                  )}
                </li>
                <li>Distribuível: {brl(split.value.distributable)}</li>
                {Object.entries(split.value.shares).map(([person, value]) => (
                  <li key={person}>{person}: {brl(value)}</li>
                ))}
              </ul>
            ) : (
              <p className="note">
                Divisão de lucro a definir em{" "}
                <strong>Configurações</strong>.
              </p>
            )}
          </section>

          <section className="card">
            <h2>Cobrança por contrato no período ({periodContracts.length})</h2>
            {periodContracts.length === 0
              ? <p className="note">
                  Nenhum contrato neste período. Ao fechar um cliente em
                  Contratos, a cobrança aparece aqui com método, parcelas e link.
                </p>
              : (
                <ul className="rows">
                  {periodContracts.map((contract) => {
                    const payments = contractPayments(contract.id);
                    const paid = payments.filter((p) => p.status === "pago");
                    const pending = payments.filter(
                      (p) => p.status === "previsto" || p.status === "atrasado");
                    const received = paid.reduce(
                      (sum, p) => sum + Number(p.net_amount ?? p.amount), 0);
                    const receivable = pending.reduce(
                      (sum, p) => sum + Number(p.amount), 0);
                    return (
                      <li key={contract.id} className="row">
                        <span>
                          <strong>{clientName(contract)}</strong>
                          {" · "}{contract.total_amount != null
                            ? brl(Number(contract.total_amount)) : "sem valor"}
                          <small>
                            {" · "}{dateBr(contract.created_at)}
                            {sellerName(contract) ? ` · vendeu: ${sellerName(contract)}` : ""}
                            {" · "}{paymentMethodLabel(contract.payment_method)}
                            {contract.gateway ? ` (${contract.gateway})` : ""}
                            {contract.installments && contract.installments > 1
                              ? ` em ${contract.installments}x` : " à vista"}
                            {" · "}{CONTRACT_STATUS[contract.status] ?? contract.status}
                            {contract.services && contract.services.length > 0
                              ? ` · ${contract.services.map((s) => s.name).join(", ")}`
                              : ""}
                            {contract.domain_years
                              ? ` · domínio de ${plural(contract.domain_years, "ano", "anos")}` : ""}
                            {contract.items && contract.items.length > 0
                              ? ` · ${contract.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}`
                              : ""}
                            {contract.payment_link
                              ? <> · <a className="btn btn-ghost btn-sm" href={contract.payment_link} target="_blank" rel="noreferrer">link Cakto</a></>
                              : ""}
                          </small>
                          <small>
                            {payments.length === 0
                              ? "Sem cobrança gerada (contrato anterior à integração)."
                              : `${paid.length}/${plural(payments.length, "parcela paga", "parcelas pagas")} · ` +
                                `recebido ${brl(received)} · a receber ${brl(receivable)}`}
                          </small>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
          </section>

          <section className="card">
            <h2>Pagamentos ({visiblePayments.length})</h2>
            <p className="note">
              Parcelas em aberto de qualquer data, para marcar pago, mais as
              pagas dentro do período selecionado.
            </p>
            {visiblePayments.length === 0
              ? <p className="note">
                  Nenhum pagamento em aberto nem pago neste período. Eles são
                  gerados ao fechar um contrato — não há cadastro manual aqui.
                </p>
              : (
                <ul className="rows">
                  {visiblePayments.map((payment) => (
                    <li key={payment.id} className="row">
                      <span>
                        <strong>{brl(Number(payment.amount))}</strong>
                        <small>
                          {" · "}{PAYMENT_STATUS[payment.status] ?? payment.status}
                          {payment.installment_number && payment.installments
                            ? ` · parcela ${payment.installment_number}/${payment.installments}`
                            : payment.installments && payment.installments > 1
                              ? ` · em ${payment.installments}x` : ""}
                          {" · "}{paymentMethodLabel(payment.method)}
                          {payment.gateway ? ` (${payment.gateway})` : ""}
                          {paymentClientName(payment)
                            ? ` · ${paymentClientName(payment)}` : ""}
                          {payment.due_date
                            ? ` · vence ${dateBr(payment.due_date)}` : ""}
                          {payment.status === "pago" && payment.paid_at
                            ? ` · pago em ${dateBr(payment.paid_at)}` : ""}
                          {Number(payment.fee_amount) > 0
                            ? ` · taxa ${brl(Number(payment.fee_amount))} repassada ao cliente`
                            : ""}
                          {payment.payment_link
                            ? <> · <a className="btn btn-ghost btn-sm" href={payment.payment_link} target="_blank" rel="noreferrer">link Cakto</a></>
                            : ""}
                        </small>
                      </span>
                      {payment.status !== "pago" && payment.status !== "cancelado" && (
                        <button type="button" className="btn btn-ghost" disabled={busy}
                          onClick={() => void changePaymentStatus(payment, "pago")}>
                          Marcar pago
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
          </section>

          <section className="card">
            <h2>Custos do período ({periodCosts.length})</h2>
            {periodCosts.length === 0
              ? <p className="note">
                  Nenhum custo neste período. O custo do domínio é registrado
                  ao fechar o contrato.
                </p>
              : (
                <ul className="rows">
                  {periodCosts.map((cost) => (
                    <li key={cost.id} className="row">
                      <span>
                        <strong>{cost.category}</strong> · {brl(Number(cost.amount))}
                        <small>
                          {" · "}{dateBr(cost.incurred_at)}
                          {cost.description ? ` · ${cost.description}` : ""}
                          {projectName(cost.project_id)
                            ? ` · projeto: ${projectName(cost.project_id)}` : ""}
                        </small>
                      </span>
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
