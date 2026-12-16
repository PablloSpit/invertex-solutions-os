"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  summarizeAttribution, summarizeDashboard, summarizeFollowUps, summarizeFunnel,
  type LeadAttribution, type PersonCount,
} from "@/lib/domain/dashboard";
import {
  BRAZIL_MAP_VIEWBOX, BRAZIL_OUTLINE_PATH, summarizeLeadMap,
} from "@/lib/domain/brazil-map";
import { useLeads } from "@/lib/data/useLeads";
import { createModulesData } from "@/lib/data/modules";
import { createClient } from "@/lib/supabase/client";
import { SOURCE_LABELS } from "./shared";

const POINT_RED = "#D92D20"; // mesmo vermelho dos pontos do Dashboard antigo
const BAR_BLUE = "#0057FF";
const BAR_TRACK = "#EEF4FF";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit",
  hour: "2-digit", minute: "2-digit",
});
const pct = (value: number) => `${String(value).replace(".", ",")}%`;

interface AttributionState {
  loading: boolean;
  rows: LeadAttribution[] | null;
  people: { id: string; fullName: string }[];
  error: string | null;
}

function PersonRows({ title, people, unattributed }: {
  title: string; people: PersonCount[]; unattributed: number;
}) {
  const unnamed = people.filter((p) => !p.name);
  const named = people.filter((p) => p.name);
  return (
    <div style={{ flex: "1 1 200px", minWidth: 0 }}>
      <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>{title}</h3>
      {named.length === 0 && unnamed.length === 0 ? (
        <p className="note">Nenhum registro ainda.</p>
      ) : (
        <ul className="rows">
          {named.map((person) => (
            <li key={person.personId} className="row">
              <span>{person.name}</span><strong>{person.total}</strong>
            </li>
          ))}
          {unnamed.length > 0 && (
            <li className="row">
              <span>Sem nome em people<small> · {unnamed.length} pessoa(s)</small></span>
              <strong>{unnamed.reduce((sum, p) => sum + p.total, 0)}</strong>
            </li>
          )}
        </ul>
      )}
      {unattributed > 0 && (
        <p className="note">{unattributed} lead(s) sem atribuição registrada.</p>
      )}
    </div>
  );
}

