"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { plural } from "@/lib/domain/plural";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { goalProgress, saoPauloDay } from "@/lib/domain/dashboard";
import { resolveSalesPeriod, summarizeSales } from "@/lib/domain/sales-dashboard";
import { paymentMethodLabel } from "@/lib/domain/finance";
import {
  WORLD_BORDER_PATHS, WORLD_COUNTRY_LABELS, WORLD_MAP_VIEWBOX,
  WORLD_OUTLINE_PATHS, buildSaleEntries, projectWorld, summarizeWorldMap,
} from "@/lib/domain/world-map";
import {
  createModulesData, type ClientRow, type ContractRow, type CostRow,
  type PaymentRow,
} from "@/lib/data/modules";
import { createClient } from "@/lib/supabase/client";
import { Accordion, brl } from "./shared";
import {
  CurrencySelector, SalesChartCard, SalesKpis, SalesPeriodFilter, SalesRankings, useSalesPeriod,
} from "./SalesOverview";
import { summarizeOtimizacao } from "@/lib/domain/otimizacao-google";
import {
  createOtimizacaoData, type OtimizacaoProjectRow,
} from "@/lib/data/otimizacaoGoogle";

const POINT_BLUE = "#0057FF"; // vendas no mapa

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

interface SalesState {
  loading: boolean;
  configured: boolean;
  contracts: ContractRow[];
  clients: ClientRow[];
  payments: PaymentRow[];
  costs: CostRow[];
  people: { id: string; fullName: string }[];
  monthlyGoal: number | null;
  countryByClientId: Record<string, string | null>;
  error: string | null;
}

/**
 * Dashboard = financeiro e vendas. Quantidade de leads, funil, origens e
 * follow-ups ficam só no Leads/CRM — aqui é valor de vendas, quantidade
 * de vendas, ticket médio, o que mais vendeu, quem vendeu, recebido e a
 * receber, tudo recortado pelo filtro de período no topo.
 */
