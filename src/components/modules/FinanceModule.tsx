"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  deriveFinance, paymentMethodLabel, profitSplit, profitSplitDefined,
} from "@/lib/domain/finance";
import type { FinanceSettingsValue } from "@/lib/domain/modules";
import {
  createModulesData, type ClientRow, type ContractRow, type CostRow,
  type PaymentRow, type ProjectRow,
} from "@/lib/data/modules";
import { brl, useModuleLoad } from "./shared";

interface FinanceData {
  payments: PaymentRow[]; costs: CostRow[]; contracts: ContractRow[];
  projects: ProjectRow[]; clients: ClientRow[];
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
 * Financeiro derivado: nada é cadastrado à mão aqui. Recebido, a receber e
 * custos nascem do fechamento do contrato em Contratos (pagamento por
 * parcela, custo do domínio); aqui só se acompanha e marca parcela paga.
 */
export function FinanceModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad<FinanceData>(async () => {
    const [payments, costs, projects, clients, settings, contracts] = await Promise.all([
      db.listPayments(), db.listCosts(), db.listProjects(),
      db.listClients(), db.getFinanceSettings(), db.listContracts(),
    ]);
    return {
      data: {
        payments: payments.data, costs: costs.data, projects: projects.data,
        clients: clients.data, settings: settings.data, contracts: contracts.data,
      },
      configured: payments.configured, error: payments.error ?? costs.error ?? contracts.error,
    };
  }, {
    payments: [], costs: [], projects: [], clients: [], contracts: [],
    settings: { profitSharePercent: {}, commissionPercent: null, cashReserveAmount: null, cashReservePercent: null, monthlyGoal: null },
  });

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const summary = useMemo(
    () => deriveFinance({
      payments: state.data.payments, contracts: state.data.contracts,
      costs: state.data.costs, todayIso: new Date().toISOString(),
    }),
    [state.data.payments, state.data.contracts, state.data.costs],
  );
  const splitDefined = profitSplitDefined(state.data.settings);
  const split = splitDefined
    ? profitSplit({
      netRevenue: summary.receivedNet, costs: summary.costs, commissions: 0,
      settings: state.data.settings,
    })
    : null;

  const clientName = (contract: ContractRow) =>
    state.data.clients.find((c) => c.id === contract.client_id)?.company_name ?? "Cliente";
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
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Caixa derivado dos contratos fechados</p>
        <h1>Financeiro</h1>
        <p className="lead">
          Sem cadastro manual: ao fechar um cliente em{" "}
          <Link href="/contratos">Contratos</Link>, a cobrança nasce aqui —
          Pix direto no banco, cartão via link Cakto ou presencial Infinity
          Pay, com parcelas, vencimento e taxas repassadas ao cliente.
        </p>
      </header>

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
          <section className="grid" aria-label="Indicadores financeiros">
            <article className="card"><p className="metric-label">Recebido (líquido)</p>
              <p className="metric-value">{brl(summary.receivedNet)}</p>
              <small>{summary.paidCount} parcela(s) paga(s) · taxas {brl(summary.fees)}</small></article>
            <article className="card"><p className="metric-label">A receber</p>
              <p className="metric-value">{brl(summary.receivable)}</p>
              <small>
                {brl(summary.pendingFromPayments)} em parcelas de contratos
                {summary.pendingFromContractsWithoutPayments > 0 && (
                  <> · {brl(summary.pendingFromContractsWithoutPayments)} de{" "}
                    {summary.contractsWithoutPayments} contrato(s) sem cobrança gerada</>
                )}
              </small>
              {summary.overdue > 0 && <span className="badge badge-warn">
                {brl(summary.overdue)} vencido</span>}</article>
            <article className="card"><p className="metric-label">Custos</p>
              <p className="metric-value">{brl(summary.costs)}</p>
              <small>Derivados dos contratos (ex.: domínio Registro.br)</small></article>
            <article className="card"><p className="metric-label">Saldo (recebido − custos)</p>
              <p className="metric-value">{brl(summary.balance)}</p>
              <small>
                Contratos fechados: {brl(summary.contractedTotal)}
                {state.data.settings.monthlyGoal != null && (
                  <> · meta mensal {brl(state.data.settings.monthlyGoal)}</>
                )}
              </small></article>
          </section>

          <section className="card">
            <h2>Divisão de lucro</h2>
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
                      em <Link href="/configuracoes">Configurações</Link> para virar valor em R$)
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
                <Link href="/configuracoes">Configurações</Link>.
              </p>
            )}
          </section>

          <section className="card">
            <h2>Cobrança por contrato ({state.data.contracts.length})</h2>
            {state.data.contracts.length === 0
              ? <p className="note">
                  Nenhum contrato ainda. Ao fechar um cliente em Contratos, a
                  cobrança aparece aqui com método, parcelas e link.
                </p>
              : (
                <ul className="rows">
                  {state.data.contracts.map((contract) => {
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
                            {" · "}{paymentMethodLabel(contract.payment_method)}
                            {contract.gateway ? ` (${contract.gateway})` : ""}
                            {contract.installments && contract.installments > 1
                              ? ` em ${contract.installments}x` : " à vista"}
                            {" · "}{CONTRACT_STATUS[contract.status] ?? contract.status}
                            {contract.domain_years
                              ? ` · domínio ${contract.domain_years} ano(s)` : ""}
                            {contract.items && contract.items.length > 0
                              ? ` · ${contract.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}`
                              : ""}
                            {contract.payment_link
                              ? <> · <a href={contract.payment_link} target="_blank" rel="noreferrer">link Cakto</a></>
                              : ""}
                          </small>
                          <small>
                            {payments.length === 0
                              ? "Sem cobrança gerada (contrato anterior à integração)."
                              : `${paid.length}/${payments.length} parcela(s) paga(s) · ` +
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
            <h2>Pagamentos ({state.data.payments.length})</h2>
            {state.data.payments.length === 0
              ? <p className="note">
                  Nenhum pagamento ainda. Eles são gerados ao fechar um
                  contrato — não há cadastro manual aqui.
                </p>
              : (
                <ul className="rows">
                  {state.data.payments.map((payment) => (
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
                          {Number(payment.fee_amount) > 0
                            ? ` · taxa ${brl(Number(payment.fee_amount))} repassada ao cliente`
                            : ""}
                          {payment.payment_link
                            ? <> · <a href={payment.payment_link} target="_blank" rel="noreferrer">link Cakto</a></>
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
            <h2>Custos ({state.data.costs.length})</h2>
            {state.data.costs.length === 0
              ? <p className="note">
                  Nenhum custo ainda. O custo do domínio é registrado ao
                  fechar o contrato.
                </p>
              : (
                <ul className="rows">
                  {state.data.costs.map((cost) => (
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
