"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { grossUp, netAfterFee, profitSplit } from "@/lib/domain/finance";
import { summarizeFinance, type FinanceSettingsValue } from "@/lib/domain/modules";
import {
  createModulesData, type ClientRow, type CostRow,
  type PaymentRow, type ProjectRow,
} from "@/lib/data/modules";
import { brl, ModuleState, useModuleLoad } from "./shared";

interface FinanceData {
  payments: PaymentRow[]; costs: CostRow[];
  projects: ProjectRow[]; clients: ClientRow[];
  settings: FinanceSettingsValue;
}

const PAYMENT_STATUS: Record<string, string> = {
  previsto: "Previsto", pago: "Pago", atrasado: "Atrasado",
  cancelado: "Cancelado", estornado: "Estornado",
};

export function FinanceModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad<FinanceData>(async () => {
    const [payments, costs, projects, clients, settings] = await Promise.all([
      db.listPayments(), db.listCosts(), db.listProjects(),
      db.listClients(), db.getFinanceSettings(),
    ]);
    return {
      data: {
        payments: payments.data, costs: costs.data, projects: projects.data,
        clients: clients.data, settings: settings.data,
      },
      configured: payments.configured, error: payments.error ?? costs.error,
    };
  }, {
    payments: [], costs: [], projects: [], clients: [],
    settings: { profitSharePercent: {}, commissionPercent: null, cashReserveAmount: null, cashReservePercent: null, monthlyGoal: null },
  });

  const [amount, setAmount] = useState(0);
  const [feePercent, setFeePercent] = useState(0);
  const [method, setMethod] = useState("Pix");
  const [status, setStatus] = useState("previsto");
  const [dueDate, setDueDate] = useState("");
  const [installments, setInstallments] = useState(1);
  const [projectId, setProjectId] = useState("");
  const [costCategory, setCostCategory] = useState("");
  const [costAmount, setCostAmount] = useState(0);
  const [costDescription, setCostDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const summary = useMemo(
    () => summarizeFinance(state.data.payments, state.data.costs, new Date().toISOString()),
    [state.data.payments, state.data.costs],
  );
  const gross = grossUp(amount, feePercent);
  const split = profitSplit({
    netRevenue: summary.receivedNet, costs: summary.costs, commissions: 0,
    settings: state.data.settings,
  });
  const projectName = (id: string | null) =>
    id ? state.data.projects.find((p) => p.id === id)?.name ?? "Projeto" : "—";

  async function createPayment() {
    if (!(amount > 0)) { setError("Informe o valor do pagamento."); return; }
    setBusy(true); setError(null); setMessage(null);
    const feeAmount = Math.round(amount * (feePercent / 100) * 100) / 100;
    const result = await db.createPayment({
      amount, feeAmount, method, status,
      dueDate: dueDate || undefined,
      installments: method === "Pix" ? undefined : installments,
      projectId: projectId || null,
    });
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setMessage(`Pagamento de ${brl(amount)} gravado.` +
      (result.warning ? ` Aviso: ${result.warning}` : ""));
    state.reload();
  }

  async function changePaymentStatus(payment: PaymentRow, next: string) {
    setBusy(true);
    const result = await db.updatePaymentStatus(payment, next);
    setBusy(false);
    if (result.error) setError(result.error);
    else { setMessage("Pagamento atualizado."); state.reload(); }
  }

  async function createCost() {
    if (!costCategory.trim() || !(costAmount > 0)) {
      setError("Informe categoria e valor do custo."); return;
    }
    setBusy(true); setError(null); setMessage(null);
    const result = await db.createCost({
      category: costCategory.trim(), description: costDescription || undefined,
      amount: costAmount, projectId: projectId || null,
    });
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setMessage(`Custo de ${brl(costAmount)} gravado.` +
      (result.warning ? ` Aviso: ${result.warning}` : ""));
    setCostCategory(""); setCostAmount(0); setCostDescription("");
    state.reload();
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Quem vendeu, caixa, comissões e metas</p>
        <h1>Financeiro</h1>
        <p className="lead">
          Pagamentos e custos reais do Supabase. Percentuais, reserva de caixa em R$
          e meta seguem [DEFINIR] até serem preenchidos em{" "}
          <Link href="/configuracoes">Configurações</Link>.
        </p>
        <span className="phase-badge">Dados reais do Supabase</span>
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="grid" aria-label="Indicadores financeiros">
            <article className="card"><p className="metric-label">Recebido (líquido)</p>
              <p className="metric-value">{brl(summary.receivedNet)}</p>
              <small>{summary.paidCount} pagamento(s) · taxas {brl(summary.fees)}</small></article>
            <article className="card"><p className="metric-label">A receber</p>
              <p className="metric-value">{brl(summary.pending)}</p>
              {summary.overdue > 0 && <span className="badge badge-warn">
                {brl(summary.overdue)} vencido</span>}</article>
            <article className="card"><p className="metric-label">Custos</p>
              <p className="metric-value">{brl(summary.costs)}</p></article>
            <article className="card"><p className="metric-label">Saldo (recebido − custos)</p>
              <p className="metric-value">{brl(summary.balance)}</p>
              <small>
                Meta mensal: {state.data.settings.monthlyGoal != null
                  ? brl(state.data.settings.monthlyGoal) : "[DEFINIR]"}
              </small></article>
          </section>

          <section className="card">
            <h2>Divisão de lucro</h2>
            {split.ok ? (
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
                {split.error} Preencha em <Link href="/configuracoes">Configurações</Link> —
                nenhum percentual nem valor é inventado.
              </p>
            )}
          </section>

          <div className="grid">
            <section className="card">
              <h2>Novo pagamento / receita</h2>
              <div className="form-grid">
                <label className="field">Valor cobrado (R$)
                  <input type="number" min={0} step="0.01" value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))} /></label>
                <label className="field">Taxa da operadora (%)
                  <input type="number" min={0} max={99} step="0.01" value={feePercent}
                    onChange={(e) => setFeePercent(Number(e.target.value))} /></label>
                <label className="field">Forma
                  <select value={method} onChange={(e) => setMethod(e.target.value)}>
                    <option>Pix</option><option>Cartão via link</option>
                    <option>Cartão presencial</option><option>Boleto</option>
                  </select></label>
                {method !== "Pix" && (
                  <label className="field">Parcelas (1–12)
                    <input type="number" min={1} max={12} value={installments}
                      onChange={(e) => setInstallments(Number(e.target.value))} /></label>
                )}
                <label className="field">Status
                  <select value={status} onChange={(e) => setStatus(e.target.value)}>
                    {Object.entries(PAYMENT_STATUS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select></label>
                <label className="field">Vencimento
                  <input type="date" value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)} /></label>
                <label className="field">Projeto
                  <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                    <option value="">Sem projeto</option>
                    {state.data.projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select></label>
              </div>
              <p className="note">
                {gross.ok
                  ? <>Para receber {brl(amount)} líquidos com essa taxa, cobrar {brl(gross.value)}; líquido de {brl(amount)} cobrados: {brl(netAfterFee(amount, feePercent))}. Juros/taxas repassados ao cliente.</>
                  : gross.error}
              </p>
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => void createPayment()}>
                {busy ? "Gravando…" : "Gravar pagamento"}
              </button>
            </section>

            <section className="card">
              <h2>Novo custo</h2>
              <div className="form-grid">
                <label className="field">Categoria
                  <input value={costCategory} onChange={(e) => setCostCategory(e.target.value)}
                    placeholder="Ex.: domínio, placa NFC, anúncio" /></label>
                <label className="field">Valor (R$)
                  <input type="number" min={0} step="0.01" value={costAmount}
                    onChange={(e) => setCostAmount(Number(e.target.value))} /></label>
                <label className="field">Descrição
                  <input value={costDescription}
                    onChange={(e) => setCostDescription(e.target.value)} /></label>
              </div>
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => void createCost()}>
                {busy ? "Gravando…" : "Gravar custo"}
              </button>
            </section>
          </div>

          <section className="card">
            <h2>Pagamentos ({state.data.payments.length})</h2>
            {state.data.payments.length === 0
              ? <p className="note">Nenhum pagamento real ainda.</p>
              : (
                <ul className="rows">
                  {state.data.payments.map((payment) => (
                    <li key={payment.id} className="row">
                      <span>
                        <strong>{brl(Number(payment.amount))}</strong>
                        <small>
                          {" · "}{PAYMENT_STATUS[payment.status] ?? payment.status}
                          {" · "}{payment.method ?? "forma não informada"}
                          {payment.installments ? ` em ${payment.installments}x` : ""}
                          {" · projeto: "}{projectName(payment.project_id)}
                          {payment.due_date ? ` · vence ${payment.due_date}` : ""}
                        </small>
                      </span>
                      {payment.status !== "pago" && (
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
              ? <p className="note">Nenhum custo real ainda.</p>
              : (
                <ul className="rows">
                  {state.data.costs.map((cost) => (
                    <li key={cost.id} className="row">
                      <span>
                        <strong>{cost.category}</strong> · {brl(Number(cost.amount))}
                        <small>
                          {" · "}{cost.incurred_at}
                          {cost.description ? ` · ${cost.description}` : ""}
                          {" · projeto: "}{projectName(cost.project_id)}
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
