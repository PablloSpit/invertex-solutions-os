"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  buildDonutSegments, buildTimeSeries, goalProgress, summarizeAttribution,
  summarizeDashboard, summarizeFinanceKpis, summarizeFollowUps, summarizeFunnel,
  type DayBucket, type LeadAttribution, type PersonCount,
} from "@/lib/domain/dashboard";
import {
  WORLD_MAP_VIEWBOX, WORLD_OUTLINE_PATHS, buildSaleEntries, summarizeWorldMap,
  type MapEntry,
} from "@/lib/domain/world-map";
import { useLeads } from "@/lib/data/useLeads";
import {
  createModulesData, type ClientRow, type ContractRow, type PaymentRow,
} from "@/lib/data/modules";
import { createClient } from "@/lib/supabase/client";
import { Accordion, SOURCE_LABELS, brl } from "./shared";
import {
  OTIMIZACAO_STATUS_LABELS, summarizeOtimizacao,
} from "@/lib/domain/otimizacao-google";
import {
  createOtimizacaoData, type OtimizacaoProjectRow,
} from "@/lib/data/otimizacaoGoogle";

const POINT_RED = "#D92D20"; // vermelho só aqui: prospecção no mapa
const POINT_BLUE = "#0057FF"; // vendas no mapa

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit",
  hour: "2-digit", minute: "2-digit",
});
const dateOnly = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric",
});
const pct = (value: number) => `${String(value).replace(".", ",")}%`;

function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false,
  }).format(now));
  if (hour < 6) return "Boa madrugada";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

const initials = (name: string) => name.trim().split(/\s+/)
  .slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";

/** Curva suave (Catmull-Rom → Bézier) no padrão da referência. */
function smoothPath(points: readonly (readonly [number, number])[]): string {
  if (points.length < 3) {
    return points.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  }
  let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]; const p1 = points[i];
    const p2 = points[i + 1]; const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6; const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6; const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Mini-gráfico de área; sem movimento no período, linha reta honesta. */
function Sparkline({ values, label }: { values: number[]; label: string }) {
  const width = 220; const height = 38; const pad = 3;
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const points = values.map((value, i) => [
    pad + i * step, height - pad - (value / max) * (height - pad * 2),
  ] as const);
  const line = smoothPath(points);
  const area = `${line} L${(width - pad).toFixed(1)},${height} L${pad},${height} Z`;
  const last = points[points.length - 1];
  return (
    <svg className="dash-spark" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={label} preserveAspectRatio="none">
      <path d={area} fill="rgba(0,87,255,.22)" />
      <path d={line} fill="none" stroke="#5B93FF" strokeWidth={2}
        strokeLinejoin="round" strokeLinecap="round" />
      {last && <circle cx={last[0]} cy={last[1]} r={3} fill="#fff" />}
    </svg>
  );
}

/** Barras de leads novos + linha de contatos + pontos de venda, 14 dias. */
function ActivityChart({ series }: { series: DayBucket[] }) {
  const width = 720; const height = 250;
  const padL = 34; const padR = 14; const padT = 16; const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const max = Math.max(1, ...series.map((d) => Math.max(d.leads, d.contacts)));
  const slot = innerW / Math.max(series.length, 1);
  const barW = Math.min(26, slot * 0.52);
  const x = (i: number) => padL + slot * i + slot / 2;
  const y = (value: number) => padT + innerH - (value / max) * innerH;
  const contactPoints = series.map((d, i) => [x(i), y(d.contacts)] as const);
  const contactLine = smoothPath(contactPoints);
  const contactArea = series.length > 1
    ? `${contactLine} L${x(series.length - 1).toFixed(1)},${(padT + innerH).toFixed(1)} L${x(0).toFixed(1)},${(padT + innerH).toFixed(1)} Z`
    : "";
  const ticks = [0, Math.ceil(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  return (
    <svg className="dash-chart" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label="Gráfico dos últimos 14 dias: leads novos, contatos e vendas">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={padL} x2={width - padR} y1={y(tick)} y2={y(tick)}
            stroke="rgba(10,22,40,.09)" strokeDasharray="3 5" />
          <text x={padL - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="#5B6B82">
            {tick}
          </text>
        </g>
      ))}
      {series.map((day, i) => (
        <g key={day.day}>
          <title>{`${day.label}: ${day.leads} lead(s) novo(s), ${day.contacts} contato(s), ${day.sales} venda(s)`}</title>
          {day.leads > 0 && (
            <rect x={x(i) - barW / 2} y={y(day.leads)} width={barW}
              height={Math.max(3, padT + innerH - y(day.leads))} rx={4} fill="#0057FF" />
          )}
          {day.sales > 0 && (
            <circle cx={x(i)} cy={padT + 6} r={5} fill="#fff" stroke="#0057FF" strokeWidth={2.5} />
          )}
          {(i % 2 === 0 || i === series.length - 1) && (
            <text x={x(i)} y={height - 12} textAnchor="middle" fontSize={11} fill="#5B6B82">
              {day.label}
            </text>
          )}
        </g>
      ))}
      {contactArea && <path d={contactArea} fill="rgba(0,87,255,.10)" />}
      <path d={contactLine} fill="none" stroke="#0057FF" strokeWidth={2.4}
        strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
      {series.map((day, i) => day.contacts > 0 && (
        <circle key={`c-${day.day}`} cx={x(i)} cy={y(day.contacts)} r={3.2} fill="#fff" />
      ))}
    </svg>
  );
}

