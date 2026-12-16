"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  summarizeAttribution, summarizeDashboard, summarizeFollowUps, summarizeFunnel,
  type LeadAttribution, type PersonCount,
} from "@/lib/domain/dashboard";
import {
  WORLD_MAP_VIEWBOX, WORLD_OUTLINE_PATHS, buildSaleEntries, summarizeWorldMap,
  type MapEntry,
} from "@/lib/domain/world-map";
import { useLeads } from "@/lib/data/useLeads";
import {
  createModulesData, type ClientRow, type ContractRow,
} from "@/lib/data/modules";
import { createClient } from "@/lib/supabase/client";
import { SOURCE_LABELS } from "./shared";

const POINT_RED = "#D92D20"; // prospecção: mesmo vermelho dos pontos do Dashboard antigo
const POINT_BLUE = "#0057FF"; // vendas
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
  /** País gravado de cada lead (coluna country), para o mapa-múndi. */
  countryByLeadId: Record<string, string | null>;
  error: string | null;
}

interface SalesState {
  loading: boolean;
  contracts: ContractRow[];
  clients: ClientRow[];
  /** País gravado de cada cliente (coluna country), para o mapa-múndi. */
  countryByClientId: Record<string, string | null>;
  error: string | null;
}

type MapLayer = "prospeccao" | "vendas";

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
              <span>Sem nome cadastrado<small> · {unnamed.length} pessoa(s)</small></span>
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

  const [attributionNonce, setAttributionNonce] = useState(0);
  const [attribution, setAttribution] = useState<AttributionState>({
    loading: true, rows: null, people: [], countryByLeadId: {}, error: null,
  });
  const [sales, setSales] = useState<SalesState>({
    loading: true, contracts: [], clients: [], countryByClientId: {}, error: null,
  });
  const [mapLayer, setMapLayer] = useState<MapLayer>("prospeccao");

  // Quem prospectou/chamou/vendeu + país de cada lead (mapa-múndi) e
  // contratos/clientes da camada de vendas, pela camada de dados existente.
  // Se alguma leitura falhar, a tela diz isso e mostra só o que leu de
  // verdade — nunca inventa nome, cidade ou venda.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const client = createClient();
      if (!client) {
        if (!cancelled) {
          setAttribution({
            loading: false, rows: null, people: [], countryByLeadId: {}, error: null,
          });
          setSales({
            loading: false, contracts: [], clients: [], countryByClientId: {}, error: null,
          });
        }
        return;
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
        if (queryError) {
          attributionError = queryError.message;
          break;
        }
        const page = (data ?? []) as {
          id: string;
          country: string | null;
          prospected_by: string | null;
          contacted_by: string | null;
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
      const [people, contracts, clients, clientCountries] = await Promise.all([
        modules.listPeople(), modules.listContracts(), modules.listClients(),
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
        countryByClientId,
        error: contracts.error ?? clients.error ?? null,
      });
    })();
    return () => { cancelled = true; };
  }, [attributionNonce]);

  // Mapa-múndi: prospecção = todos os leads; vendas = leads fechados +
  // contratos (sem contar a mesma venda duas vezes), por cidade exata.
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
  const hasContent = summary.hasData || saleEntries.length > 0;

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
        <p className="lead">Prospecção, funil, follow-ups e onde estão os leads e as vendas — só dados reais.</p>
        <span className="phase-badge">Dados reais</span>
      </header>

      {loading && <p className="note" role="status">Carregando indicadores reais…</p>}

      {!loading && !configured && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Sistema não conectado neste ambiente</h2>
          <p>Nenhum indicador é exibido sem a conexão real de dados. Recarregue a página ou fale com o administrador.</p>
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

      {!loading && configured && !error && !hasContent && sales.loading && (
        <p className="note" role="status">Carregando vendas…</p>
      )}

      {!loading && configured && !error && !hasContent && !sales.loading && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Nenhum lead registrado ainda</h2>
          <p>Os indicadores aparecem aqui assim que houver leads reais importados ou aprovados. Nenhum número é inventado.</p>
          <Link href="/buscar" className="btn btn-secondary">Ir para Buscar</Link>
        </section>
      )}

      {!loading && configured && !error && hasContent && (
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
              <p className="note" role="status">Lendo atribuições…</p>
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

          <section className="card" aria-label="Mapa-múndi de prospecção e vendas por cidade">
            <h2>Mapa-múndi — prospecção e vendas por cidade</h2>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "4px 0 12px" }}
              role="group" aria-label="Camada do mapa">
              <button type="button" aria-pressed={mapLayer === "prospeccao"}
                className={`btn btn-sm ${mapLayer === "prospeccao" ? "btn-primary" : "btn-ghost"}`}
                onClick={() => setMapLayer("prospeccao")}>
                Prospecção ({prospectionMap.total})
              </button>
              <button type="button" aria-pressed={mapLayer === "vendas"}
                className={`btn btn-sm ${mapLayer === "vendas" ? "btn-primary" : "btn-ghost"}`}
                onClick={() => setMapLayer("vendas")}>
                Vendas ({salesMap.total})
              </button>
            </div>
            <p className="note">
              {map.locatedTotal} {mapUnit} em {map.points.length} cidade(s) conhecida(s)
              {map.byCountry.length > 0 && ` de ${map.byCountry.length} país(es)`} ·{" "}
              {map.unlocated.length} sem localização exata. Ponto maior = mais{" "}
              {mapLayer === "vendas" ? "vendas" : "leads"} na cidade; contorno
              mundial simplificado, só para situar.
            </p>
            {mapLayer === "vendas" && sales.loading && (
              <p className="note" role="status">Carregando contratos e clientes…</p>
            )}
            {mapLayer === "vendas" && !sales.loading && sales.error && (
              <p className="note">
                Não foi possível ler contratos/clientes agora ({sales.error}); a
                camada de vendas mostra só os leads fechados.
              </p>
            )}
            {mapLayer === "vendas" && !sales.loading && salesMap.total === 0 && (
              <p className="note">
                Nenhuma venda registrada ainda — feche um lead ou gere um contrato
                e a cidade aparece aqui.
              </p>
            )}
            <svg viewBox={WORLD_MAP_VIEWBOX} role="img"
              aria-label={`Mapa-múndi de ${mapLayer === "vendas" ? "vendas" : "prospecção"} com ${map.points.length} cidade(s)`}
              style={{ width: "100%", height: "auto", display: "block" }}>
              {WORLD_OUTLINE_PATHS.map((path, index) => (
                <path key={index} d={path} fill="#EEF4FF" stroke="#0A1628"
                  strokeWidth={0.8} strokeLinejoin="round" />
              ))}
              {map.points.map((point) => {
                const radius = 3 + Math.min(8, Math.sqrt(point.total) * 1.6);
                const placeLabel = [point.city, point.region, point.country]
                  .filter(Boolean).join(" / ");
                return (
                  <g key={point.key}>
                    <title>{`${placeLabel}: ${point.total} ${mapUnit}`}</title>
                    <circle cx={point.x} cy={point.y} r={radius} fill={mapColor}
                      fillOpacity={0.88} stroke="#fff" strokeWidth={1} />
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
                  <p className="note">
                    Nenhum registro em cidade da tabela local do mapa ainda — nada
                    é posicionado por chute.
                  </p>
                ) : (
                  map.byCountry.map((group) => (
                    <div key={group.country} style={{ marginBottom: 12 }}>
                      <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>
                        {group.country} <small>({group.total})</small>
                      </h3>
                      <ul className="rows">
                        {group.cities.map((city) => (
                          <li key={`${group.country}|${city.city}|${city.region ?? ""}`}
                            className="row">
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
                  <details>
                    <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
                      Sem localização exata ({map.unlocated.length})
                    </summary>
                    <p className="note">
                      Cidade fora da tabela local, ambígua ou não informada — sem
                      ponto inventado.
                    </p>
                    <ul className="rows">
                      {map.unlocated.slice(0, 50).map((entry) => (
                        <li key={entry.id} className="row">
                          <span>{entry.name}</span>
                          <small>{entry.placeLabel}</small>
                        </li>
                      ))}
                    </ul>
                    {map.unlocated.length > 50 && (
                      <p className="note">+{map.unlocated.length - 50} registro(s) na mesma situação.</p>
                    )}
                  </details>
                </div>
              )}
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
