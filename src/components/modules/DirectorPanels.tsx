"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button, EmptyState, ErrorState, Field, LoadingState, Modal, SearchInput, Select,
  StatusBadge, Tabs, TextInput, Textarea, Toast, useToast,
} from "@/components/ui";
import { confirmar } from "@/components/ui/confirm";
import {
  errorText, moment, useDirector, waited, type DeskView,
} from "@/lib/client/director";
import {
  EVENT_LABELS, filterOfState, ORDER_STATE_LABELS, replayAt, TASK_STATE_LABELS,
  type AgentState, type Order, type Routine, type StateFilter, type TaskState,
  type WaitingItem,
} from "@/lib/domain/director";
import { CreateBox } from "./shared";

type Tone = "ok" | "warn" | "danger" | "neutral" | "info";
const stateTone = (state: string): Tone =>
  state === "erro" ? "danger"
    : ["aprovacao", "falta_info", "precisa"].includes(state) ? "warn"
      : ["pronta", "concluida", "concluido"].includes(state) ? "ok"
        : ["executando", "conferindo", "planejando", "construindo", "pesquisando",
          "processando", "pensando"].includes(state) ? "info" : "neutral";
const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
type Act = (body: Record<string, unknown>) => Promise<{ warning?: string | null; id?: string }>;