function Donut({ segments, total }: {
  segments: ReturnType<typeof buildDonutSegments>; total: number;
}) {
  const radius = 62; const circumference = 2 * Math.PI * radius;
  return (
    <svg className="dash-donut" viewBox="0 0 168 168" role="img"
      aria-label={`Donut de leads por origem, total ${total}`}>
      <circle cx={84} cy={84} r={radius} fill="none"
        stroke="rgba(10,22,40,.09)" strokeWidth={22} />
      {segments.map((segment) => (
        <circle key={segment.key} cx={84} cy={84} r={radius} fill="none"
          stroke={segment.color} strokeWidth={22}
          strokeDasharray={`${Math.max(0, (segment.total / Math.max(total, 1)) * circumference - 2)} ${circumference}`}
          strokeDashoffset={-segment.offset * circumference}
          transform="rotate(-90 84 84)" />
      ))}
      <text x={84} y={80} textAnchor="middle" fontSize={30} fontWeight={800} fill="#0A1628">
        {total}
      </text>
      <text x={84} y={102} textAnchor="middle" fontSize={12} fill="#5B6B82">leads</text>
    </svg>
  );
}

interface AttributionState {
  loading: boolean;
  rows: LeadAttribution[] | null;
  people: { id: string; fullName: string }[];
  countryByLeadId: Record<string, string | null>;
  error: string | null;
}

interface SalesState {
  loading: boolean;
  contracts: ContractRow[];
  clients: ClientRow[];
  payments: PaymentRow[];
  monthlyGoal: number | null;
  countryByClientId: Record<string, string | null>;
  error: string | null;
}

type MapLayer = "prospeccao" | "vendas";

function PersonRows({ title, people, unattributed }: {
  title: string; people: PersonCount[]; unattributed: number;
}) {
  const unnamed = people.filter((p) => !p.name);
  const named = people.filter((p) => p.name);
  const max = Math.max(1, ...people.map((p) => p.total));
  return (
    <div style={{ flex: "1 1 220px", minWidth: 0 }}>
      <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>{title}</h3>
      {named.length === 0 && unnamed.length === 0 ? (
        <p className="dash-note" style={{ margin: 0 }}>Nenhum registro ainda.</p>
      ) : (
        <ul className="dash-rows">
          {named.map((person) => (
            <li key={person.personId} className="dash-row">
              <span className="dash-person">
                <span className="dash-avatar" aria-hidden="true">{initials(person.name!)}</span>
                <span style={{ minWidth: 0 }}>
                  {person.name}
                  <span className="dash-bar-track" style={{ marginTop: 5 }} aria-hidden="true">
                    <span className="dash-bar"
                      style={{ width: `${(person.total / max) * 100}%` }} />
                  </span>
                </span>
              </span>
              <strong>{person.total}</strong>
            </li>
          ))}
          {unnamed.length > 0 && (
            <li className="dash-row">
              <span>Sem nome cadastrado<small> · {unnamed.length} pessoa(s)</small></span>
              <strong>{unnamed.reduce((sum, p) => sum + p.total, 0)}</strong>
            </li>
          )}
        </ul>
      )}
      {unattributed > 0 && (
        <p className="dash-note">{unattributed} lead(s) sem atribuição registrada.</p>
      )}
    </div>
  );
}

