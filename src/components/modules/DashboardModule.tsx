"use client";
import Link from "next/link";
import { useMemo } from "react";
import { summarizeDashboard } from "@/lib/domain/dashboard";
import { useLeads } from "@/lib/data/useLeads";
import { SOURCE_LABELS } from "./shared";

export function DashboardModule() {
  const { leads, loading, configured, error, reload } = useLeads();
  const summary = useMemo(
    () => summarizeDashboard(leads, new Date().toISOString()),
    [leads],
  );
  const cards = [
    ["Leads no total", summary.totalLeads, "/leads"],
    ["Não chamados (frios)", summary.notCalled, "/leads"],
    ["Enviados", summary.sent, "/leads"],
    ["Aguardando aprovação", summary.awaitingApproval, "/buscar"],
    ["Follow-ups vencidos", summary.followUpsDue, "/leads"],
    ["Contratos fechados", summary.closed, "/contratos"],
  ] as const;

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Visão geral do sistema</p>
        <h1>Dashboard</h1>
        <p className="lead">Busca, leads, contratos, projetos, financeiro e estoque em um só lugar.</p>
        <span className="phase-badge">Dados reais do Supabase</span>
      </header>

      {loading && <p className="note" role="status">Carregando indicadores reais…</p>}

      {!loading && !configured && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Supabase não conectado neste ambiente</h2>
          <p>Nenhum indicador é exibido sem a conexão real. Configure as variáveis NEXT_PUBLIC_SUPABASE_* e recarregue.</p>
        </section>
      )}

      {!loading && configured && error && (
        <section className="empty-state" role="alert">
          <div className="empty-line" aria-hidden="true" />
          <h2>Não foi possível ler os leads</h2>
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={reload}>Tentar de novo</button>
        </section>
      )}

      {!loading && configured && !error && !summary.hasData && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Nenhum lead no banco ainda</h2>
          <p>Os indicadores aparecem aqui assim que houver leads reais importados ou aprovados. Nenhum número é inventado.</p>
          <Link href="/buscar" className="btn btn-secondary">Ir para Buscar</Link>
        </section>
      )}

      {!loading && configured && !error && summary.hasData && (
        <>
          <section className="grid" aria-label="Indicadores">
            {cards.map(([label, value, href]) => (
              <Link key={label} href={href} className="card card-link">
                <p className="metric-label">{label}</p>
                <p className="metric-value">{value}</p>
                <span className="card-cta">Abrir →</span>
              </Link>
            ))}
          </section>
          <section className="card">
            <h2>Leads por origem</h2>
            <ul className="rows">
              {summary.bySource.map(({ source, total }) => (
                <li key={source} className="row">
                  <span>{SOURCE_LABELS[source] ?? source}</span>
                  <strong>{total}</strong>
                </li>
              ))}
            </ul>
            <p className="note">
              {summary.cold} frio(s) aguardando primeiro contato · {summary.reactivations} reativação(ões) de 60 dias · {summary.interested} interessado(s)/quente(s).
            </p>
          </section>
        </>
      )}

      <section className="card">
        <h2>Próximas ações do sistema</h2>
        <ul className="scope-list">
          <li><Link href="/buscar">Buscar</Link>: programar fontes e acompanhar a fila da Muse.</li>
          <li><Link href="/leads">Leads e CRM</Link>: assumir lead com trava, registrar envio manual e follow-up.</li>
          <li><Link href="/studio">Studio</Link>: gerar somente texto Markdown versionado.</li>
          <li><Link href="/financeiro">Financeiro</Link>: cálculos prontos; percentuais seguem [DEFINIR] até os sócios definirem.</li>
        </ul>
      </section>
    </div>
  );
}