/* ---------------------------------------------------------------- decidir */
/** Entrega na versão exata: aprovar, pedir ajuste, recusar ou editar. */
function DecisionModal({ item, act, busy, onClose, onDone }: {
  item: WaitingItem; act: Act; busy: boolean;
  onClose: () => void; onDone: (text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(item.text);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function run(body: Record<string, unknown>, done: string) {
    setError(null);
    try {
      const reply = await act(body);
      onDone(reply.warning || done);
    } catch (e) { setError(errorText(e)); }
  }
  const decide = (approved: boolean, done: string) => run({
    action: "decidir", taskId: item.id, version: item.version, approved,
    reason: approved ? "" : reason }, done);

  if (item.kind === "informacao") {
    return (
      <Modal open title="O Diretor precisa de você" onClose={onClose} busy={busy} error={error}
        footer={(
          <Button loading={busy} disabled={!reason.trim()} onClick={() => void run({
            action: "completar", orderId: item.id, text: reason }, "Informação enviada.")}>
            Enviar
          </Button>
        )}>
        <p><strong>{item.orderTitle}</strong></p>
        <ul>{item.missing.map((entry) => <li key={entry}>{entry}</li>)}</ul>
        <Field label="Sua resposta">
          <Textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    );
  }
  return (
    <Modal open wide title={item.title} onClose={onClose} busy={busy} error={error}
      footer={editing ? (
        <>
          <Button variant="ghost" disabled={busy} onClick={() => {
            setEditing(false); setText(item.text); }}>Cancelar</Button>
          <Button loading={busy} onClick={() => void run(
            { action: "editar", taskId: item.id, text },
            "Nova versão salva. Ela precisa de aprovação.")}>Salvar versão</Button>
        </>
      ) : (
        <>
          <Button variant="danger" loading={busy} onClick={async () => {
            if (!reason.trim() && !await confirmar("Recusar e encerrar esta entrega?")) return;
            await decide(false, reason.trim() ? "Devolvida para ajuste." : "Entrega recusada.");
          }}>{reason.trim() ? "Pedir ajuste" : "Recusar"}</Button>
          <Button variant="secondary" disabled={busy}
            onClick={() => setEditing(true)}>Editar</Button>
          <Button loading={busy}
            onClick={() => void decide(true, "Entrega aprovada.")}>Aprovar</Button>
        </>
      )}>
      <p className="note">
        {item.role} · versão {item.version} · esperando há {waited(item.since)}
      </p>
      {editing ? (
        <Field label="Entrega">
          <Textarea rows={14} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
      ) : (
        <>
          <div className="desk-delivery">{item.text}</div>
          <Field label="O que ajustar">
            <Textarea rows={2} value={reason} maxLength={400}
              onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
    </Modal>
  );
}

/** Esperando o sócio: mesma fila em Aprovações, Tarefas e City. */
export function WaitingPanel({ title = "Esperando você" }: { title?: string }) {
  const { desk, busy, act } = useDirector();
  const [openId, setOpenId] = useState("");
  const [sector, setSector] = useState("");
  const { toast, showToast } = useToast();
  const linked = useRef(false);
  useEffect(() => {
    if (!desk || linked.current) return;
    linked.current = true;
    const id = new URLSearchParams(window.location.search).get("item");
    if (!id) return;
    // Sem cancelar na limpeza: só roda uma vez, logo que a mesa chega.
    setTimeout(() => {
      if (desk.waiting.some((item) => item.id === id)) setOpenId(id);
      else showToast("Este item já foi resolvido.");
    }, 0);
  }, [desk, showToast]);

  // Sem mesa (outro papel ou sem conexão) a tela segue como sempre foi.
  if (!desk?.waiting.length) return <Toast message={toast?.message ?? null} tone={toast?.tone} />;
  const sectors = [...new Set(desk.waiting.map((item) => item.sector))];
  const open = desk.waiting.find((item) => item.id === openId);
  return (
    <section className="card" aria-label={title}>
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      <div className="card-head">
        <h2>{title}</h2><StatusBadge tone="warn">{desk.waiting.length}</StatusBadge>
      </div>
      {sectors.length > 1 && (
        <Select aria-label="Filtrar por setor" value={sector}
          onChange={(e) => setSector(e.target.value)}>
          <option value="">Todos os setores</option>
          {sectors.map((name) => <option key={name}>{name}</option>)}
        </Select>
      )}
      <ul className="rows">
        {desk.waiting.filter((item) => !sector || item.sector === sector).map((item) => (
          <li className="row" key={item.id}>
            <span><strong>{item.title}</strong><br />
              <small>{item.sector} · há {waited(item.since)}</small></span>
            <span className="actions">
              <Button size="sm" onClick={() => setOpenId(item.id)}>
                {item.kind === "informacao" ? "Responder" : "Decidir"}</Button>
            </span>
          </li>
        ))}
      </ul>
      {open && (
        <DecisionModal key={`${open.id}:${open.version}`} item={open} act={act} busy={busy}
          onClose={() => setOpenId("")}
          onDone={(text) => { setOpenId(""); showToast(text); }} />
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- diretor */
const FILTERS: [StateFilter, string][] = [
  ["todos", "Todos"], ["trabalhando", "Trabalhando"], ["aguardando", "Aguardando"],
  ["precisa", "Precisa de você"], ["concluido", "Concluídos"], ["fora", "Sem tarefa"],
];
const BOARD: [string, TaskState[]][] = [
  ["A fazer", ["fila"]], ["Fazendo", ["executando"]],
  ["Em conferência", ["conferencia", "conferindo"]], ["Aguardando você", ["aprovacao"]],
  ["Com erro", ["erro"]], ["Concluída", ["pronta"]],
];
const CLOSED = ["concluida", "cancelada"];

function TeamList({ desk }: { desk: DeskView }) {
  const [filter, setFilter] = useState<StateFilter>("todos");
  const [roleId, setRoleId] = useState("");
  const people: { id: string; name: string; state: AgentState; label: string; task: string; external: boolean }[] = [
    ...desk.agents.map((agent) => ({ id: agent.roleId, name: agent.name, state: agent.state,
      label: agent.label, task: agent.task, external: false })),
    ...desk.sessions.map((session) => ({ id: session.id, name: session.tool,
      state: session.state, label: session.label, task: session.title, external: true })),
  ];
  const count = (id: StateFilter) => id === "todos" ? people.length
    : people.filter((person) => filterOfState(person.state) === id).length;
  const role = desk.roles.find((entry) => entry.id === roleId);
  const status = desk.agents.find((entry) => entry.roleId === roleId);
  return (
    <section className="card">
      <h2 className="section-title">Equipe</h2>
      <Tabs label="Estado da equipe" value={filter} onChange={setFilter}
        tabs={FILTERS.map(([id, label]) => ({ id, label, count: count(id) }))} />
      <ul className="desk-team">
        {people.filter((person) => filter === "todos" || filterOfState(person.state) === filter)
          .map((person) => (
            <li key={person.id}>
              <button type="button" disabled={person.external}
                onClick={() => setRoleId(person.id)}>
                <strong>{person.name}</strong>
                <StatusBadge tone={stateTone(person.state)}>{person.label}</StatusBadge>
                {person.task && <small>{person.task}</small>}
              </button>
            </li>
          ))}
      </ul>
      <Modal open={Boolean(role)} title={role?.name ?? ""} onClose={() => setRoleId("")}
        footer={role && <Link className="btn btn-secondary" href={role.href}>Abrir onde trabalha</Link>}>
        {role && (
          <dl className="desk-facts">
            <dt>Setor</dt><dd>{role.sector}</dd>
            <dt>Agora</dt><dd>{status?.label}{status?.task ? `: ${status.task}` : ""}</dd>
            <dt>Faz</dt><dd>{role.does}</dd>
            <dt>Entrega</dt><dd>{role.output}</dd>
            <dt>Nunca faz sozinho</dt><dd>{role.never}</dd>
          </dl>
        )}
      </Modal>
    </section>
  );
}

export function DirectorPanel() {
  const { desk, error, busy, load, act } = useDirector();
  const { toast, showToast } = useToast();
  const [box, setBox] = useState(false);
  const [boxError, setBoxError] = useState<string | null>(null);
  const [form, setForm] = useState({ text: "", clientId: "", dueOn: "", test: false });
  const [orderId, setOrderId] = useState("");
  const [waitingId, setWaitingId] = useState("");

  if (!desk) {
    return error ? <ErrorState text={error} onRetry={() => void load()} /> : <LoadingState />;
  }
  const open = desk.orders.filter((order) => !CLOSED.includes(order.state));
  const closed = desk.orders.filter((order) => CLOSED.includes(order.state)).reverse();
  const order = desk.orders.find((entry) => entry.id === orderId);
  const waiting = desk.waiting.find((item) => item.id === waitingId);
  const cards = open.flatMap((entry) => entry.tasks.map((task) => ({ order: entry, task })));
  const roleOf = (id: string) => desk.roles.find((role) => role.id === id);

  async function run(body: Record<string, unknown>, done: string) {
    try { await act(body); if (done) showToast(done); }
    catch (e) { showToast(errorText(e), "error"); }
  }
  async function create() {
    setBoxError(null);
    try {
      await act({ action: "criar", ...form });
      setBox(false);
      setForm({ text: "", clientId: "", dueOn: "", test: false });
      showToast("Ordem entregue ao Diretor.");
    } catch (e) { setBoxError(errorText(e)); }
  }
  const orderRow = (entry: Order, index: number, list: Order[], sortable: boolean) => (
    <li className="row" key={entry.id}>
      <span><strong>{entry.title}</strong>{" "}
        <StatusBadge tone={stateTone(entry.state)}>{ORDER_STATE_LABELS[entry.state]}</StatusBadge>
        <br /><small>{[entry.clientName, entry.dueOn && `prazo ${entry.dueOn.split("-").reverse().join("/")}`,
          `há ${waited(entry.updatedAt)}`].filter(Boolean).join(" · ")}</small></span>
      <span className="actions">
        {sortable && (
          <>
            <Button size="sm" variant="ghost" disabled={busy || index === 0}
              aria-label={`Subir ${entry.title}`} onClick={() => void run(
                { action: "mover", orderId: entry.id, direction: -1 }, "")}>Subir</Button>
            <Button size="sm" variant="ghost" disabled={busy || index === list.length - 1}
              aria-label={`Descer ${entry.title}`} onClick={() => void run(
                { action: "mover", orderId: entry.id, direction: 1 }, "")}>Descer</Button>
          </>
        )}
        <Button size="sm" variant="secondary" onClick={() => setOrderId(entry.id)}>Abrir</Button>
      </span>
    </li>
  );

  return (
    <>
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <div className="actions">
        <Button onClick={() => { setBoxError(null); setBox(true); }}>Nova ordem</Button>
      </div>

      {desk.waiting.length > 0 && (
        <section className="card" aria-label="Esperando você">
          <h2 className="section-title">Esperando você</h2>
          <ul className="rows">
            {desk.waiting.map((item) => (
              <li className="row" key={item.id}>
                <span><strong>{item.title}</strong><br />
                  <small>{item.sector} · há {waited(item.since)}</small></span>
                <span className="actions"><Button size="sm"
                  onClick={() => setWaitingId(item.id)}>
                  {item.kind === "informacao" ? "Responder" : "Decidir"}</Button></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {open.length === 0
        ? <EmptyState title="Nenhuma ordem aberta" />
        : (
          <>
            <section className="card">
              <h2 className="section-title">Ordens por prioridade</h2>
              <ul className="rows">
                {open.map((entry, index) => orderRow(entry, index, open, true))}
              </ul>
            </section>
            {cards.length > 0 && (
              <section className="desk-board" aria-label="Quadro de tarefas">
                {BOARD.map(([label, states]) => {
                  const column = cards.filter(({ task }) => states.includes(task.state));
                  return column.length > 0 && (
                    <div key={label} className="desk-column">
                      <h3>{label} <span className="tab-count">{column.length}</span></h3>
                      {column.map(({ order: owner, task }) => (
                        <button type="button" key={task.id} className="desk-card"
                          onClick={() => task.state === "aprovacao"
                            ? setWaitingId(task.id) : setOrderId(owner.id)}>
                          <strong>{task.title}</strong>
                          <small>{roleOf(task.roleId)?.sector} · {roleOf(task.roleId)?.name}</small>
                          <small>há {waited(task.updatedAt)}</small>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </section>
            )}
          </>
        )}

      <TeamList desk={desk} />

      {closed.length > 0 && (
        <details className="acc-card">
          <summary className="acc-summary"><span className="acc-title">Encerradas</span></summary>
          <div className="acc-body">
            <ul className="rows">
              {closed.map((entry, index) => orderRow(entry, index, closed, false))}
            </ul>
          </div>
        </details>
      )}

      {waiting && (
        <DecisionModal key={`${waiting.id}:${waiting.version}`} item={waiting} act={act}
          busy={busy} onClose={() => setWaitingId("")}
          onDone={(text) => { setWaitingId(""); showToast(text); }} />
      )}

      <Modal open={Boolean(order)} wide title={order?.title ?? ""} busy={busy}
        onClose={() => setOrderId("")} footer={order && (
          <>
            {order.test && (
              <Button variant="danger" loading={busy} onClick={async () => {
                if (!await confirmar("Apagar esta ordem de teste?")) return;
                setOrderId("");
                await run({ action: "apagar-teste", orderId: order.id }, "Teste apagado.");
              }}>Apagar teste</Button>
            )}
            {!CLOSED.includes(order.state) && (
              <Button variant="ghost" loading={busy} onClick={async () => {
                if (!await confirmar("Cancelar esta ordem?")) return;
                await run({ action: "cancelar", orderId: order.id }, "Ordem cancelada.");
              }}>Cancelar ordem</Button>
            )}
            {order.state === "erro" && (
              <Button loading={busy} onClick={() => void run(
                { action: "repetir", orderId: order.id }, "Tentando de novo.")}>
                Tentar de novo</Button>
            )}
          </>
        )}>
        {order && (
          <>
            <p className="desk-delivery">{order.text}</p>
            {order.error && <p className="alert alert-error" role="alert">{order.error}</p>}
            {order.missing.length > 0 && (
              <ul>{order.missing.map((entry) => <li key={entry}>{entry}</li>)}</ul>
            )}
            {order.tasks.map((task) => (
              <details key={task.id} className="acc-card acc-inline">
                <summary className="acc-summary">
                  <span className="acc-summary-main"><span className="acc-title">{task.title}</span>
                    <span className="acc-hint">{roleOf(task.roleId)?.name}</span></span>
                  <StatusBadge tone={stateTone(task.state)}>{TASK_STATE_LABELS[task.state]}</StatusBadge>
                </summary>
                <div className="acc-body">
                  <p>Pronto quando: {task.criterion}</p>
                  {task.review && <p className="alert alert-warn">{task.review}</p>}
                  {task.result && <div className="desk-delivery">{task.result}</div>}
                  {task.decisions.map((decision) => (
                    <p key={`${decision.version}-${decision.at}`}>
                      {decision.approved ? "Aprovada" : "Recusada"} por {decision.by}, versão{" "}
                      {decision.version}, {moment(decision.at)}
                      {decision.reason && `: ${decision.reason}`}
                    </p>
                  ))}
                </div>
              </details>
            ))}
          </>
        )}
      </Modal>

      <CreateBox open={box} title="Nova ordem" submitLabel="Entregar ao Diretor"
        onSubmit={() => void create()} onClose={() => setBox(false)} busy={busy} error={boxError}>
        <Field label="O que você precisa">
          <Textarea rows={6} maxLength={4000} value={form.text}
            onChange={(e) => setForm({ ...form, text: e.target.value })} />
        </Field>
        <div className="form-grid">
          <Field label="Cliente">
            <Select value={form.clientId}
              onChange={(e) => setForm({ ...form, clientId: e.target.value })}>
              <option value="">Sem cliente</option>
              {desk.clients.map((entry) => (
                <option key={entry.id} value={entry.id}>{entry.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Prazo">
            <TextInput type="date" value={form.dueOn}
              onChange={(e) => setForm({ ...form, dueOn: e.target.value })} />
          </Field>
        </div>
        <label className="check-inline">
          <input type="checkbox" checked={form.test}
            onChange={(e) => setForm({ ...form, test: e.target.checked })} /> É só um teste
        </label>
      </CreateBox>
    </>
  );
}

/* ---------------------------------------------------------------- rotinas */
const EMPTY_ROUTINE = { id: "", name: "", text: "", roleId: "copywriter",
  cadence: "diaria", weekday: 1 };

export function RoutinesPanel() {
  const { desk, error, busy, load, act } = useDirector();
  const { toast, showToast } = useToast();
  const [form, setForm] = useState<typeof EMPTY_ROUTINE | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [openId, setOpenId] = useState("");
  if (!desk) {
    return error ? <ErrorState text={error} onRetry={() => void load()} /> : <LoadingState />;
  }
  const routine = desk.routines.find((entry) => entry.id === openId);
  async function run(body: Record<string, unknown>, done: string) {
    try { await act(body); showToast(done); } catch (e) { showToast(errorText(e), "error"); }
  }
  async function save() {
    setFormError(null);
    try { await act({ action: "salvar-rotina", ...form }); setForm(null); showToast("Rotina salva."); }
    catch (e) { setFormError(errorText(e)); }
  }
  const schedule = (entry: Routine) => entry.cadence === "diaria"
    ? "todo dia às 8h" : `toda ${WEEKDAYS[entry.weekday]} às 8h`;
  return (
    <>
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      <div className="actions">
        <Button onClick={() => { setFormError(null); setForm(EMPTY_ROUTINE); }}>Nova rotina</Button>
      </div>
      {desk.routines.length === 0 ? <EmptyState title="Nenhuma rotina" /> : (
        <section className="card"><ul className="rows">
          {desk.routines.map((entry) => (
            <li className="row" key={entry.id}>
              <span><strong>{entry.name}</strong>{" "}
                <StatusBadge tone={entry.on ? "ok" : entry.pausedReason ? "danger" : "neutral"}>
                  {entry.on ? "Ligada" : entry.pausedReason ? "Parou" : "Desligada"}</StatusBadge>
                <br /><small>{desk.roles.find((role) => role.id === entry.roleId)?.sector}
                  {" · "}{schedule(entry)}</small></span>
              <span className="actions">
                <Button size="sm" variant="secondary" onClick={() => setOpenId(entry.id)}>Abrir</Button>
              </span>
            </li>
          ))}
        </ul></section>
      )}
      <Modal open={Boolean(routine)} title={routine?.name ?? ""} busy={busy}
        onClose={() => setOpenId("")} footer={routine && (
          <>
            {!routine.on && (
              <Button variant="danger" disabled={busy} onClick={async () => {
                if (!await confirmar(`Apagar a rotina "${routine.name}"?`)) return;
                setOpenId("");
                await run({ action: "apagar-rotina", id: routine.id }, "Rotina apagada.");
              }}>Apagar</Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => {
              setOpenId(""); setFormError(null);
              setForm({ id: routine.id, name: routine.name, text: routine.text,
                roleId: routine.roleId, cadence: routine.cadence, weekday: routine.weekday });
            }}>Editar</Button>
            {!routine.checked && (
              <Button loading={busy} onClick={() => void run(
                { action: "rodar-rotina", id: routine.id }, "Primeira entrega em preparo.")}>
                Gerar primeira entrega</Button>
            )}
            {(routine.checked || routine.on) && (
              <Button loading={busy} onClick={() => void run(
                { action: "ligar-rotina", id: routine.id, on: !routine.on },
                routine.on ? "Rotina desligada." : "Rotina ligada.")}>
                {routine.on ? "Desligar" : "Ligar"}</Button>
            )}
          </>
        )}>
        {routine && (
          <>
            <p className="desk-delivery">{routine.text}</p>
            {routine.pausedReason && <p className="alert alert-error">{routine.pausedReason}</p>}
            <p>Aprovação em <Link href="/aprovacoes">Aprovações</Link>, {schedule(routine)}.</p>
            {routine.runs.length > 0 && (
              <ul className="rows">{routine.runs.map((entry) => (
                <li className="row" key={entry.orderId}>
                  <span>{moment(entry.at)}{entry.note && <><br /><small>{entry.note}</small></>}</span>
                  <StatusBadge tone={entry.ok ? "ok" : "danger"}>
                    {entry.ok ? "Rodou" : "Falhou"}</StatusBadge>
                </li>
              ))}</ul>
            )}
          </>
        )}
      </Modal>
      <CreateBox open={form !== null} title={form?.id ? "Editar rotina" : "Nova rotina"}
        submitLabel="Salvar" onSubmit={() => void save()} onClose={() => setForm(null)}
        busy={busy} error={formError}>
        {form && (
          <>
            <Field label="Nome"><TextInput value={form.name} maxLength={80}
              onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="O que entregar"><Textarea rows={5} value={form.text}
              onChange={(e) => setForm({ ...form, text: e.target.value })} /></Field>
            <div className="form-grid">
              <Field label="Responsável">
                <Select value={form.roleId}
                  onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                  {desk.roles.filter((role) => role.id !== "diretor").map((role) => (
                    <option key={role.id} value={role.id}>{role.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Quando">
                <Select value={form.cadence}
                  onChange={(e) => setForm({ ...form, cadence: e.target.value })}>
                  <option value="diaria">Todo dia</option>
                  <option value="semanal">Uma vez por semana</option>
                </Select>
              </Field>
              {form.cadence === "semanal" && (
                <Field label="Dia">
                  <Select value={form.weekday}
                    onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}>
                    {WEEKDAYS.map((day, index) => <option key={day} value={index}>{day}</option>)}
                  </Select>
                </Field>
              )}
            </div>
          </>
        )}
      </CreateBox>
    </>
  );
}

/* ---------------------------------------------------------------- linha do tempo */
export function TimelinePanel() {
  const { desk, error, load } = useDirector();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [sector, setSector] = useState("");
  const [hours, setHours] = useState(24);
  const [step, setStep] = useState<number | null>(null);
  const [now] = useState(() => Date.now());

  const entries = useMemo(() => {
    if (!desk) return [];
    const since = new Date(now - hours * 3_600_000).toISOString();
    const roles = new Map(desk.roles.map((role) => [role.id, role]));
    return [
      ...desk.events.map((event) => ({ id: event.id, at: event.at, kind: event.kind as string,
        label: EVENT_LABELS[event.kind], title: event.title,
        who: roles.get(event.roleId)?.name ?? "", sector: roles.get(event.roleId)?.sector ?? "" })),
      ...desk.payments.map((payment) => ({ id: payment.id, at: payment.at, kind: "pagamento",
        label: "Pagamento recebido", title: payment.amount.toLocaleString("pt-BR",
          { style: "currency", currency: payment.currency }), who: "Financeiro", sector: "Financeiro" })),
    ].filter((entry) => entry.at >= since && (!kind || entry.kind === kind)
      && (!sector || entry.sector === sector)
      && (!search.trim() || `${entry.title} ${entry.who}`.toLowerCase()
        .includes(search.trim().toLowerCase())))
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [desk, hours, kind, sector, search, now]);

  if (!desk) {
    return error ? <ErrorState text={error} onRetry={() => void load()} /> : <LoadingState />;
  }
  const past = [...desk.events].reverse();
  const at = step === null ? null : past[Math.min(step, past.length - 1)];
  const states = at ? replayAt(desk.events, at.at) : null;
  return (
    <>
      <div className="filter-bar" role="search">
        <SearchInput label="Buscar na linha do tempo" placeholder="Buscar tarefa"
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Período" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          <option value={6}>Últimas 6 horas</option><option value={24}>Último dia</option>
          <option value={168}>Últimos 7 dias</option>
        </Select>
        <Select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Tudo</option>
          {Object.entries(EVENT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          <option value="pagamento">Pagamento recebido</option>
        </Select>
        <Select aria-label="Setor" value={sector} onChange={(e) => setSector(e.target.value)}>
          <option value="">Todos os setores</option>
          {[...new Set([...desk.roles.map((role) => role.sector), "Financeiro"])]
            .map((name) => <option key={name}>{name}</option>)}
        </Select>
      </div>
      {past.length > 1 && (
        <section className="card">
          <h2 className="section-title">Rever</h2>
          <input type="range" className="desk-range" min={0} max={past.length - 1}
            value={step ?? past.length - 1} aria-label="Momento"
            onChange={(e) => setStep(Number(e.target.value))} />
          {at && states && (
            <>
              <p><strong>{moment(at.at)}</strong> {EVENT_LABELS[at.kind]}: {at.title}</p>
              <ul className="desk-team">
                {desk.roles.filter((role) => states.has(role.id as never)).map((role) => (
                  <li key={role.id}><div><strong>{role.name}</strong>
                    <small>{EVENT_LABELS[states.get(role.id as never)!]}</small></div></li>
                ))}
              </ul>
              <Button size="sm" variant="ghost" onClick={() => setStep(null)}>Voltar para agora</Button>
            </>
          )}
        </section>
      )}
      {entries.length === 0 ? <EmptyState title="Nada aconteceu neste período" /> : (
        <section className="card"><ul className="rows">
          {entries.slice(0, 200).map((entry) => (
            <li className="row" key={entry.id}>
              <span><strong>{entry.title}</strong><br />
                <small>{entry.who} · {moment(entry.at)}</small></span>
              <StatusBadge tone={entry.kind === "erro" ? "danger"
                : entry.kind === "concluida" || entry.kind === "pagamento" ? "ok" : "neutral"}>
                {entry.label}</StatusBadge>
            </li>
          ))}
        </ul></section>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- resumo */
/** O que aconteceu desde a última visita; cada linha abre o lugar certo. */
export function AwaySummary() {
  const { desk, act } = useDirector();
  const [hidden, setHidden] = useState(false);
  const { partner } = desk ?? {};
  if (!desk || !partner || hidden) return null;
  const paid = desk.payments.filter((payment) => payment.at > desk.seenAt).length;
  const lines = [
    { label: "Esperando sua decisão", value: desk.summary.waiting, href: "/aprovacoes" },
    { label: "Tarefas concluídas", value: desk.summary.done, href: "/tarefas?aba=linha" },
    { label: "Pagamentos recebidos", value: paid, href: "/financeiro" },
    { label: "Tarefas com erro", value: desk.summary.errors, href: "/tarefas?aba=diretor" },
  ].filter((line) => line.value > 0);
  return (
    <section className="card" aria-label="Enquanto você estava fora">
      <div className="card-head">
        <h2>Enquanto você estava fora</h2>
        {lines.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => {
            setHidden(true); void act({ action: "visto" }).catch(() => undefined);
          }}>Já vi</Button>
        )}
      </div>
      {lines.length === 0 ? <p>Nada novo desde a última vez.</p> : (
        <ul className="rows">{lines.map((line) => (
          <li className="row" key={line.label}>
            <Link href={line.href}>{line.label}</Link><strong>{line.value}</strong>
          </li>
        ))}</ul>
      )}
    </section>
  );
}
