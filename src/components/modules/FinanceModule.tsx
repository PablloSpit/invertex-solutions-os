"use client";
import { useState } from "react";
import { commission, grossUp, netAfterFee, profitSplit, projectMargin } from "@/lib/domain/finance";
import { brl, LocalModeBanner } from "./shared";

function percentOrNull(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

export function FinanceModule() {
  const [net, setNet] = useState(1000);
  const [fee, setFee] = useState(0);
  const [revenue, setRevenue] = useState(0);
  const [costs, setCosts] = useState(0);
  const [commissionPercent, setCommissionPercent] = useState("");
  const [reservePercent, setReservePercent] = useState("");
  const [pabloShare, setPabloShare] = useState("");
  const [matheusShare, setMatheusShare] = useState("");

  const gross = grossUp(net, fee);
  const comm = commission(revenue, percentOrNull(commissionPercent));
  const margin = projectMargin(revenue, costs);
  const split = profitSplit({
    netRevenue: revenue, costs, commissions: comm.ok ? comm.value : 0,
    settings: {
      profitSharePercent: { Pablo: percentOrNull(pabloShare), Matheus: percentOrNull(matheusShare) },
      commissionPercent: percentOrNull(commissionPercent),
      cashReservePercent: percentOrNull(reservePercent),
    },
  });

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Quem vendeu, caixa, comissões e metas</p>
        <h1>Financeiro</h1>
        <p className="lead">Cálculos testados; percentuais e metas seguem [DEFINIR] até os sócios definirem — nenhum valor é inventado.</p>
      </header>
      <LocalModeBanner />
      <div className="grid">
        <section className="card">
          <h2>Preço com taxa (gross-up)</h2>
          <div className="form-grid">
            <label className="field">Valor que quer receber (R$)
              <input type="number" min={0} step="0.01" value={net} onChange={(e) => setNet(Number(e.target.value))} /></label>
            <label className="field">Taxa da operadora (%)
              <input type="number" min={0} max={99} step="0.01" value={fee} onChange={(e) => setFee(Number(e.target.value))} /></label>
          </div>
          {gross.ok
            ? <p>Cobrar <strong>{brl(gross.value)}</strong> · líquido após taxa: {brl(netAfterFee(gross.value, fee))}</p>
            : <p className="alert alert-error" role="alert">{gross.error}</p>}
          <p className="note">Juros/taxas sempre repassados ao cliente, conforme regra vigente.</p>
        </section>

        <section className="card">
          <h2>Projeto: margem e comissão</h2>
          <div className="form-grid">
            <label className="field">Receita (R$)
              <input type="number" min={0} step="0.01" value={revenue} onChange={(e) => setRevenue(Number(e.target.value))} /></label>
            <label className="field">Custos (R$)
              <input type="number" min={0} step="0.01" value={costs} onChange={(e) => setCosts(Number(e.target.value))} /></label>
            <label className="field">Comissão % ([DEFINIR] se vazio)
              <input inputMode="decimal" value={commissionPercent} onChange={(e) => setCommissionPercent(e.target.value)} placeholder="[DEFINIR]" /></label>
          </div>
          <p>Margem: <strong>{brl(margin.margin)}</strong>{margin.marginPercent !== null ? ` (${margin.marginPercent}%)` : ""}</p>
          <p>{comm.ok ? `Comissão: ${brl(comm.value)}` : comm.error}</p>
        </section>

        <section className="card">
          <h2>Divisão de lucro do mês</h2>
          <div className="form-grid">
            <label className="field">Reserva de caixa % ([DEFINIR] se vazio)
              <input inputMode="decimal" value={reservePercent} onChange={(e) => setReservePercent(e.target.value)} placeholder="[DEFINIR]" /></label>
            <label className="field">Pablo % ([DEFINIR] se vazio)
              <input inputMode="decimal" value={pabloShare} onChange={(e) => setPabloShare(e.target.value)} placeholder="[DEFINIR]" /></label>
            <label className="field">Matheus % ([DEFINIR] se vazio)
              <input inputMode="decimal" value={matheusShare} onChange={(e) => setMatheusShare(e.target.value)} placeholder="[DEFINIR]" /></label>
          </div>
          {split.ok ? (
            <ul className="scope-list">
              <li>Reserva: {brl(split.value.reserve)}</li>
              <li>Distribuível: {brl(split.value.distributable)}</li>
              {Object.entries(split.value.shares).map(([person, value]) => (
                <li key={person}>{person}: {brl(value)}</li>
              ))}
            </ul>
          ) : <p className="note">{split.error} Preencha os percentuais para simular; nada é gravado nesta tela.</p>}
        </section>

        <section className="card">
          <h2>Estado real</h2>
          <p>Sem Supabase conectado, receita, lucro, ROI, CAC, ROAS, metas e quem vendeu aparecem vazios — nunca estimados como reais.</p>
          <p className="note">Fechar/reabrir mês, recorrências e pós-venda entram com o banco real e histórico de auditoria.</p>
        </section>
      </div>
    </div>
  );
}
