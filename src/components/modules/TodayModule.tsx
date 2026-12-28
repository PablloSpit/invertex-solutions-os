"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { plural } from "@/lib/domain/plural";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  agendaToday, cityHeatMap, countContactsTodayBySource,
  DAILY_GOAL_PER_SOURCE_DEFAULT, DAILY_GOAL_SOURCES, dailyGoalProgress,
  followUpCalendar, weeklyReport,
} from "@/lib/domain/leads";
import {
  BRAZIL_MAP_VIEWBOX, BRAZIL_STATE_SHAPES, locateCity, projectBrazil,
} from "@/lib/domain/brazil-map";
import { useLeads } from "@/lib/data/useLeads";
import { createClient } from "@/lib/supabase/client";
import type { Lead } from "@/lib/domain/types";
import { DataTable } from "@/components/ui";
import { SOURCE_LABELS, StatusBadge } from "./shared";

const dateBR = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  }) : null;

/**
 * Hoje (tela própria, separada do Leads e CRM): resumo do dia —
 * meta de contatos, follow-ups vencidos/de hoje, aguardando retorno,
 * calendário, semana e conferência com a planilha. A gestão do lead
 * (ficha, ações, pipeline) fica no Leads e CRM; daqui só se abre o
 * lead lá. Antes isto era uma aba interna do Leads, e os dois itens
 * do menu abriam praticamente a mesma tela (apontado pelo Pabllo).
 */