export function DashboardModule() {
  const { leads, loading, configured, error, reload } = useLeads();
  const nowIso = useMemo(() => new Date().toISOString(), []);
  const summary = useMemo(() => summarizeDashboard(leads, nowIso), [leads, nowIso]);
  const funnel = useMemo(() => summarizeFunnel(leads), [leads]);
  const followUps = useMemo(() => summarizeFollowUps(leads, nowIso), [leads, nowIso]);
  const map = useMemo(() => summarizeLeadMap(leads), [leads]);

  const [attributionNonce, setAttributionNonce] = useState(0);
  const [attribution, setAttribution] = useState<AttributionState>({
    loading: true, rows: null, people: [], error: null,
  });

  // Quem prospectou/chamou/vendeu: colunas de atribuição do lead + nomes em
  // public.people. Se a leitura falhar, a tela diz isso e mostra só a
  // contagem honesta dos leads — nunca inventa nome.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const client = createClient();
      if (!client) {
        if (!cancelled) {
          setAttribution({ loading: false, rows: null, people: [], error: null });
        }
        return;
      }
      const rows: LeadAttribution[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error: queryError } = await client
          .from("leads")
          .select("prospected_by,contacted_by,sold_by")
          .range(from, from + 999);
        if (cancelled) return;
        if (queryError) {
          setAttribution({
            loading: false, rows: null, people: [], error: queryError.message,
          });
          return;
        }
        const page = (data ?? []) as {
          prospected_by: string | null;
          contacted_by: string | null;
          sold_by: string | null;
        }[];
        rows.push(...page.map((row) => ({
          prospectedBy: row.prospected_by,
          contactedBy: row.contacted_by,
          soldBy: row.sold_by,
        })));
        if (page.length < 1000) break;
      }
      const people = await createModulesData(client).listPeople();
      if (cancelled) return;
      setAttribution({
        loading: false, rows,
        people: people.data.map((p) => ({ id: p.id, fullName: p.fullName })),
        error: people.error ?? null,
      });
    })();
    return () => { cancelled = true; };
  }, [attributionNonce]);

  const attributionSummary = useMemo(
    () => (attribution.rows
      ? summarizeAttribution(attribution.rows, attribution.people)
      : null),
    [attribution.rows, attribution.people],
  );

  const followUpTotal = followUps.overdue.length + followUps.today.length;
  const cards = [
    { label: "Leads no total", value: summary.totalLeads, href: "/leads",
      detail: `${summary.cold} frio(s) · ${summary.interested} interessado(s)/quente(s)` },
    { label: "Não chamados", value: summary.notCalled, href: "/leads",
      detail: "aprovados aguardando primeiro contato" },
    { label: "Chamados (enviados)", value: summary.sent, href: "/leads",
      detail: "mensagem manual registrada" },
    { label: "Aguardando aprovação", value: summary.awaitingApproval, href: "/buscar",
      detail: "lote só entra com aprovação manual" },
    { label: "Follow-ups vencidos / hoje", value: followUpTotal, href: "/leads",
      detail: `${followUps.overdue.length} vencido(s) · ${followUps.today.length} para hoje` },
    { label: "Contratos fechados", value: summary.closed, href: "/contratos",
      detail: `${summary.reactivations} reativação(ões) de 60 dias` },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Visão geral do sistema</p>
        <h1>Dashboard</h1>
        <p className="lead">Prospecção, funil, follow-ups e onde estão os leads — só dados reais.</p>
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
          <button type="button" className="btn btn-secondary"
            onClick={() => { reload(); setAttributionNonce((n) => n + 1); }}>
            Tentar de novo
          </button>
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
          <section className="grid" aria-label="Indicadores principais">
            {cards.map((card) => (
              <Link key={card.label} href={card.href} className="card card-link">
                <p className="metric-label">{card.label}</p>
                <p className="metric-value">{card.value}</p>
                <small>{card.detail}</small>
              </Link>
            ))}
          </section>

          <div className="grid">
            <section className="card" aria-label="Funil de prospecção">
              <h2>Funil</h2>
              <ul className="rows">
                {funnel.map((stage) => (
                  <li key={stage.key} className="row row-stack" style={{ gap: 6 }}>
                    <span style={{ display: "flex", justifyContent: "space-between", width: "100%", gap: 12 }}>
                      <span>{stage.label}</span>
                      <strong>{stage.total} <small>({pct(stage.percentOfTotal)})</small></strong>
                    </span>
                    <span aria-hidden="true" style={{
                      display: "block", width: "100%", height: 8, borderRadius: 99,
                      background: BAR_TRACK, overflow: "hidden",
                    }}>
                      <span style={{
                        display: "block", height: "100%", borderRadius: 99,
                        width: `${Math.min(100, stage.percentOfTotal)}%`,
                        background: stage.key === "refused" ? POINT_RED : BAR_BLUE,
                      }} />
                    </span>
                  </li>
                ))}
              </ul>
              <p className="note">Percentual sobre o total de leads no sistema.</p>
            </section>

            <section className="card" aria-label="Leads por origem">
              <h2>Origens</h2>
              <ul className="rows">
                {summary.bySource.map(({ source, total }) => (
                  <li key={source} className="row">
                    <span>{SOURCE_LABELS[source] ?? source}</span>
                    <strong>
                      {total}{" "}
                      <small>
                        ({pct(Math.round((total / summary.totalLeads) * 1000) / 10)})
                      </small>
                    </strong>
                  </li>
                ))}
              </ul>
              <p className="note">
                Canal segue a origem do lead; envio sempre manual, em horário comercial.
              </p>
            </section>
          </div>

          <section className="card" aria-label="Quem prospectou, chamou e vendeu">
            <h2>Quem prospectou · chamou · vendeu</h2>
            {attribution.loading ? (
              <p className="note" role="status">Lendo atribuições e nomes em people…</p>
            ) : attributionSummary ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
                <PersonRows title="Prospectou" people={attributionSummary.prospected}
                  unattributed={attributionSummary.unattributed.prospected} />
                <PersonRows title="Chamou" people={attributionSummary.contacted}
                  unattributed={attributionSummary.unattributed.contacted} />
                <PersonRows title="Vendeu / fechou" people={attributionSummary.sold}
                  unattributed={attributionSummary.unattributed.sold} />
              </div>
            ) : (
              <p className="note">
                Não foi possível ler as atribuições agora
                {attribution.error ? ` (${attribution.error})` : ""}. Contagem honesta
                sem nome: {summary.sent} lead(s) chamado(s) e {summary.closed} fechado(s)
                de {summary.totalLeads} no total.
              </p>
            )}
          </section>

          <section className="card" aria-label="Follow-ups vencidos e de hoje">
            <h2>Follow-ups — vencidos e de hoje</h2>
            {followUpTotal === 0 ? (
              <p className="note">Nenhum follow-up vencido nem marcado para hoje.</p>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
                {([
                  ["Vencidos", followUps.overdue],
                  ["Hoje", followUps.today],
                ] as const).map(([title, items]) => (
                  <div key={title} style={{ flex: "1 1 260px", minWidth: 0 }}>
                    <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>
                      {title} ({items.length})
                    </h3>
                    {items.length === 0 ? (
                      <p className="note">Nenhum.</p>
                    ) : (
                      <ul className="rows">
                        {items.slice(0, 10).map((item) => (
                          <li key={item.id} className="row">
                            <span>
                              {item.companyName}
                              {(item.city || item.state) && (
                                <small> · {[item.city, item.state].filter(Boolean).join(" / ")}</small>
                              )}
                            </span>
                            <span className={title === "Vencidos" ? "badge badge-warn" : "badge"}>
                              {dateTime.format(new Date(item.nextContactAt))}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {items.length > 10 && (
                      <p className="note">
                        +{items.length - 10} em <Link href="/leads">Leads e CRM</Link>.
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card" aria-label="Mapa de leads por cidade">
            <h2>Mapa — leads por cidade/UF</h2>
            <p className="note">
              {map.locatedTotal} lead(s) em {map.points.length} cidade(s) conhecida(s) ·{" "}
              {map.unlocated.length} sem localização no mapa. Ponto maior = mais leads
              na cidade; contorno simplificado, só para situar.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
              <svg viewBox={BRAZIL_MAP_VIEWBOX} role="img"
                aria-label={`Mapa do Brasil com ${map.points.length} cidade(s) com leads`}
                style={{ width: "min(420px, 100%)", height: "auto", flex: "0 1 420px" }}>
                <path d={BRAZIL_OUTLINE_PATH} fill="#EEF4FF" stroke="#0A1628"
                  strokeWidth={1.4} strokeLinejoin="round" />
                {map.points.map((point) => {
                  const radius = 4 + Math.min(9, Math.sqrt(point.total) * 1.8);
                  return (
                    <g key={`${point.city}|${point.uf}`}>
                      <title>{`${point.city} / ${point.uf}: ${point.total} lead(s)`}</title>
                      <circle cx={point.x} cy={point.y} r={radius} fill={POINT_RED}
                        fillOpacity={0.88} stroke="#fff" strokeWidth={1.2} />
                      {radius >= 8 && (
                        <text x={point.x} y={point.y + 3} textAnchor="middle"
                          fontSize={9} fontWeight={700} fill="#fff">
                          {point.total}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                {map.points.length === 0 ? (
                  <p className="note">
                    Nenhum lead em cidade da tabela local do mapa ainda — nada é
                    posicionado por chute.
                  </p>
                ) : (
                  <ul className="rows">
                    {map.points.map((point) => (
                      <li key={`${point.city}|${point.uf}`} className="row">
                        <span>
                          <span aria-hidden="true" style={{
                            display: "inline-block", width: 10, height: 10,
                            borderRadius: "50%", background: POINT_RED, marginRight: 8,
                          }} />
                          {point.city} / {point.uf}
                        </span>
                        <strong>{point.total}</strong>
                      </li>
                    ))}
                  </ul>
                )}
                {map.unlocated.length > 0 && (
                  <details>
                    <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
                      Sem localização no mapa ({map.unlocated.length})
                    </summary>
                    <p className="note">
                      Cidade fora da tabela local ou não informada — sem ponto inventado.
                    </p>
                    <ul className="rows">
                      {map.unlocated.slice(0, 50).map((lead) => (
                        <li key={lead.id} className="row">
                          <span>{lead.companyName}</span>
                          <small>{lead.placeLabel}</small>
                        </li>
                      ))}
                    </ul>
                    {map.unlocated.length > 50 && (
                      <p className="note">+{map.unlocated.length - 50} lead(s) na mesma situação.</p>
                    )}
                  </details>
                )}
              </div>
            </div>
          </section>

          <details className="card">
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>
              Detalhes e próximas ações
            </summary>
            <ul className="scope-list" style={{ marginTop: 12 }}>
              <li>
                {summary.cold} frio(s) · {summary.interested} interessado(s)/quente(s) ·{" "}
                {summary.reactivations} reativação(ões) de 60 dias disponíveis.
              </li>
              <li><Link href="/buscar">Buscar</Link>: programar fontes e acompanhar a fila da Muse; lote sempre aguarda aprovação manual.</li>
              <li><Link href="/leads">Leads e CRM</Link>: puxar não chamados, registrar envio manual e follow-up.</li>
              <li><Link href="/financeiro">Financeiro</Link>: divisão de lucro com reserva de caixa em R$ definida em Configurações.</li>
              <li><Link href="/studio">Studio</Link>: gerar somente texto Markdown versionado.</li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
