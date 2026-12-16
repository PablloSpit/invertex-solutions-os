"use client";
import { useEffect, useMemo, useState } from "react";
import { isBlockedLead, isReactivationEligible, renderTemplate, MAX_REFUSALS } from "@/lib/domain/leads";
import { useLeads } from "@/lib/data/useLeads";
import { createClient } from "@/lib/supabase/client";
import { createRepositories, type Person } from "@/lib/data/repositories";
import {
  currentPersonId, isPullableLead, isReservationExpired, pullNicheOptions,
  pullNotCalledLeads, reservationRemainingMs,
  PULL_ALL_NICHES, PULL_QUANTITY_MAX, PULL_QUANTITY_PRESETS,
} from "@/lib/data/pullLeads";
import type { LeadAction } from "@/lib/domain/leads";
import type { Lead } from "@/lib/domain/types";
import { SOURCE_LABELS, STATUS_LABELS } from "./shared";

const dateBR = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR") : null;

/** Prazo restante da reserva (até meia-noite) para mostrar na fila/lista. */
function reservationLabel(lead: Lead): string | null {
  if (!lead.assignedTo || lead.attempts > 0 || lead.lastContactAt) return null;
  if (isReservationExpired(lead)) return "reserva vencida (virou o dia sem chamar) — voltou para não chamados";
  const remaining = reservationRemainingMs(lead);
  if (remaining === null) return null;
  const totalMinutes = Math.max(1, Math.round(remaining / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const left = hours > 0 ? `${hours}h${minutes ? ` ${minutes}min` : ""}` : `${minutes}min`;
  return `reserva até meia-noite (restam ${left})`;
}

export function LeadsModule() {
  const { leads, loading, configured, error, reload, applyLead } = useLeads();
  const [person, setPerson] = useState("Pablo");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("todos");
  const [source, setSource] = useState("todas");
  const [preview, setPreview] = useState<string | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // Puxar leads não chamados (diferente do Buscar: não cria busca nova).
  const [pullQuantity, setPullQuantity] = useState<number>(10);
  const [pullNiche, setPullNiche] = useState<string>(PULL_ALL_NICHES);
  const [pulling, setPulling] = useState(false);
  const [pulledIds, setPulledIds] = useState<string[]>([]);
  const [myPersonId, setMyPersonId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const client = createClient();
    createRepositories(client).listPeople().then((result) => {
      if (!cancelled) setPeople(result.data);
    });
    currentPersonId(client).then(({ personId }) => {
      if (!cancelled) setMyPersonId(personId);
    });
    return () => { cancelled = true; };
  }, []);

  const personName = (id?: string | null) =>
    id ? people.find((person) => person.id === id)?.fullName ?? "outra pessoa" : null;

  async function runAction(lead: Lead, action: LeadAction | "assumir", confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(`${lead.id}:${action}`);
    setFeedback(null);
    try {
      const repos = createRepositories(createClient());
      const result = action === "assumir" ? await repos.claimLead(lead) : await repos.applyLeadAction(lead, action);
      if (result.lead) applyLead(result.lead);
      if (result.error) {
        setFeedback({ kind: "error", text: `${lead.companyName}: ${result.error}` });
      } else if (result.warning) {
        setFeedback({ kind: "error", text: `${lead.companyName}: ${result.warning}` });
      } else {
        const labels: Record<string, string> = {
          assumir: "Lead assumido por você. Ninguém mais chama sem combinar.",
          marcar_enviado: "Envio registrado. Follow-up em 2 dias e sincronização da planilha enfileirada.",
          respondeu: "Resposta registrada e sincronização enfileirada.",
          interessado: "Interesse registrado e sincronização enfileirada.",
          sem_interesse: "Recusa registrada. Reativação só após 60 dias; na 3ª recusa o lead é bloqueado.",
          nao_quis: "Recusa registrada. Reativação só após 60 dias; na 3ª recusa o lead é bloqueado.",
          reativar: "Lead reativado: voltou frio e puxável. As recusas continuam registradas.",
          nunca_abordar: "Lead em Nunca abordar. Não volta para lote nem reativação.",
        };
        setFeedback({ kind: "ok", text: `${lead.companyName}: ${labels[action]}` });
      }
    } catch (e) {
      setFeedback({ kind: "error", text: `${lead.companyName}: ${e instanceof Error ? e.message : "falha inesperada ao gravar."}` });
    } finally {
      setBusy(null);
    }
  }

  const nicheOptions = useMemo(() => pullNicheOptions(leads, myPersonId), [leads, myPersonId]);
  const pullAvailable = useMemo(
    () => leads.filter((lead) =>
      isPullableLead(lead, myPersonId) &&
      (pullNiche === PULL_ALL_NICHES || lead.niche?.trim() === pullNiche)).length,
    [leads, myPersonId, pullNiche],
  );
  const pulledQueue = useMemo(
    () => pulledIds
      .map((id) => leads.find((lead) => lead.id === id))
      .filter((lead): lead is Lead => Boolean(lead)),
    [pulledIds, leads],
  );

  async function runPull() {
    setPulling(true);
    setFeedback(null);
    try {
      const client = createClient();
      const result = await pullNotCalledLeads(client, leads, {
        quantity: pullQuantity, niche: pullNiche,
      });
      result.pulled.forEach(applyLead);
      if (result.pulled.length > 0) {
        setPulledIds(result.pulled.map((lead) => lead.id));
        // A pessoa pode ter sido criada no primeiro claim: atualiza nomes/dono.
        const [peopleResult, me] = await Promise.all([
          createRepositories(client).listPeople(), currentPersonId(client),
        ]);
        setPeople(peopleResult.data);
        setMyPersonId(me.personId);
      }
      if (result.error) {
        setFeedback({ kind: "error", text: result.error });
      } else {
        const scope = pullNiche === PULL_ALL_NICHES ? "de todos os nichos (aleatório)" : `de ${pullNiche}`;
        let text = result.pulled.length >= result.requested
          ? `${result.pulled.length} lead(s) ${scope} puxados para a sua fila de prospecção, já assumidos por você.`
          : `Você pediu ${result.requested}, mas só havia ${result.available} lead(s) não chamado(s) ${scope}: puxei ${result.pulled.length} para a sua fila.`;
        if (result.skippedConflicts > 0) {
          text += ` ${result.skippedConflicts} foram pulados porque outra pessoa assumiu no meio.`;
        }
        if (result.warning) text += ` Aviso: ${result.warning}`;
        setFeedback({ kind: result.warning ? "error" : "ok", text });
      }
    } catch (e) {
      setFeedback({ kind: "error", text: e instanceof Error ? e.message : "Falha inesperada ao puxar leads." });
    } finally {
      setPulling(false);
    }
  }

  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) counts.set(lead.status, (counts.get(lead.status) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [leads]);

  const sourceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) counts.set(lead.source, (counts.get(lead.source) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [leads]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((lead) => {
      if (status !== "todos" && lead.status !== status) return false;
      if (source !== "todas" && lead.source !== source) return false;
      if (!q) return true;
      return [lead.companyName, lead.niche, lead.city, lead.state, lead.phone, lead.email]
        .some((value) => value?.toLowerCase().includes(q));
    });
  }, [leads, query, status, source]);

  const notCalled = leads.filter((l) => l.status === "frio" && l.attempts === 0).length;
  const sent = leads.filter((l) => l.attempts > 0 || l.status === "enviado").length;

  const renderLeadRow = (lead: Lead) => (
    <li key={lead.id} className="row row-stack">
    <span>
      <strong>{lead.companyName}</strong>
      <small>
        {lead.niche ? ` · ${lead.niche}` : ""}
        {lead.city ? ` · ${lead.city}${lead.state ? `/${lead.state}` : ""}` : ""}
        {` · ${SOURCE_LABELS[lead.source] ?? lead.source}`}
        {` · ${STATUS_LABELS[lead.status] ?? lead.status}`}
        {lead.attempts > 0 ? ` · ${lead.attempts} tentativa(s)` : ""}
        {(lead.refusalCount ?? 0) > 0 ? ` · recusou ${lead.refusalCount}/${MAX_REFUSALS}` : ""}
        {dateBR(lead.lastActivityAt) ? ` · última atividade ${dateBR(lead.lastActivityAt)}` : ""}
        {dateBR(lead.nextContactAt) ? ` · próximo contato ${dateBR(lead.nextContactAt)}` : ""}
        {personName(lead.assignedTo) ? ` · assumido por ${personName(lead.assignedTo)}` : ""}
        {reservationLabel(lead) ? ` · ${reservationLabel(lead)}` : ""}
      </small>
    </span>
    <span className="actions">
      {lead.phone && (
        <a className="btn btn-ghost" href={`https://wa.me/${lead.phone.replace(/\D/g, "")}`}
          target="_blank" rel="noreferrer">WhatsApp {lead.phone}</a>
      )}
      {lead.email && <a className="btn btn-ghost" href={`mailto:${lead.email}`}>{lead.email}</a>}
      {lead.instagramUrl && (
        <a className="btn btn-ghost" href={lead.instagramUrl} target="_blank" rel="noreferrer">Instagram</a>
      )}
      {lead.website && (
        <a className="btn btn-ghost" href={lead.website} target="_blank" rel="noreferrer">Site</a>
      )}
      {!lead.assignedTo && !isBlockedLead(lead) && (
        <button type="button" className="btn btn-secondary" disabled={busy !== null}
          onClick={() => runAction(lead, "assumir")}>
          {busy === `${lead.id}:assumir` ? "Assumindo…" : "Assumir lead"}
        </button>
      )}
      {!isBlockedLead(lead) && !["aguardando_aprovacao", "fechado", "sem_interesse"].includes(lead.status) && (
        <button type="button" className="btn btn-secondary" disabled={busy !== null}
          onClick={() => runAction(lead, "marcar_enviado")}>
          {busy === `${lead.id}:marcar_enviado` ? "Registrando…" : "Marcar enviado"}
        </button>
      )}
      {!isBlockedLead(lead) && (
        <>
          <button type="button" className="btn btn-ghost" disabled={busy !== null}
            onClick={() => runAction(lead, "respondeu")}>Respondeu</button>
          <button type="button" className="btn btn-ghost" disabled={busy !== null}
            onClick={() => runAction(lead, "interessado")}>Interessado</button>
          <button type="button" className="btn btn-ghost" disabled={busy !== null}
            onClick={() => runAction(lead, "nao_quis",
              (lead.refusalCount ?? 0) + 1 >= MAX_REFUSALS
                ? `É a ${MAX_REFUSALS}ª recusa de ${lead.companyName}: ele vai para bloqueados, some do Puxar leads e nunca mais aparece em busca. Confirmar?`
                : `Registrar que ${lead.companyName} não quis? É a recusa ${(lead.refusalCount ?? 0) + 1}/${MAX_REFUSALS}: reativação só após 60 dias.`)}
          >Não quis ({lead.refusalCount ?? 0}/{MAX_REFUSALS})</button>
          {isReactivationEligible(lead, new Date().toISOString()) && (
            <button type="button" className="btn btn-secondary" disabled={busy !== null}
              onClick={() => runAction(lead, "reativar")}>
              {busy === `${lead.id}:reativar` ? "Reativando…" : "Reativar (60 dias)"}
            </button>
          )}
          <button type="button" className="btn btn-ghost" disabled={busy !== null}
            onClick={() => runAction(lead, "nunca_abordar",
              `Colocar ${lead.companyName} em Nunca abordar? Ele nunca volta para lote nem reativação.`)}>Nunca abordar</button>
        </>
      )}
      <button type="button" className="btn btn-ghost" onClick={() => setPreview(renderTemplate(
        "Olá, {{empresa}}! Vi o trabalho de vocês em {{cidade}} e posso mostrar uma forma de captar mais clientes pelo Google e Instagram. Posso te mandar os detalhes?",
        { companyName: lead.companyName, city: lead.city, senderName: person },
      ))}>Ver mensagem</button>
      </span>
    </li>
  );

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Pipeline e Controle de Envio</p>
        <h1>Leads e CRM</h1>
        <p className="lead">Trava para não chamarem o mesmo cliente, envio sempre manual e follow-up em 2 dias.</p>
        <span className="phase-badge">Dados reais do Supabase</span>
      </header>

      {feedback && (
        <p className={feedback.kind === "ok" ? "alert alert-ok" : "alert alert-error"} role="status">{feedback.text}</p>
      )}

      {loading && <p className="note" role="status">Carregando leads reais…</p>}

      {!loading && !configured && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Supabase não conectado neste ambiente</h2>
          <p>Nenhum lead é exibido sem a conexão real. Configure as variáveis NEXT_PUBLIC_SUPABASE_* e recarregue.</p>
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

      {!loading && configured && !error && (
        <>
          <section className="grid" aria-label="Contagens de leads">
            <article className="card"><p className="metric-label">Total</p><p className="metric-value">{leads.length}</p></article>
            <article className="card"><p className="metric-label">Não chamados (frios)</p><p className="metric-value">{notCalled}</p></article>
            <article className="card"><p className="metric-label">Enviados</p><p className="metric-value">{sent}</p></article>
            <article className="card"><p className="metric-label">Mostrando no filtro</p><p className="metric-value">{filtered.length}</p></article>
          </section>

          <section className="card" aria-label="Puxar leads não chamados">
            <h2>Puxar leads não chamados</h2>
            <p>
              Diferente do Buscar: aqui você puxa leads que já estão no CRM e ainda não foram
              chamados, direto para a sua fila de prospecção. Não cria busca nova e não interfere
              no Buscar (até 30 por fonte). Cada um puxa para si, com a própria conta.
            </p>
            <div className="form-grid">
              <fieldset className="field">
                <legend>Quantos leads puxar</legend>
                <span className="actions">
                  {PULL_QUANTITY_PRESETS.map((preset) => (
                    <button key={preset} type="button"
                      className={pullQuantity === preset ? "btn btn-secondary" : "btn btn-ghost"}
                      aria-pressed={pullQuantity === preset}
                      onClick={() => setPullQuantity(preset)}>{preset}</button>
                  ))}
                </span>
                <input type="number" min={1} max={PULL_QUANTITY_MAX} step={1}
                  aria-label={`Outra quantidade, até ${PULL_QUANTITY_MAX}`}
                  value={Number.isNaN(pullQuantity) ? "" : pullQuantity}
                  onChange={(e) => setPullQuantity(e.target.valueAsNumber)} />
              </fieldset>
              <label className="field">Nicho
                <select value={pullNiche} onChange={(e) => setPullNiche(e.target.value)}>
                  <option value={PULL_ALL_NICHES}>Todos (aleatório)</option>
                  {nicheOptions.map(({ niche, available }) => (
                    <option key={niche} value={niche}>{niche} ({available} não chamados)</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="note">
              {pullAvailable} lead(s) não chamado(s) disponível(is)
              {pullNiche === PULL_ALL_NICHES ? " em todos os nichos" : ` em ${pullNiche}`}.
              Se pedir mais do que houver, puxo o que houver e aviso quantos vieram.
              Lead assumido por outra pessoa só é puxado se a reserva vencer: ela dura
              até a meia-noite do dia em que puxou; virou o dia e não chamou, volta
              para a piscina de não chamados. Quem prospectou continua registrado —
              só expira a reserva de quem vai chamar.
            </p>
            <button type="button" className="btn btn-secondary"
              disabled={pulling || busy !== null || pullAvailable === 0}
              onClick={runPull}>
              {pulling ? "Puxando…" : "Puxar leads"}
            </button>
            {pulledQueue.length > 0 && (
              <>
                <h3>Minha fila de prospecção ({pulledQueue.length})</h3>
                <ul className="rows">{pulledQueue.map(renderLeadRow)}</ul>
              </>
            )}
          </section>

          <section className="card">
            <div className="form-grid">
              <label className="field">Buscar
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                  placeholder="Empresa, nicho, cidade, telefone ou e-mail" />
              </label>
              <label className="field">Status
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="todos">Todos ({leads.length})</option>
                  {statusCounts.map(([value, total]) => (
                    <option key={value} value={value}>{STATUS_LABELS[value] ?? value} ({total})</option>
                  ))}
                </select>
              </label>
              <label className="field">Origem
                <select value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="todas">Todas ({leads.length})</option>
                  {sourceCounts.map(([value, total]) => (
                    <option key={value} value={value}>{SOURCE_LABELS[value] ?? value} ({total})</option>
                  ))}
                </select>
              </label>
              <label className="field">Quem está chamando
                <select value={person} onChange={(e) => setPerson(e.target.value)}>
                  <option>Pablo</option><option>Matheus</option>
                </select>
              </label>
            </div>

            {leads.length === 0 ? (
              <p>Nenhum lead no banco ainda. Importe ou aprove um lote para a lista aparecer aqui.</p>
            ) : filtered.length === 0 ? (
              <p>Nenhum lead bate com a busca e os filtros atuais.</p>
            ) : (
              <ul className="rows">{filtered.map(renderLeadRow)}</ul>
            )}
            {preview && <pre className="markdown-preview" aria-label="Prévia da mensagem">{preview}</pre>}
            <p className="note">
              Lista e ações gravadas direto no Supabase. Envio continua manual pelo canal de origem:
              “Marcar enviado” só registra que você chamou, agenda follow-up em 2 dias e enfileira a
              sincronização para a planilha CRM. Assumir registra o usuário logado, para ninguém
              chamar o mesmo cliente sem combinar.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
