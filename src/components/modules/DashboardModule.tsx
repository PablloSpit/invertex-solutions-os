"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { summarizeDashboard } from "@/lib/domain/dashboard";
import type { Lead } from "@/lib/domain/types";
import { LocalModeBanner } from "./shared";

const DEMO_LEADS: Lead[] = [
  { id: "demo-1", companyName: "Barbearia Exemplo (fictícia)", source: "instagram", city: "Cidade Exemplo", phone: "5500000000001", lastActivityAt: new Date().toISOString(), status: "aguardando_aprovacao", attempts: 0 },
  { id: "demo-2", companyName: "Pet Shop Exemplo (fictício)", source: "google_maps", city: "Cidade Exemplo", phone: "5500000000002", lastActivityAt: new Date().toISOString(), status: "frio", attempts: 0 },
  { id: "demo-3", companyName: "Salão Exemplo (fictício)", source: "google", city: "Cidade Exemplo", phone: "5500000000003", lastActivityAt: new Date().toISOString(), status: "enviado", attempts: 1, lastContactAt: new Date(Date.now() - 3 * 86400000).toISOString(), nextContactAt: new Date(Date.now() - 86400000).toISOString() },
];

export function DashboardModule() {
  const [showDemo, setShowDemo] = useState(false);
  const summary = useMemo(
    () => summarizeDashboard(showDemo ? DEMO_LEADS : [], new Date().toISOString()),
    [showDemo],
  );
  const cards = [
    ["Leads no total", summary.totalLeads, "/leads"],
    ["Aguardando aprovação", summary.awaitingApproval, "/buscar"],
    ["Não chamados", summary.notCalled, "/leads"],
    ["Follow-ups vencidos", summary.followUpsDue, "/leads"],
    ["Reativações (60 dias)", summary.reactivations, "/leads"],
    ["Contratos fechados", summary.closed, "/contratos"],
  ] as const;

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Visão geral do sistema</p>
        <h1>Dashboard</h1>
        <p className="lead">Busca, leads, contratos, projetos, financeiro e estoque em um só lugar.</p>
        <span className="phase-badge">Fases 2–5 locais — sem dados reais conectados</span>
      </header>
      <LocalModeBanner />
      {!summary.hasData && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Nenhum indicador ainda — nenhum número inventado</h2>
          <p>Os indicadores reais só aparecem após Supabase conectado, migração conferida e aprovação. Para validar o layout, você pode exibir a demonstração fictícia.</p>
          <button type="button" className="btn btn-secondary" onClick={() => setShowDemo(true)}>
            Mostrar demonstração fictícia
          </button>
        </section>
      )}
      {showDemo && (
        <p className="note" role="status">
          Demonstração com empresas fictícias.{" "}
          <button type="button" className="btn btn-ghost" onClick={() => setShowDemo(false)}>Ocultar</button>
        </p>
      )}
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