export function DashboardModule() {
  const now = useMemo(() => new Date(), []);
  const nowIso = useMemo(() => now.toISOString(), [now]);
  const [nonce, setNonce] = useState(0);
  const [userName, setUserName] = useState<string | null>(null);
  const [sales, setSales] = useState<SalesState>({
    loading: true, configured: true, contracts: [], clients: [], payments: [],
    costs: [], people: [], monthlyGoal: null, countryByClientId: {}, error: null,
  });
  const [otimizacao, setOtimizacao] = useState<{
    loading: boolean; projects: OtimizacaoProjectRow[]; error: string | null;
  }>({ loading: true, projects: [], error: null });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const client = createClient();
      if (!client) {
        if (!cancelled) {
          setSales((prev) => ({ ...prev, loading: false, configured: false }));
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
      const modules = createModulesData(client);
      const [people, contracts, clients, payments, costs, settings, clientCountries] =
        await Promise.all([
          modules.listPeople(), modules.listContracts(), modules.listClients(),
          modules.listPayments(), modules.listCosts(),
          modules.getFinanceSettings(),
          client.from("clients").select("id,country"),
        ]);
      if (cancelled) return;
      const countryByClientId: Record<string, string | null> = {};
      for (const row of (clientCountries.data ?? []) as {
        id: string; country: string | null;
      }[]) {
        countryByClientId[row.id] = row.country;
      }
      setSales({
        loading: false,
        configured: contracts.configured,
        contracts: contracts.data,
        clients: clients.data,
        payments: payments.data,
        costs: costs.data,
        people: people.data.map((p) => ({ id: p.id, fullName: p.fullName })),
        monthlyGoal: settings.data.monthlyGoal,
        countryByClientId,
        error: contracts.error ?? clients.error ?? payments.error ?? costs.error ?? null,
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
  }, [nonce]);

  const periodState = useSalesPeriod({
    contracts: sales.contracts, payments: sales.payments, costs: sales.costs,
    people: sales.people, nowIso,
  });
  const summary = periodState.summary;
  const range = periodState.range;

  const goal = useMemo(() => {
    const monthRange = resolveSalesPeriod("mes", nowIso);
    if (!monthRange) return null;
    const monthSummary = summarizeSales({
      contracts: sales.contracts, payments: sales.payments, costs: sales.costs,
      people: sales.people, range: monthRange, nowIso,
    });
    return goalProgress(sales.monthlyGoal, monthSummary.received);
  }, [sales.contracts, sales.payments, sales.costs, sales.people, sales.monthlyGoal, nowIso]);

  // Mapa-múndi só de vendas (contrato → cliente/cidade), sem prospecção.
  const saleEntries = useMemo(
    () => buildSaleEntries(
      [],
      sales.contracts.map((contract) => ({
        id: contract.id, leadId: contract.lead_id, clientId: contract.client_id,
        city: contract.city, status: contract.status,
      })),
      sales.clients.map((client) => ({
        id: client.id, companyName: client.company_name, city: client.city,
        state: client.state, country: sales.countryByClientId[client.id] ?? null,
      })),
    ),
    [sales.contracts, sales.clients, sales.countryByClientId],
  );
  const salesMap = useMemo(() => summarizeWorldMap(saleEntries), [saleEntries]);
  // País sob o mouse/toque no mapa grande: nome mostrado separado,
  // legível, sem rótulo fixo poluindo o mapa.
  const [mapCountry, setMapCountry] = useState<string | null>(null);

  const clientName = useMemo(() => {
    const byId = new Map(sales.clients.map((c) => [c.id, c.company_name]));
    return (id: string | null) => (id ? byId.get(id) ?? null : null);
  }, [sales.clients]);
  const sellerName = useMemo(() => {
    const byId = new Map(sales.people.map((p) => [p.id, p.fullName]));
    return (id: string | null) => (id ? byId.get(id) ?? null : null);
  }, [sales.people]);

  const recentSales = useMemo(() => {
    if (!range) return [];
    return sales.contracts
      .filter((contract) => {
        if (contract.status === "cancelado" || contract.status === "rascunho") return false;
        const day = saoPauloDay(contract.created_at);
        return day !== null && day >= range.startDay && day <= range.endDay;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 6);
  }, [sales.contracts, range]);

  const recentReceived = useMemo(() => {
    if (!range) return [];
    return sales.payments
      .filter((payment) => {
        if (payment.status !== "pago" || !payment.paid_at) return false;
        const day = saoPauloDay(payment.paid_at);
        return day !== null && day >= range.startDay && day <= range.endDay;
      })
      .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))
      .slice(0, 6);
  }, [sales.payments, range]);

  return (
    <div className="page dash">
      <header className="dash-hero">
        <div style={{ minWidth: 0 }}>
          <p className="dash-eyebrow">InVertex Solutions · {dateOnly.format(now)}</p>
          <h1>{greeting(now)}{userName ? `, ${userName}` : ""}</h1>
          <p className="dash-hero-sub">
            Vendas e financeiro em tempo real — valor vendido, ticket médio,
            o que mais vendeu, quem vendeu e o caixa. Leads ficam no Leads/CRM.
          </p>
        </div>
        <div className="dash-hero-actions">
          <Link href="/financeiro" className="dash-btn dash-btn-primary">Ver Financeiro</Link>
          <Link href="/contratos" className="dash-btn">Contratos</Link>
        </div>
      </header>

      <SalesPeriodFilter state={periodState} />

      {sales.loading && <p className="dash-note" role="status">Carregando vendas…</p>}

      {!sales.loading && !sales.configured && (
        <section className="dash-empty">
          <h3>Sistema não conectado neste ambiente</h3>
          <p>Os indicadores aparecem quando o sistema estiver conectado. Fale com o administrador e recarregue a página.</p>
        </section>
      )}

      {!sales.loading && sales.configured && sales.error && (
        <section className="dash-empty" role="alert">
          <h3>Não foi possível ler as vendas</h3>
          <p>{friendlyError(sales.error)}</p>
          <button type="button" className="dash-btn"
            onClick={() => setNonce((n) => n + 1)}>
            Tentar de novo
          </button>
        </section>
      )}

      {!sales.loading && sales.configured && !sales.error && summary && (
        <>
          {!summary.hasData && (
            <section className="dash-empty" style={{ marginBottom: 16 }}>
              <h3>Nenhuma venda registrada ainda</h3>
              <p>
                Ao fechar o primeiro cliente em Contratos, o valor de vendas,
                o ticket médio, o recebido e o a receber aparecem aqui
                automaticamente.
              </p>
              <Link href="/contratos" className="dash-btn dash-btn-primary">Ir para Contratos</Link>
            </section>
          )}

          <CurrencySelector />
          <SalesKpis summary={summary} />
          <SalesChartCard summary={summary} />
          <SalesRankings summary={summary} />

          <div className="dash-grid dash-cols-2">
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
            </section>

            <section className="dash-card" aria-label="Vendas recentes do período">
              <div className="dash-card-head">
                <div>
                  <h2>Vendas do período</h2>
                  <p className="dash-card-sub">{summary.range.label}</p>
                </div>
                <Link href="/contratos" className="btn btn-ghost btn-sm">Ver Contratos</Link>
              </div>
              {recentSales.length === 0 ? (
                <p className="dash-note">Nenhuma venda neste período.</p>
              ) : (
                <ul className="dash-rows">
                  {recentSales.map((contract) => {
                    const title = clientName(contract.client_id) ?? "Cliente do contrato";
                    const seller = sellerName(contract.sold_by);
                    return (
                      <li key={contract.id} className="dash-row">
                        <span className="dash-person">
                          <span className="dash-avatar" aria-hidden="true">{initials(title)}</span>
                          <span style={{ minWidth: 0 }}>
                            <strong>{title}</strong>
                            <small style={{ display: "block" }}>
                              {[
                                (contract.services ?? []).map((s) => s.name).join(", ") || null,
                                paymentMethodLabel(contract.payment_method),
                                seller ? `vendeu: ${seller}` : null,
                                dateOnly.format(new Date(contract.created_at)),
                              ].filter(Boolean).join(" · ")}
                            </small>
                          </span>
                        </span>
                        {contract.total_amount != null && (
                          <strong>{brl(Number(contract.total_amount))}</strong>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {recentReceived.length > 0 && (
                <>
                  <h3 style={{ margin: "16px 0 8px", fontSize: 15 }}>Recebimentos do período</h3>
                  <ul className="dash-rows">
                    {recentReceived.map((payment) => (
                      <li key={payment.id} className="dash-row">
                        <span>
                          {clientName(payment.client_id) ?? "Parcela de contrato"}
                          <small>
                            {" · "}{paymentMethodLabel(payment.method)}
                            {payment.paid_at
                              ? ` · ${dateOnly.format(new Date(payment.paid_at))}` : ""}
                          </small>
                        </span>
                        <span className="dash-amount-pos">
                          {brl(Number(payment.net_amount ?? payment.amount))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>

          <section className="dash-card" aria-label="Mapa-múndi de vendas por cidade">
            <div className="dash-card-head">
              <div>
                <h2>Mapa-múndi de Vendas</h2>
                <p className="dash-card-sub">
                  {plural(salesMap.locatedTotal, "venda", "vendas")} em {plural(salesMap.points.length, "cidade", "cidades")}
                  {salesMap.byCountry.length > 0 && ` de ${salesMap.byCountry.length} país(es)`}
                  {" "}· {salesMap.unlocated.length} sem localização exata
                </p>
              </div>
            </div>
            {salesMap.total === 0 && (
              <p className="dash-note">
                Nenhuma venda registrada ainda — feche um contrato e a cidade
                do cliente aparece aqui.
              </p>
            )}
            <p className={mapCountry
              ? "dash-map-country-chip" : "dash-map-country-chip is-empty"}
              role="status" aria-live="polite">
              {mapCountry ?? "Passe o mouse ou toque num país para ver o nome"}
            </p>
            <svg viewBox={WORLD_MAP_VIEWBOX} role="img" className="dash-map-svg"
              aria-label={`Mapa-múndi de vendas com ${plural(salesMap.points.length, "cidade", "cidades")}`}
              onMouseLeave={() => setMapCountry(null)}>
              {WORLD_OUTLINE_PATHS.map((path, index) => (
                <path key={index} d={path} fill="rgba(0,87,255,.07)"
                  stroke="rgba(10,22,40,.28)" strokeWidth={0.8} strokeLinejoin="round" />
              ))}
              {WORLD_BORDER_PATHS.map((path, index) => (
                <path key={`border-${index}`} d={path} className="dash-map-border" />
              ))}
              {WORLD_COUNTRY_LABELS.map((country) => {
                const { x, y } = projectWorld(country.lat, country.lng);
                return (
                  <g key={country.name}>
                    <circle cx={x} cy={y} r={15} className="dash-map-country-hit"
                      tabIndex={0} role="button" aria-label={country.name}
                      onMouseEnter={() => setMapCountry(country.name)}
                      onClick={() => setMapCountry(country.name)}
                      onFocus={() => setMapCountry(country.name)}>
                      <title>{country.name}</title>
                    </circle>
                    {mapCountry === country.name && (
                      <text x={x} y={y - 10} textAnchor="middle"
                        className="dash-map-country-label">
                        {country.name}
                      </text>
                    )}
                  </g>
                );
              })}
              {salesMap.points.map((point) => {
                const radius = 3 + Math.min(8, Math.sqrt(point.total) * 1.6);
                const placeLabel = [point.city, point.region, point.country]
                  .filter(Boolean).join(" / ");
                return (
                  <g key={point.key}>
                    <title>{`${placeLabel}: ${plural(point.total, "venda", "vendas")}`}</title>
                    <circle cx={point.x} cy={point.y} r={radius + 3}
                      fill={POINT_BLUE} fillOpacity={0.22} />
                    <circle cx={point.x} cy={point.y} r={radius} fill={POINT_BLUE}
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
                {salesMap.byCountry.length === 0 ? (
                  <p className="dash-note">
                    Nenhuma venda em cidade da tabela local do mapa ainda — nada
                    é posicionado por chute.
                  </p>
                ) : (
                  salesMap.byCountry.map((group) => (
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
                                borderRadius: "50%", background: POINT_BLUE, marginRight: 8,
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
              {salesMap.unlocated.length > 0 && (
                <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                  <Accordion inline title={`Sem localização exata (${salesMap.unlocated.length})`}>
                    <p className="dash-note">
                      Cidade não informada, com nome repetido ou sem posição
                      no mapa.
                    </p>
                    <ul className="dash-rows">
                      {salesMap.unlocated.slice(0, 50).map((entry) => (
                        <li key={entry.id} className="dash-row">
                          <span>{entry.name}</span>
                          <small>{entry.placeLabel}</small>
                        </li>
                      ))}
                    </ul>
                    {salesMap.unlocated.length > 50 && (
                      <p className="dash-note">+{plural(salesMap.unlocated.length - 50, "registro", "registros")} na mesma situação.</p>
                    )}
                  </Accordion>
                </div>
              )}
            </div>
          </section>

          <section className="dash-card" aria-label="Otimização Google, financeiro da operação">
            <div className="dash-card-head">
              <div>
                <h2>Otimização Google</h2>
                <p className="dash-card-sub">
                  Financeiro da operação de Perfil da Empresa no Google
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
                Nenhum cliente de otimização ainda. Contrato de otimização
                fechado cria a ficha automaticamente.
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
              return (
                <ul className="dash-rows">
                  <li className="dash-row">
                    <span>Vendido no mês · ticket médio</span>
                    <strong>{brl(op.vendidoNoMes)}
                      {op.ticketMedio != null ? ` · ${brl(op.ticketMedio)}` : ""}</strong>
                  </li>
                  <li className="dash-row">
                    <span>Plano mensal recorrente</span>
                    <strong>{plural(op.mensalAtivos, "ativo", "ativos")} · {brl(op.mensalRecorrente)}/mês</strong>
                  </li>
                  <li className="dash-row">
                    <span>Em execução · concluídos no mês</span>
                    <strong>{op.emExecucao} · {op.concluidosNoMes}</strong>
                  </li>
                  {op.atrasados > 0 && (
                    <li className="dash-row">
                      <span>Entregas com prazo vencido</span>
                      <span className="dash-badge">{plural(op.atrasados, "atrasado", "atrasados")}</span>
                    </li>
                  )}
                </ul>
              );
            })()}
          </section>
        </>
      )}
    </div>
  );
}