export function TodayModule() {
  const { leads, loading, configured, error, reload } = useLeads();
  const [dailyGoal, setDailyGoal] = useState(() => {
    if (typeof window === "undefined") return DAILY_GOAL_PER_SOURCE_DEFAULT;
    const saved = Number(window.localStorage.getItem("invertex-meta-diaria-por-fonte"));
    return Number.isInteger(saved) && saved > 0 ? saved : DAILY_GOAL_PER_SOURCE_DEFAULT;
  });
  const [divergence, setDivergence] = useState<{
    state: "idle" | "loading" | "ok" | "error";
    text: string;
    items: { companyName: string; detail: string }[];
  }>({ state: "idle", text: "", items: [] });

  useEffect(() => {
    // Rede de segurança do cron das 07h ao começar o dia: o servidor
    // confere follow-ups vencidos e pergunta "cliente X respondeu?"
    // (deduplicado por dia no servidor; falha não bloqueia a tela).
    void fetch("/api/notifications/event", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "followups" }), keepalive: true,
    }).catch(() => undefined);
  }, []);

  const agenda = useMemo(() => agendaToday(leads), [leads]);
  const calendar = useMemo(() => followUpCalendar(leads), [leads]);
  const weekly = useMemo(() => weeklyReport(leads), [leads]);
  const heatMap = useMemo(() => cityHeatMap(leads), [leads]);
  // Etapas somadas das fontes: as mesmas contagens da tabela abaixo.
  const funnelSteps = useMemo(() => {
    const sum = (pick: (entry: (typeof weekly.funnel)[number]) => number) =>
      weekly.funnel.reduce((total, entry) => total + pick(entry), 0);
    return [
      { label: "Leads", value: sum((entry) => entry.total) },
      { label: "Chamados", value: sum((entry) => entry.contacted) },
      { label: "Responderam", value: sum((entry) => entry.replied) },
      { label: "Interessados", value: sum((entry) => entry.interested) },
      { label: "Vendas", value: sum((entry) => entry.sales) },
    ];
  }, [weekly]);
  const stateHeat = useMemo(() => {
    const byState = new Map<string, number>();
    for (const entry of heatMap) {
      const uf = entry.state.trim().toUpperCase();
      if (uf) byState.set(uf, (byState.get(uf) ?? 0) + entry.total);
    }
    return { byState, max: Math.max(1, ...byState.values()) };
  }, [heatMap]);
  const contactsBySource = useMemo(
    () => countContactsTodayBySource(leads), [leads]);
  const dailyGoalTotal = dailyGoal * DAILY_GOAL_SOURCES.length;
  const contactsTotalGoal = DAILY_GOAL_SOURCES.reduce(
    (sum, source) => sum + (contactsBySource[source] ?? 0), 0);
  const todayLabel = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());

  const saveDailyGoal = (value: number) => {
    const goal = Math.max(1, Math.min(200, Math.floor(value) || 1));
    setDailyGoal(goal);
    window.localStorage.setItem("invertex-meta-diaria-por-fonte", String(goal));
    // Cérebro é a planilha: meta grava em settings e entra na fila de
    // sincronização (aba Metas e Listas da CRM), sem apagar nada.
    void (async () => {
      const supabase = createClient();
      if (!supabase) return;
      await supabase.from("settings").upsert(
        { key: "daily_goal", value: { per_source: goal }, is_secret: false },
        { onConflict: "key" });
      await supabase.rpc("enqueue_sheet_sync", {
        p_entity: "settings", p_entity_id: "daily_goal",
        p_destination: "crm",
        p_payload: { per_source: goal, event_type: "daily_goal" },
        p_idempotency_key: `settings:daily_goal:${goal}:${Date.now()}`,
      });
      void fetch("/api/sync/kick", { method: "POST", keepalive: true })
        .catch(() => undefined);
    })();
  };

  const checkDivergence = async () => {
    setDivergence({ state: "loading", text: "Conferindo site x planilha…", items: [] });
    try {
      const response = await fetch("/api/sync/check", { method: "POST" });
      const body = await response.json() as {
        ok: boolean; checked?: number; error?: string;
        divergences?: { companyName: string; detail: string }[];
      };
      if (!body.ok) {
        setDivergence({ state: "error",
          text: body.error ?? "Conferência indisponível (ponte da planilha não configurada).",
          items: [] });
        return;
      }
      const items = body.divergences ?? [];
      setDivergence({ state: "ok", items,
        text: items.length === 0
          ? `Sem divergência: ${plural(body.checked ?? 0, "lead", "leads")} conferidos, site e planilha batem.`
          : `${plural(items.length, "divergência", "divergências")} em ${plural(body.checked ?? 0, "lead", "leads")} conferidos.` });
    } catch {
      setDivergence({ state: "error", text: "Falha ao conferir site x planilha.", items: [] });
    }
  };

  // Linha enxuta do dia: quem é, quando vence e o caminho para agir no
  // CRM (ficha/ações não duplicam aqui).
  const renderDayLead = (lead: Lead, action: "resposta" | "ficha") => (
    <li key={lead.id} className="row">
      <span>
        <strong>{lead.companyName}</strong>
        <small>
          {" "}· {SOURCE_LABELS[lead.source] ?? lead.source}
          {lead.city ? ` · ${lead.city}${lead.state ? `/${lead.state}` : ""}` : ""}
          {lead.phone ? ` · ${lead.phone}` : ""}
          {dateBR(lead.nextContactAt)
            ? ` · retorno em ${dateBR(lead.nextContactAt)}` : ""}
        </small>
      </span>
      <span className="actions">
        <StatusBadge status={lead.status} />
        <Link className="btn btn-secondary"
          href={`/leads?lead=${lead.id}&acao=${action}`}>
          Abrir no CRM
        </Link>
      </span>
    </li>
  );

  return (
    <div className="page">
      <header className="page-head">
        <h1>Hoje</h1>
        <p className="page-meta">{todayLabel}</p>
      </header>

      {loading && <p className="loading-note" role="status">Carregando o dia…</p>}

      {!loading && !configured && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Sistema não conectado neste ambiente</h2>
          <p>Os dados do dia aparecem quando o sistema estiver conectado. Fale com o administrador e recarregue a página.</p>
        </section>
      )}

      {!loading && configured && error && (
        <section className="empty-state" role="alert">
          <div className="empty-line" aria-hidden="true" />
          <h2>Não foi possível ler os dados do dia</h2>
          <p>{friendlyError(error)}</p>
          <button type="button" className="btn btn-secondary" onClick={reload}>Tentar de novo</button>
        </section>
      )}

      {!loading && configured && !error && (
        <>
          <section className="grid stats-grid" aria-label="Resumo do dia">
            <article className="card metric-card"><p className="metric-label">Follow-ups vencidos</p><p className="metric-value">{agenda.overdue.length}</p><p className="metric-hint">retorno atrasado</p></article>
            <article className="card metric-card"><p className="metric-label">Vencem hoje</p><p className="metric-value">{agenda.dueToday.length}</p><p className="metric-hint">para chamar hoje</p></article>
            <article className="card metric-card"><p className="metric-label">Aguardando retorno</p><p className="metric-value">{agenda.awaiting.length}</p><p className="metric-hint">retorno nos próximos dias</p></article>
            <article className="card metric-card"><p className="metric-label">Meta de contatos</p><p className="metric-value">{contactsTotalGoal}/{dailyGoalTotal}</p><p className="metric-hint">contatos feitos hoje</p></article>
          </section>

          <span className="actions">
            <Link className="btn btn-primary" href="/leads?aba=fila">Minha fila no CRM</Link>
            <Link className="btn btn-secondary" href="/leads?aba=puxar">Puxar leads</Link>
            <Link className="btn btn-ghost" href="/buscar">Buscar leads novos</Link>
          </span>

          <section className="card daily-goal" aria-label="Meta diária de contatos por fonte">
            <div className="card-head">
              <h2>Meta de hoje</h2>
              <span className="badge">
                Total {contactsTotalGoal} de {dailyGoalTotal} contatos
              </span>
            </div>
            <div className="daily-goal-bar" role="progressbar"
              aria-valuenow={dailyGoalProgress(contactsTotalGoal, dailyGoalTotal)}
              aria-valuemin={0} aria-valuemax={100}
              aria-label={`Progresso total da meta diária: ${contactsTotalGoal} de ${dailyGoalTotal}`}>
              <span style={{ width: `${dailyGoalProgress(contactsTotalGoal, dailyGoalTotal)}%` }} />
            </div>
            <ul className="daily-goal-sources">
              {DAILY_GOAL_SOURCES.map((source) => {
                const done = contactsBySource[source] ?? 0;
                return (
                  <li key={source}>
                    <span className="daily-goal-source-head">
                      <strong>{SOURCE_LABELS[source] ?? source}</strong>
                      <span>{done}/{dailyGoal}</span>
                    </span>
                    <span className="daily-goal-bar daily-goal-bar-sm" role="progressbar"
                      aria-valuenow={dailyGoalProgress(done, dailyGoal)}
                      aria-valuemin={0} aria-valuemax={100}
                      aria-label={`Meta ${SOURCE_LABELS[source] ?? source}: ${done} de ${dailyGoal}`}>
                      <span style={{ width: `${dailyGoalProgress(done, dailyGoal)}%` }} />
                    </span>
                  </li>
                );
              })}
            </ul>
            <label className="field daily-goal-field">Meta por fonte/rede social
              <input type="number" min={1} max={200} value={dailyGoal}
                onChange={(e) => saveDailyGoal(e.target.valueAsNumber)} />
            </label>
            <p className="note">
              {contactsTotalGoal >= dailyGoalTotal
                ? "Meta total batida hoje."
                : `Faltam ${plural(dailyGoalTotal - contactsTotalGoal, "contato", "contatos")} no total de hoje.`}
            </p>
          </section>

          <section className="card" aria-label="Follow-ups do dia">
            <div className="card-head">
              <h2>Follow-ups</h2>
              <span className="badge">
                {agenda.overdue.length + agenda.dueToday.length} para hoje
              </span>
            </div>
            <h3>Vencidos ({agenda.overdue.length})</h3>
            {agenda.overdue.length > 0
              ? <ul className="rows">{agenda.overdue.map((lead) => renderDayLead(lead, "resposta"))}</ul>
              : <p className="note">Nenhum follow-up vencido.</p>}
            <h3>De hoje ({agenda.dueToday.length})</h3>
            {agenda.dueToday.length > 0
              ? <ul className="rows">{agenda.dueToday.map((lead) => renderDayLead(lead, "resposta"))}</ul>
              : <p className="note">Nenhum follow-up vence hoje.</p>}
            <h3>Aguardando retorno ({agenda.awaiting.length})</h3>
            {agenda.awaiting.length > 0
              ? <ul className="rows">{agenda.awaiting.map((lead) => renderDayLead(lead, "ficha"))}</ul>
              : <p className="note">Ninguém aguardando retorno.</p>}
          </section>

          <section className="card" aria-label="Calendário de follow-ups">
            <div className="card-head"><h2>Calendário de follow-ups</h2></div>
            {calendar.length === 0
              ? <p className="note">Nenhum follow-up agendado nos próximos 14 dias.</p>
              : calendar.map((day) => (
                <div key={day.date}>
                  <p className="note">
                    <strong>{day.label}</strong> · {plural(day.leads.length, "follow-up", "follow-ups")}
                  </p>
                  <ul className="rows">
                    {day.leads.map((lead) => renderDayLead(lead, "ficha"))}
                  </ul>
                </div>
              ))}
          </section>

          <section className="card" aria-label="Semana e cidades">
            <div className="card-head"><h2>Relatório da semana</h2></div>
            <dl className="figures">
              <div><dt>Leads novos</dt><dd>{weekly.newLeads}</dd></div>
              <div><dt>Contatos</dt><dd>{weekly.contacts}</dd></div>
              <div><dt>Respostas</dt><dd>{weekly.replies}</dd></div>
              <div><dt>Interessados</dt><dd>{weekly.interested}</dd></div>
              <div><dt>Vendas</dt><dd>{weekly.sales}</dd></div>
            </dl>
            {funnelSteps[0].value > 0 && (
              <>
                <h3>Funil de leads</h3>
                <ol className="funnel">
                  {funnelSteps.map((step) => (
                    <li key={step.label}>
                      <span className="funnel-label">{step.label}</span>
                      <span className="funnel-track" aria-hidden="true">
                        <span style={{ width: `${(step.value / funnelSteps[0].value) * 100}%` }} />
                      </span>
                      <strong>{step.value}</strong>
                      <small>{Math.round((step.value / funnelSteps[0].value) * 100)}%</small>
                    </li>
                  ))}
                </ol>
              </>
            )}
            <h3>Conversão por fonte</h3>
            <DataTable caption="Conversão por fonte de lead"
              columns={["Fonte", "Leads", "Chamados", "Responderam", "Interessados", "Vendas", "Resposta", "Fechamento"]}>
              {weekly.funnel.map((entry) => (
                <tr key={entry.source}>
                  <td>{SOURCE_LABELS[entry.source] ?? entry.source}</td>
                  <td>{entry.total}</td>
                  <td>{entry.contacted}</td>
                  <td>{entry.replied}</td>
                  <td>{entry.interested}</td>
                  <td>{entry.sales}</td>
                  <td>{entry.replyRate}%</td>
                  <td>{entry.saleRate}%</td>
                </tr>
              ))}
            </DataTable>
            <h3>Leads por estado e cidade</h3>
            {heatMap.length === 0
              ? <p className="note">Sem cidade registrada nos leads ainda.</p>
              : (
                <div className="heat-map-layout">
                <svg className="heat-map-svg" viewBox={BRAZIL_MAP_VIEWBOX}
                  role="img" aria-label="Mapa de calor do Brasil por cidade e estado">
                  {BRAZIL_STATE_SHAPES.map((shape) => {
                    const total = stateHeat.byState.get(shape.uf) ?? 0;
                    return (
                      <g key={shape.uf}>
                        <path d={shape.path} className="heat-map-state" />
                        {total > 0 && (
                          <path d={shape.path} className="heat-map-state-level"
                            style={{ fillOpacity: 0.16 + 0.5 * (total / stateHeat.max) }}>
                            <title>{shape.name}: {plural(total, "lead", "leads")}</title>
                          </path>
                        )}
                      </g>
                    );
                  })}
                  {heatMap.map((entry) => {
                    const place = locateCity(entry.city, entry.state);
                    if (!place) return null;
                    const point = projectBrazil(place.lat, place.lng);
                    return (
                      <circle key={`${entry.city}/${entry.state}`}
                        cx={point.x} cy={point.y}
                        r={4 + entry.heat / 9}
                        className="heat-map-point">
                        <title>
                          {entry.city}/{entry.state}: {plural(entry.total, "lead", "leads")},{" "}
                          {plural(entry.replies, "resposta", "respostas")}, {plural(entry.sales, "venda", "vendas")}
                        </title>
                      </circle>
                    );
                  })}
                </svg>
                <ul className="heat-map">
                  {heatMap.slice(0, 24).map((entry) => (
                    <li key={`${entry.city}/${entry.state}`}>
                      <strong>{entry.city}{entry.state ? `/${entry.state}` : ""}</strong>
                      <small>
                        {plural(entry.total, "lead", "leads")}, {plural(entry.replies, "resposta", "respostas")}, {plural(entry.sales, "venda", "vendas")}
                      </small>
                      <span className="dash-bar-track" aria-hidden="true">
                        <span className="dash-bar" style={{ width: `${entry.heat}%` }} />
                      </span>
                    </li>
                  ))}
                </ul>
                </div>
              )}
            <h3>Conferência site x planilha</h3>
            <p className="note">
              {divergence.text ||
                "Compara existência, aba, status, nota e decisor com a planilha CRM."}
            </p>
            {divergence.items.length > 0 && (
              <ul className="rows">
                {divergence.items.slice(0, 30).map((item, index) => (
                  <li key={index} className="row">
                    <span><strong>{item.companyName}</strong>
                      <small> · {item.detail}</small></span>
                  </li>
                ))}
              </ul>
            )}
            <span className="actions">
              <button type="button" className="btn btn-secondary"
                disabled={divergence.state === "loading"}
                onClick={() => void checkDivergence()}>
                {divergence.state === "loading" ? "Conferindo…" : "Conferir agora"}
              </button>
            </span>
          </section>
        </>
      )}
    </div>
  );
}