export function DashboardModule() {
  const { leads, loading, configured, error, reload } = useLeads();
  const now = useMemo(() => new Date(), []);
  const nowIso = useMemo(() => now.toISOString(), [now]);
  const summary = useMemo(() => summarizeDashboard(leads, nowIso), [leads, nowIso]);
  const funnel = useMemo(() => summarizeFunnel(leads), [leads]);
  const followUps = useMemo(() => summarizeFollowUps(leads, nowIso), [leads, nowIso]);

  const [attributionNonce, setAttributionNonce] = useState(0);
  const [userName, setUserName] = useState<string | null>(null);
  const [attribution, setAttribution] = useState<AttributionState>({
    loading: true, rows: null, people: [], countryByLeadId: {}, error: null,
  });
  const [sales, setSales] = useState<SalesState>({
    loading: true, contracts: [], clients: [], payments: [], monthlyGoal: null,
    countryByClientId: {}, error: null,
  });
  const [mapLayer, setMapLayer] = useState<MapLayer>("prospeccao");
  const [otimizacao, setOtimizacao] = useState<{
    loading: boolean; projects: OtimizacaoProjectRow[]; error: string | null;
  }>({ loading: true, projects: [], error: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const client = createClient();
      if (!client) {
        if (!cancelled) {
          setAttribution({ loading: false, rows: null, people: [], countryByLeadId: {}, error: null });
          setSales({
            loading: false, contracts: [], clients: [], payments: [],
            monthlyGoal: null, countryByClientId: {}, error: null,
          });
          setOtimizacao({ loading: false, projects: [], error: null });
        }
        return;
      }
      const { data: auth } = await client.auth.getUser();
      if (!cancelled && auth.user) {
        const metaName = typeof auth.user.user_metadata?.full_name === "string"
          ? auth.user.user_metadata.full_name : null;
        if (metaName) setUserName(metaName.split(/\s+/)[0]);
        else {
          const { data: profile } = await client.from("profiles")
            .select("full_name").eq("id", auth.user.id).maybeSingle();
          if (!cancelled && profile?.full_name) {
            setUserName(String(profile.full_name).split(/\s+/)[0]);
          }
        }
      }
      const rows: LeadAttribution[] = [];
      const countryByLeadId: Record<string, string | null> = {};
      let attributionError: string | null = null;
      for (let from = 0; ; from += 1000) {
        const { data, error: queryError } = await client
          .from("leads")
          .select("id,country,prospected_by,contacted_by,sold_by")
          .range(from, from + 999);
        if (cancelled) return;
        if (queryError) { attributionError = queryError.message; break; }
        const page = (data ?? []) as {
          id: string; country: string | null;
          prospected_by: string | null; contacted_by: string | null;
          sold_by: string | null;
        }[];
        for (const row of page) {
          countryByLeadId[row.id] = row.country;
          rows.push({
            prospectedBy: row.prospected_by,
            contactedBy: row.contacted_by,
            soldBy: row.sold_by,
          });
        }
        if (page.length < 1000) break;
      }
      const modules = createModulesData(client);
      const [people, contracts, clients, payments, settings, clientCountries] =
        await Promise.all([
          modules.listPeople(), modules.listContracts(), modules.listClients(),
          modules.listPayments(), modules.getFinanceSettings(),
          client.from("clients").select("id,country"),
        ]);
      if (cancelled) return;
      setAttribution({
        loading: false,
        rows: attributionError ? null : rows,
        people: people.data.map((p) => ({ id: p.id, fullName: p.fullName })),
        countryByLeadId,
        error: attributionError ?? people.error ?? null,
      });
      const countryByClientId: Record<string, string | null> = {};
      for (const row of (clientCountries.data ?? []) as {
        id: string; country: string | null;
      }[]) {
        countryByClientId[row.id] = row.country;
      }
      setSales({
        loading: false,
        contracts: contracts.data,
        clients: clients.data,
        payments: payments.data,
        monthlyGoal: settings.data.monthlyGoal,
        countryByClientId,
        error: contracts.error ?? clients.error ?? payments.error ?? null,
      });
      const otimizacaoResult = await createOtimizacaoData(client).listProjects();
      if (!cancelled) {
        setOtimizacao({
          loading: false,
          projects: otimizacaoResult.data,
          error: otimizacaoResult.error ?? null,
        });
      }
    })();
    return () => { cancelled = true; };
  }, [attributionNonce]);

  const prospectionEntries = useMemo<MapEntry[]>(
    () => leads.map((lead) => ({
      id: lead.id, name: lead.companyName, city: lead.city, state: lead.state,
      country: attribution.countryByLeadId[lead.id] ?? null,
    })),
    [leads, attribution.countryByLeadId],
  );
  const saleEntries = useMemo<MapEntry[]>(
    () => buildSaleEntries(
      leads.map((lead) => ({
        id: lead.id, companyName: lead.companyName, city: lead.city,
        state: lead.state,
        country: attribution.countryByLeadId[lead.id] ?? null,
        status: lead.status,
      })),
      sales.contracts.map((contract) => ({
        id: contract.id, leadId: contract.lead_id, clientId: contract.client_id,
        city: contract.city, status: contract.status,
      })),
      sales.clients.map((client) => ({
        id: client.id, companyName: client.company_name, city: client.city,
        state: client.state, country: sales.countryByClientId[client.id] ?? null,
      })),
    ),
    [leads, attribution.countryByLeadId, sales.contracts, sales.clients,
     sales.countryByClientId],
  );
  const prospectionMap = useMemo(
    () => summarizeWorldMap(prospectionEntries), [prospectionEntries]);
  const salesMap = useMemo(() => summarizeWorldMap(saleEntries), [saleEntries]);
  const map = mapLayer === "vendas" ? salesMap : prospectionMap;
  const mapColor = mapLayer === "vendas" ? POINT_BLUE : POINT_RED;
  const mapUnit = mapLayer === "vendas" ? "venda(s)" : "lead(s) prospectado(s)";
  const hasContent = summary.hasData || saleEntries.length > 0
    || sales.contracts.length > 0 || sales.payments.length > 0;

  const attributionSummary = useMemo(
    () => (attribution.rows
      ? summarizeAttribution(attribution.rows, attribution.people)
      : null),
    [attribution.rows, attribution.people],
  );
  const series = useMemo(
    () => buildTimeSeries(leads, sales.contracts, nowIso, 14),
    [leads, sales.contracts, nowIso],
  );
  const finance = useMemo(
    () => summarizeFinanceKpis(sales.payments, sales.contracts, nowIso),
    [sales.payments, sales.contracts, nowIso],
  );
  const goal = useMemo(
    () => goalProgress(sales.monthlyGoal, finance.receivedThisMonth),
    [sales.monthlyGoal, finance.receivedThisMonth],
  );
  const donut = useMemo(
    () => buildDonutSegments(summary.bySource), [summary.bySource]);

  const clientName = useMemo(() => {
    const byId = new Map(sales.clients.map((c) => [c.id, c.company_name]));
    return (id: string | null) => (id ? byId.get(id) ?? null : null);
  }, [sales.clients]);

  const recent = useMemo(() => {
    const items = [
      ...sales.contracts.map((contract) => ({
        id: `c-${contract.id}`, kind: "Contrato" as const,
        title: clientName(contract.client_id) ?? "Cliente do contrato",
        detail: contract.status === "cancelado" ? "cancelado" : contract.status,
        amount: contract.total_amount, at: contract.created_at, href: "/contratos",
      })),
      ...sales.payments.map((payment) => ({
        id: `p-${payment.id}`,
        kind: payment.status === "pago" ? "Recebido" as const : "A receber" as const,
        title: clientName(payment.client_id) ?? "Parcela de contrato",
        detail: [
          payment.method ?? payment.gateway,
          payment.due_date ? `vence ${dateOnly.format(new Date(`${payment.due_date.slice(0, 10)}T12:00:00`))}` : null,
        ].filter(Boolean).join(" · ") || payment.status,
        amount: payment.status === "pago"
          ? (payment.net_amount ?? payment.amount) : payment.amount,
        at: payment.paid_at ?? payment.created_at, href: "/financeiro",
      })),
    ];
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  }, [sales.contracts, sales.payments, clientName]);

  const followUpTotal = followUps.overdue.length + followUps.today.length;
  const kpis = [
    {
      label: "Leads no total", value: String(summary.totalLeads), href: "/leads",
      detail: `${summary.cold} frio(s) · ${summary.interested} interessado(s)`,
      spark: series.map((d) => d.leads), sparkLabel: "Leads novos nos últimos 14 dias",
    },
    {
      label: "Não chamados", value: String(summary.notCalled), href: "/leads",
      detail: summary.awaitingApproval > 0
        ? `${summary.awaitingApproval} aguardando aprovação do lote`
        : "aprovados aguardando primeiro contato",
      spark: series.map((d) => d.leads), sparkLabel: "Entrada de leads nos últimos 14 dias",
    },
    {
      label: "Chamados", value: String(summary.sent), href: "/leads",
      detail: followUpTotal > 0
        ? `${followUps.overdue.length} follow-up(s) vencido(s) · ${followUps.today.length} hoje`
        : "mensagem manual registrada",
      spark: series.map((d) => d.contacts), sparkLabel: "Contatos nos últimos 14 dias",
    },
    {
      label: "Vendas do mês", value: brl(finance.salesAmountThisMonth), href: "/contratos",
      detail: `${finance.salesThisMonth} contrato(s) no mês · ${summary.closed} lead(s) fechado(s)`,
      spark: series.map((d) => d.salesAmount), sparkLabel: "Valor de vendas nos últimos 14 dias",
    },
    {
      label: "A receber", value: brl(finance.receivable), href: "/financeiro",
      detail: `${finance.pendingCount} parcela(s) pendente(s)`
        + (finance.overdueCount > 0 ? ` · ${finance.overdueCount} vencida(s)` : "")
        + ` · recebido ${brl(finance.received)}`,
      spark: series.map((d) => d.sales), sparkLabel: "Vendas nos últimos 14 dias",
    },
  ];

  return (
    <div className="page dash">
      <header className="dash-hero">
        <div style={{ minWidth: 0 }}>
          <p className="dash-eyebrow">InVertex Solutions · {dateOnly.format(now)}</p>
          <h1>{greeting(now)}{userName ? `, ${userName}` : ""}</h1>
          <p className="dash-hero-sub">
            Prospecção, vendas e financeiro em tempo real — só dados reais,
            nada inventado.
          </p>
        </div>
        <div className="dash-hero-actions">
          <Link href="/buscar" className="dash-btn dash-btn-primary">Buscar leads</Link>
          <Link href="/leads" className="dash-btn">Puxar leads</Link>
        </div>
      </header>

      {loading && <p className="dash-note" role="status">Carregando indicadores reais…</p>}

      {!loading && !configured && (
        <section className="dash-empty">
          <h3>Sistema não conectado neste ambiente</h3>
          <p>Nenhum indicador é exibido sem a conexão real de dados. Recarregue a página ou fale com o administrador.</p>
        </section>
      )}

      {!loading && configured && error && (
        <section className="dash-empty" role="alert">
          <h3>Não foi possível ler os leads</h3>
          <p>{error}</p>
          <button type="button" className="dash-btn"
            onClick={() => { reload(); setAttributionNonce((n) => n + 1); }}>
            Tentar de novo
          </button>
        </section>
      )}

      {!loading && configured && !error && !hasContent && sales.loading && (
        <p className="dash-note" role="status">Carregando vendas…</p>
      )}

      {!loading && configured && !error && !hasContent && !sales.loading && (
        <section className="dash-empty">
          <h3>Nenhum lead registrado ainda</h3>
          <p>Os indicadores, gráficos e o mapa aparecem aqui assim que houver leads reais importados ou aprovados. Nenhum número é inventado.</p>
          <Link href="/buscar" className="dash-btn dash-btn-primary">Ir para Buscar</Link>
        </section>
      )}

      {!loading && configured && !error && hasContent && (
        <>
          <section className="dash-grid dash-kpis" aria-label="Indicadores principais">
            {kpis.map((kpi) => (
              <article key={kpi.label} className="dash-card dash-kpi">
                <p className="dash-kpi-label">{kpi.label}</p>
                <p className="dash-kpi-value">{kpi.value}</p>
                <p className="dash-kpi-detail">{kpi.detail}</p>
                <Sparkline values={kpi.spark} label={kpi.sparkLabel} />
              </article>
            ))}
          </section>

          <div className="dash-grid dash-cols-2">
            <section className="dash-card" aria-label="Prospecção e vendas nos últimos 14 dias">
              <div className="dash-card-head">
                <div>
                  <h2>Prospecção e vendas</h2>
                  <p className="dash-card-sub">Últimos 14 dias</p>
                </div>
                <div className="dash-legend">
                  <span><span className="dash-dot" style={{ background: "#0057FF" }} />Leads novos</span>
                  <span><span className="dash-dot" style={{ background: "#fff" }} />Contatos</span>
                  <span><span className="dash-dot" style={{ background: "#fff", border: "2px solid #0057FF" }} />Venda</span>
                </div>
              </div>
              {series.every((d) => d.leads === 0 && d.contacts === 0 && d.sales === 0) ? (
                <p className="dash-note">
                  Sem movimento registrado nos últimos 14 dias — o gráfico acende
                  com a próxima busca, contato ou venda.
                </p>
              ) : (
                <ActivityChart series={series} />
              )}
            </section>

            <section className="dash-card" aria-label="Leads por origem">
              <div className="dash-card-head">
                <div>
                  <h2>Origens dos leads</h2>
                  <p className="dash-card-sub">Canal segue a origem; envio sempre manual</p>
                </div>
                <Link href="/leads" className="btn btn-ghost btn-sm">Ver leads</Link>
              </div>
              {donut.length === 0 ? (
                <p className="dash-note">Nenhum lead com origem registrada ainda.</p>
              ) : (
                <div className="dash-donut-wrap">
                  <Donut segments={donut} total={summary.totalLeads} />
                  <ul className="dash-rows dash-donut-legend">
                    {donut.map((segment) => (
                      <li key={segment.key} className="dash-row">
                        <span>
                          <span className="dash-dot" aria-hidden="true"
                            style={{ background: segment.color, display: "inline-block", marginRight: 8 }} />
                          {SOURCE_LABELS[segment.key] ?? segment.key}
                        </span>
                        <strong>{segment.total} <small>({pct(segment.percent)})</small></strong>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          <div className="dash-grid dash-cols-2">
            <section className="dash-card" aria-label="Funil de prospecção">
              <div className="dash-card-head">
                <div>
                  <h2>Funil</h2>
                  <p className="dash-card-sub">Percentual sobre o total de leads</p>
                </div>
              </div>
              <ul className="dash-rows">
                {funnel.map((stage) => (
                  <li key={stage.key} className="dash-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                      <span>{stage.label}</span>
                      <strong>{stage.total} <small>({pct(stage.percentOfTotal)})</small></strong>
                    </span>
                    <span className="dash-bar-track" aria-hidden="true">
                      <span className={`dash-bar${stage.key === "refused" ? " dash-bar-dim" : ""}`}
                        style={{ width: `${Math.min(100, stage.percentOfTotal)}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="dash-card" aria-label="Meta mensal">
              <div className="dash-card-head">
                <div>
                  <h2>Meta do mês</h2>
                  <p className="dash-card-sub">Recebido no mês corrente</p>
                </div>
                <Link href="/configuracoes" className="btn btn-ghost btn-sm">Configurações</Link>
              </div>
              {goal ? (
                <>
                  <p className="dash-kpi-value">{brl(goal.achieved)}</p>
                  <p className="dash-kpi-detail">
                    de {brl(goal.goal)} · {pct(goal.percent)} da meta
                  </p>
                  <span className="dash-bar-track dash-goal-bar" aria-hidden="true"
                    style={{ marginTop: 14 }}>
                    <span className="dash-bar" style={{ width: `${goal.percent}%` }} />
                  </span>
                  <p className="dash-note">
                    {goal.percent >= 100
                      ? "Meta batida neste mês."
                      : `Faltam ${brl(Math.max(0, goal.goal - goal.achieved))} para bater a meta.`}
                  </p>
                </>
              ) : (
                <div className="dash-empty">
                  <h3>Meta ainda não definida</h3>
                  <p>Defina a meta mensal em Configurações e o progresso aparece aqui, com o recebido real do mês.</p>
                  <Link href="/configuracoes" className="dash-btn">Definir meta</Link>
                </div>
              )}
              <ul className="dash-rows" style={{ marginTop: 14 }}>
                <li className="dash-row">
                  <span>Recebido (total)</span>
                  <span className="dash-amount-pos">{brl(finance.received)}</span>
                </li>
                <li className="dash-row">
                  <span>A receber</span>
                  <strong>{brl(finance.receivable)}</strong>
                </li>
                <li className="dash-row">
                  <span>Follow-ups vencidos / hoje</span>
                  <strong>{followUps.overdue.length} / {followUps.today.length}</strong>
                </li>
              </ul>
            </section>
          </div>

          <section className="dash-card" aria-label="Mapa-múndi de prospecção e vendas por cidade">
            <div className="dash-card-head">
              <div>
                <h2>Mapa-múndi</h2>
                <p className="dash-card-sub">
                  {map.locatedTotal} {mapUnit} em {map.points.length} cidade(s)
                  {map.byCountry.length > 0 && ` de ${map.byCountry.length} país(es)`}
                  {" "}· {map.unlocated.length} sem localização exata
                </p>
              </div>
              <div className="dash-seg" role="group" aria-label="Camada do mapa">
                <button type="button" aria-pressed={mapLayer === "prospeccao"}
                  onClick={() => setMapLayer("prospeccao")}>
                  Prospecção ({prospectionMap.total})
                </button>
                <button type="button" aria-pressed={mapLayer === "vendas"}
                  onClick={() => setMapLayer("vendas")}>
                  Vendas ({salesMap.total})
                </button>
              </div>
            </div>
            {mapLayer === "vendas" && sales.loading && (
              <p className="dash-note" role="status">Carregando contratos e clientes…</p>
            )}
            {mapLayer === "vendas" && !sales.loading && sales.error && (
              <p className="dash-note">
                Não foi possível ler contratos/clientes agora ({sales.error}); a
                camada de vendas mostra só os leads fechados.
              </p>
            )}
            {mapLayer === "vendas" && !sales.loading && salesMap.total === 0 && (
              <p className="dash-note">
                Nenhuma venda registrada ainda — feche um lead ou gere um contrato
                e a cidade aparece aqui.
              </p>
            )}
            <svg viewBox={WORLD_MAP_VIEWBOX} role="img" className="dash-map-svg"
              aria-label={`Mapa-múndi de ${mapLayer === "vendas" ? "vendas" : "prospecção"} com ${map.points.length} cidade(s)`}>
              {WORLD_OUTLINE_PATHS.map((path, index) => (
                <path key={index} d={path} fill="rgba(0,87,255,.07)"
                  stroke="rgba(10,22,40,.28)" strokeWidth={0.8} strokeLinejoin="round" />
              ))}
              {map.points.map((point) => {
                const radius = 3 + Math.min(8, Math.sqrt(point.total) * 1.6);
                const placeLabel = [point.city, point.region, point.country]
                  .filter(Boolean).join(" / ");
                return (
                  <g key={point.key}>
                    <title>{`${placeLabel}: ${point.total} ${mapUnit}`}</title>
                    <circle cx={point.x} cy={point.y} r={radius + 3}
                      fill={mapColor} fillOpacity={0.22} />
                    <circle cx={point.x} cy={point.y} r={radius} fill={mapColor}
                      fillOpacity={0.92} stroke="#fff" strokeWidth={1} />
                    {radius >= 7 && (
                      <text x={point.x} y={point.y + 3} textAnchor="middle"
                        fontSize={8} fontWeight={700} fill="#fff">
                        {point.total}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start", marginTop: 8 }}>
              <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                {map.byCountry.length === 0 ? (
                  <p className="dash-note">
                    Nenhum registro em cidade da tabela local do mapa ainda — nada
                    é posicionado por chute.
                  </p>
                ) : (
                  map.byCountry.map((group) => (
                    <div key={group.country} style={{ marginBottom: 12 }}>
                      <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>
                        {group.country} <small>({group.total})</small>
                      </h3>
                      <ul className="dash-rows">
                        {group.cities.map((city) => (
                          <li key={`${group.country}|${city.city}|${city.region ?? ""}`}
                            className="dash-row">
                            <span>
                              <span aria-hidden="true" style={{
                                display: "inline-block", width: 10, height: 10,
                                borderRadius: "50%", background: mapColor, marginRight: 8,
                              }} />
                              {city.city}{city.region ? ` / ${city.region}` : ""}
                            </span>
                            <strong>{city.total}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>
              {map.unlocated.length > 0 && (
                <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                  <Accordion inline title={`Sem localização exata (${map.unlocated.length})`}>
                    <p className="dash-note">
                      Cidade fora da tabela local, ambígua ou não informada — sem
                      ponto inventado.
                    </p>
                    <ul className="dash-rows">
                      {map.unlocated.slice(0, 50).map((entry) => (
                        <li key={entry.id} className="dash-row">
                          <span>{entry.name}</span>
                          <small>{entry.placeLabel}</small>
                        </li>
                      ))}
                    </ul>
                    {map.unlocated.length > 50 && (
                      <p className="dash-note">+{map.unlocated.length - 50} registro(s) na mesma situação.</p>
                    )}
                  </Accordion>
                </div>
              )}
            </div>
          </section>

          <div className="dash-grid dash-cols-2">
            <section className="dash-card" aria-label="Quem prospectou, chamou e vendeu">
              <div className="dash-card-head">
                <h2>Quem prospectou · chamou · vendeu</h2>
              </div>
              {attribution.loading ? (
                <p className="dash-note" role="status">Lendo atribuições…</p>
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
                <p className="dash-note">
                  Não foi possível ler as atribuições agora
                  {attribution.error ? ` (${attribution.error})` : ""}. Contagem honesta
                  sem nome: {summary.sent} lead(s) chamado(s) e {summary.closed} fechado(s)
                  de {summary.totalLeads} no total.
                </p>
              )}
            </section>

            <section className="dash-card" aria-label="Follow-ups vencidos e de hoje">
              <div className="dash-card-head">
                <h2>Follow-ups</h2>
                <Link href="/leads" className="btn btn-ghost btn-sm">Abrir Leads</Link>
              </div>
              {followUpTotal === 0 ? (
                <p className="dash-note">Nenhum follow-up vencido nem marcado para hoje.</p>
              ) : (
                <ul className="dash-rows">
                  {[...followUps.overdue.map((i) => ({ ...i, overdue: true })),
                    ...followUps.today.map((i) => ({ ...i, overdue: false }))]
                    .slice(0, 8).map((item) => (
                      <li key={item.id} className="dash-row">
                        <span>
                          {item.companyName}
                          {(item.city || item.state) && (
                            <small> · {[item.city, item.state].filter(Boolean).join(" / ")}</small>
                          )}
                        </span>
                        <span className={`dash-badge${item.overdue ? "" : " dash-badge-dim"}`}>
                          {item.overdue ? "vencido · " : "hoje · "}
                          {dateTime.format(new Date(item.nextContactAt))}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
              {followUpTotal > 8 && (
                <p className="dash-note">+{followUpTotal - 8} em Leads e CRM.</p>
              )}
            </section>
          </div>

          <section className="dash-card" aria-label="Contratos e pagamentos recentes">
            <div className="dash-card-head">
              <div>
                <h2>Contratos e pagamentos recentes</h2>
                <p className="dash-card-sub">Nasce do contrato fechado, interligado ao Financeiro</p>
              </div>
              <Link href="/financeiro" className="btn btn-ghost btn-sm">Ver Financeiro</Link>
            </div>
            {sales.loading ? (
              <p className="dash-note" role="status">Carregando contratos e pagamentos…</p>
            ) : recent.length === 0 ? (
              <div className="dash-empty">
                <h3>Nenhum contrato ou pagamento ainda</h3>
                <p>Quando um cliente fechar, o contrato, as parcelas e o recebido aparecem aqui automaticamente.</p>
                <Link href="/contratos" className="dash-btn">Ir para Contratos</Link>
              </div>
            ) : (
              <ul className="dash-rows">
                {recent.map((item) => (
                  <li key={item.id} className="dash-row">
                    <span className="dash-person">
                      <span className="dash-avatar" aria-hidden="true">{initials(item.title)}</span>
                      <span style={{ minWidth: 0 }}>
                        <strong>{item.title}</strong>
                        <small style={{ display: "block" }}>
                          {item.kind} · {item.detail} · {dateOnly.format(new Date(item.at))}
                        </small>
                      </span>
                    </span>
                    {item.amount != null && (
                      <span className={item.kind === "Recebido" ? "dash-amount-pos" : ""}>
                        <strong>{brl(item.amount)}</strong>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="dash-card" aria-label="Otimização Google">
            <div className="dash-card-head">
              <div>
                <h2>Otimização Google</h2>
                <p className="dash-card-sub">
                  Perfil da Empresa no Google: onboarding, acesso, execução,
                  prazos e plano mensal — interligado à operação
                </p>
              </div>
              <Link href="/otimizacao-google" className="btn btn-ghost btn-sm">
                Abrir operação
              </Link>
            </div>
            {otimizacao.loading ? (
              <p className="dash-note" role="status">Carregando operação de otimização…</p>
            ) : otimizacao.error ? (
              <p className="dash-note">
                Não foi possível ler a operação de otimização agora ({otimizacao.error}).
              </p>
            ) : otimizacao.projects.length === 0 ? (
              <p className="dash-note">
                Nenhum cliente de otimização ainda. Lead interessado no
                Otimização Buscar ou contrato de otimização fechado cria a
                ficha automaticamente.
              </p>
            ) : (() => {
              const op = summarizeOtimizacao(
                otimizacao.projects.map((p) => ({
                  status: p.status, paymentStatus: p.payment_status,
                  contractedAmount: p.contracted_amount, deadline: p.deadline,
                  deliveredAt: p.delivered_at, createdAt: p.created_at,
                  monthlyPlanStatus: p.monthly_plan_status,
                  monthlyAmount: p.monthly_amount,
                })), nowIso);
              const urgent = otimizacao.projects
                .filter((p) => p.deadline &&
                  p.deadline.slice(0, 10) < nowIso.slice(0, 10) &&
                  !["entregue", "concluido", "cancelado"].includes(p.status))
                .slice(0, 5);
              return (
                <>
                  <ul className="dash-rows">
                    <li className="dash-row">
                      <span>Clientes na operação</span>
                      <strong>{op.total} · {op.interessados} interessado(s)</strong>
                    </li>
                    <li className="dash-row">
                      <span>Onboarding / aguardando acesso Google</span>
                      <strong>{op.emOnboarding} / {op.aguardandoAcesso}</strong>
                    </li>
                    <li className="dash-row">
                      <span>Em execução · concluídos no mês</span>
                      <strong>{op.emExecucao} · {op.concluidosNoMes}</strong>
                    </li>
                    <li className="dash-row">
                      <span>Vendido no mês · ticket médio</span>
                      <strong>{brl(op.vendidoNoMes)}
                        {op.ticketMedio != null ? ` · ${brl(op.ticketMedio)}` : ""}</strong>
                    </li>
                    <li className="dash-row">
                      <span>Plano mensal recorrente</span>
                      <strong>{op.mensalAtivos} ativo(s) · {brl(op.mensalRecorrente)}/mês</strong>
                    </li>
                    {op.atrasados > 0 && (
                      <li className="dash-row">
                        <span>Entregas com prazo vencido</span>
                        <span className="dash-badge">{op.atrasados} atrasado(s)</span>
                      </li>
                    )}
                  </ul>
                  {urgent.length > 0 && (
                    <ul className="dash-rows">
                      {urgent.map((project) => (
                        <li key={project.id} className="dash-row">
                          <span>{project.code} · {project.official_name || project.company_name}
                            <small> · {OTIMIZACAO_STATUS_LABELS[project.status] ?? project.status}</small>
                          </span>
                          <span className="dash-badge">
                            prazo {dateOnly.format(new Date(`${project.deadline!.slice(0, 10)}T12:00:00`))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              );
            })()}
          </section>

          <Accordion title="Detalhes e próximas ações">
            <ul className="scope-list" style={{ marginTop: 12 }}>
              <li>
                {summary.cold} frio(s) · {summary.interested} interessado(s)/quente(s) ·{" "}
                {summary.reactivations} reativação(ões) de 60 dias disponíveis.
              </li>
              <li><strong>Buscar</strong>: programar fontes e acompanhar a fila da Muse; lote sempre aguarda aprovação manual.</li>
              <li><strong>Leads e CRM</strong>: puxar não chamados, registrar envio manual e follow-up.</li>
              <li><strong>Financeiro</strong>: Pix direto, cartão via link Cakto e presencial Infinity Pay, nascendo do contrato.</li>
              <li><strong>Studio</strong>: criar site e gerar somente texto Markdown versionado.</li>
            </ul>
          </Accordion>
        </>
      )}
    </div>
  );
}
