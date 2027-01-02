import { AGENT_ROLES, agentRole, type RoleId, type WorkGesture } from "./agent-roles.ts";
import { looksLikeSecret } from "./master-brain.ts";

/**
 * Mesa do Diretor: ordem, tarefas por setor, conferência, aprovação da
 * versão exata e rotinas. É a única fonte de estado dos funcionários:
 * City, quadro, aprovações, resumo e avisos leem daqui.
 */
export type TaskState =
  | "fila" | "executando" | "conferencia" | "conferindo" | "aprovacao"
  | "pronta" | "recusada" | "erro" | "cancelada";
export type OrderState =
  | "planejar" | "planejando" | "falta_info" | "andamento" | "aprovacao"
  | "concluida" | "erro" | "cancelada";

export interface Decision {
  version: number; by: string; at: string;
  approved: boolean; reason: string; text: string;
}
export interface AgentTask {
  id: string; roleId: RoleId; title: string; input: string; criterion: string;
  state: TaskState; final: boolean; result: string; version: number;
  attempts: number; review: string; decisions: Decision[];
  /** Posse da execução: passou do prazo sem resposta, ficou sem sinal. */
  lease: string; leaseUntil: string; updatedAt: string;
}
export interface Order {
  id: string; text: string; title: string; clientId: string; clientName: string;
  dueOn: string; test: boolean; routineId: string;
  state: OrderState; missing: string[]; error: string; attempts: number;
  lease: string; leaseUntil: string; createdAt: string; updatedAt: string;
  tasks: AgentTask[];
}
export type EventKind =
  | "criada" | "iniciada" | "conferida" | "devolvida" | "aguardando"
  | "aprovada" | "recusada" | "concluida" | "erro" | "rotina";
export interface WorkEvent {
  id: string; at: string; kind: EventKind; orderId: string; taskId: string;
  roleId: RoleId; title: string; by: string;
}
export interface RoutineRun { at: string; orderId: string; ok: boolean; note: string }
export interface Routine {
  id: string; name: string; text: string; roleId: RoleId;
  cadence: "diaria" | "semanal"; weekday: number;
  on: boolean; checked: boolean; failures: number; pausedReason: string;
  lastRunOn: string; runs: RoutineRun[]; createdAt: string;
}
export interface WorkDesk {
  orders: Order[]; routines: Routine[]; events: WorkEvent[];
  sessions: AgentSession[]; seenAt: string;
}

export const emptyDesk = (): WorkDesk =>
  ({ orders: [], routines: [], events: [], sessions: [], seenAt: "" });

export const MAX_ATTEMPTS = 3;
export const LEASE_SECONDS = 90;
export const ROUTINE_FAILURE_LIMIT = 3;
export const EVENT_RETENTION_DAYS = 7;
const MAX_ORDERS = 60;
const MAX_TASKS = 6;
const OPEN_ORDERS: OrderState[] =
  ["planejar", "planejando", "falta_info", "andamento", "aprovacao", "erro"];

export const TASK_STATE_LABELS: Record<TaskState, string> = {
  fila: "A fazer", executando: "Fazendo", conferencia: "Em conferência",
  conferindo: "Em conferência", aprovacao: "Aguardando você", pronta: "Concluída",
  recusada: "Recusada", erro: "Com erro", cancelada: "Cancelada",
};
export const ORDER_STATE_LABELS: Record<OrderState, string> = {
  planejar: "Na fila do Diretor", planejando: "Diretor dividindo", falta_info: "Falta informação",
  andamento: "Em andamento", aprovacao: "Aguardando você", concluida: "Concluída",
  erro: "Com erro", cancelada: "Cancelada",
};
export const EVENT_LABELS: Record<EventKind, string> = {
  criada: "Tarefa criada", iniciada: "Começou", conferida: "Conferida pelo supervisor",
  devolvida: "Devolvida para corrigir", aguardando: "Aguardando aprovação",
  aprovada: "Aprovada", recusada: "Recusada", concluida: "Concluída", erro: "Erro",
  rotina: "Rotina",
};

const expired = (until: string, now: number) => !until || Date.parse(until) <= now;
const leaseEnd = (now: number) => new Date(now + LEASE_SECONDS * 1000).toISOString();
const short = (text: string, max = 80) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

export function addEvent(
  desk: WorkDesk, event: Omit<WorkEvent, "id" | "at">, now = Date.now(),
) {
  const limit = now - EVENT_RETENTION_DAYS * 86_400_000;
  desk.events = [{ ...event, id: crypto.randomUUID(), at: new Date(now).toISOString() },
    ...desk.events].filter((entry) => Date.parse(entry.at) >= limit).slice(0, 500);
}
const note = (
  desk: WorkDesk, order: Order, task: AgentTask | null, kind: EventKind,
  by: string, now: number,
) => addEvent(desk, {
  kind, by, orderId: order.id, taskId: task?.id ?? "",
  roleId: task?.roleId ?? "diretor", title: task?.title ?? order.title,
}, now);

/* ---------------------------------------------------------------- ordem */
export interface OrderInput {
  text: string; clientId?: string; clientName?: string; dueOn?: string;
  test?: boolean; routineId?: string;
}

export function orderIssue(text: string): string | null {
  if (text.trim().length < 8) return "Escreva o que você precisa.";
  if (text.length > 4000) return "Ordem com até 4000 letras.";
  if (looksLikeSecret(text)) return "Isto parece uma senha ou chave. Nada foi salvo.";
  return null;
}

export function createOrder(
  desk: WorkDesk, input: OrderInput, by: string, now = Date.now(),
): Order {
  const issue = orderIssue(input.text);
  if (issue) throw new Error(issue);
  const at = new Date(now).toISOString();
  const order: Order = {
    id: crypto.randomUUID(), text: input.text.trim(),
    title: `${input.test ? "TESTE: " : ""}${short(input.text, 70)}`,
    clientId: input.clientId ?? "", clientName: input.clientName ?? "",
    dueOn: input.dueOn ?? "", test: Boolean(input.test), routineId: input.routineId ?? "",
    state: "planejar", missing: [], error: "", attempts: 0,
    lease: "", leaseUntil: "", createdAt: at, updatedAt: at, tasks: [],
  };
  const closed = desk.orders.filter((entry) => !OPEN_ORDERS.includes(entry.state));
  if (desk.orders.length >= MAX_ORDERS) {
    const oldest = closed.at(-1);
    if (!oldest) throw new Error("Muitas ordens abertas. Conclua ou cancele uma antes.");
    desk.orders = desk.orders.filter((entry) => entry !== oldest);
  }
  desk.orders.push(order);
  note(desk, order, null, "criada", by, now);
  return order;
}

const findOrder = (desk: WorkDesk, id: string): Order => {
  const order = desk.orders.find((entry) => entry.id === id);
  if (!order) throw new Error("Ordem não encontrada.");
  return order;
};
export function findTask(desk: WorkDesk, id: string): { order: Order; task: AgentTask } {
  for (const order of desk.orders) {
    const task = order.tasks.find((entry) => entry.id === id);
    if (task) return { order, task };
  }
  throw new Error("Tarefa não encontrada.");
}

/** Sobe ou desce a ordem; a fila real segue esta sequência. */
export function moveOrder(desk: WorkDesk, id: string, direction: -1 | 1) {
  const open = desk.orders.filter((order) => OPEN_ORDERS.includes(order.state));
  const from = open.findIndex((order) => order.id === id);
  const other = open[from + direction];
  if (from < 0 || !other) return;
  const a = desk.orders.indexOf(open[from]);
  const b = desk.orders.indexOf(other);
  [desk.orders[a], desk.orders[b]] = [desk.orders[b], desk.orders[a]];
}

export function cancelOrder(desk: WorkDesk, id: string, by: string, now = Date.now()) {
  const order = findOrder(desk, id);
  if (!OPEN_ORDERS.includes(order.state)) throw new Error("Esta ordem já terminou.");
  order.state = "cancelada";
  order.lease = "";
  for (const task of order.tasks) {
    if (task.state !== "pronta" && task.state !== "recusada") task.state = "cancelada";
    task.lease = "";
  }
  order.updatedAt = new Date(now).toISOString();
  note(desk, order, null, "recusada", by, now);
}

/** Apaga só ordem de teste, com os registros dela. */
export function removeTestOrder(desk: WorkDesk, id: string) {
  const order = findOrder(desk, id);
  if (!order.test) throw new Error("Só ordem de teste pode ser apagada.");
  desk.orders = desk.orders.filter((entry) => entry.id !== id);
  desk.events = desk.events.filter((event) => event.orderId !== id);
}

export function answerMissing(desk: WorkDesk, id: string, text: string, now = Date.now()) {
  const order = findOrder(desk, id);
  if (order.state !== "falta_info") throw new Error("Esta ordem não espera informação.");
  const issue = text.trim() ? (looksLikeSecret(text) ? orderIssue(text) : null)
    : "Escreva a informação que falta.";
  if (issue) throw new Error(issue);
  order.text = `${order.text}\n\nInformação do sócio: ${text.trim()}`.slice(0, 8000);
  Object.assign(order, { state: "planejar", missing: [], attempts: 0,
    updatedAt: new Date(now).toISOString() });
}

export function retryOrder(desk: WorkDesk, id: string, now = Date.now()) {
  const order = findOrder(desk, id);
  if (order.state !== "erro") throw new Error("Esta ordem não está com erro.");
  order.error = "";
  order.attempts = 0;
  const failed = order.tasks.filter((task) => task.state === "erro");
  for (const task of failed) { task.state = "fila"; task.attempts = 0; }
  order.state = order.tasks.length ? "andamento" : "planejar";
  order.updatedAt = new Date(now).toISOString();
}

/* ---------------------------------------------------------------- execução */
export type Step =
  | { kind: "planejar"; orderId: string; lease: string }
  | { kind: "executar" | "conferir"; orderId: string; taskId: string; lease: string };

function releaseLost(desk: WorkDesk, now: number) {
  for (const order of desk.orders) {
    if (order.state === "planejando" && expired(order.leaseUntil, now)) {
      order.state = "planejar";
    }
    for (const task of order.tasks) {
      if (!expired(task.leaseUntil, now)) continue;
      if (task.state === "executando") task.state = "fila";
      if (task.state === "conferindo") task.state = "conferencia";
    }
  }
}

/**
 * Reserva o próximo passo na ordem da fila. Tarefa só começa quando a
 * anterior da mesma ordem está pronta, porque usa o resultado dela.
 */
export function claimNextStep(
  desk: WorkDesk, orderId = "", now = Date.now(),
): Step | null {
  releaseLost(desk, now);
  const lease = crypto.randomUUID();
  const until = leaseEnd(now);
  for (const order of desk.orders) {
    if (orderId && order.id !== orderId) continue;
    if (order.state === "planejar") {
      Object.assign(order, { state: "planejando", lease, leaseUntil: until,
        attempts: order.attempts + 1 });
      return { kind: "planejar", orderId: order.id, lease };
    }
    if (order.state !== "andamento") continue;
    const task = order.tasks.find((entry) => entry.state !== "pronta");
    if (!task || (task.state !== "fila" && task.state !== "conferencia")) continue;
    const executing = task.state === "fila";
    Object.assign(task, { state: executing ? "executando" : "conferindo", lease,
      leaseUntil: until, updatedAt: new Date(now).toISOString() });
    if (executing) {
      task.attempts += 1;
      note(desk, order, task, "iniciada", "", now);
    }
    return { kind: executing ? "executar" : "conferir",
      orderId: order.id, taskId: task.id, lease };
  }
  return null;
}

/** Primeiro objeto JSON da resposta da IA; null quando não veio um. */
export function readJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown> : null;
  } catch { return null; }
}

export interface Plan {
  missing: string[];
  tasks: { roleId: RoleId; title: string; input: string; criterion: string }[];
}
export function parsePlan(text: string): Plan | null {
  const json = readJson(text);
  if (!json) return null;
  const words = (value: unknown, max: number) =>
    typeof value === "string" ? short(value, max) : "";
  const missing = (Array.isArray(json.falta) ? json.falta : [])
    .map((entry) => words(entry, 160)).filter(Boolean).slice(0, 5);
  const tasks = (Array.isArray(json.tarefas) ? json.tarefas : []).flatMap((entry) => {
    const row = (entry ?? {}) as Record<string, unknown>;
    const role = agentRole(String(row.cargo ?? ""));
    const title = words(row.titulo, 70);
    return role && role.id !== "diretor" && title ? [{
      roleId: role.id, title, input: words(row.entrada, 600),
      criterion: words(row.pronto, 300) || role.output,
    }] : [];
  }).slice(0, MAX_TASKS);
  return missing.length || tasks.length ? { missing, tasks } : null;
}

export function planPrompt(order: Order): string {
  const roles = AGENT_ROLES.filter((role) => role.id !== "diretor")
    .map((role) => `${role.id}: ${role.does} Entrega: ${role.output}.`).join("\n");
  return [
    "Você é o Diretor. Divida a ordem em tarefas curtas, uma por cargo, na sequência em que uma usa o resultado da outra.",
    "Use só os cargos necessários, no máximo 6. A última tarefa junta tudo na entrega final.",
    "Se faltar informação essencial que só o sócio tem, não crie tarefas: liste o que falta.",
    `Cargos:\n${roles}`,
    "Responda só com JSON: {\"falta\":[],\"tarefas\":[{\"cargo\":\"copywriter\",\"titulo\":\"...\",\"entrada\":\"...\",\"pronto\":\"critério de pronto\"}]}",
    `Prazo: ${order.dueOn || "não informado"}`,
    `ORDEM: ${order.text}`,
  ].join("\n\n");
}

export function taskPrompt(order: Order, task: AgentTask): string {
  const before = order.tasks.filter((entry) => entry.state === "pronta")
    .map((entry) => `${agentRole(entry.roleId)?.name}: ${entry.title}\n${entry.result.slice(0, 2500)}`);
  return [
    `Ordem do sócio: ${order.text}`,
    ...(before.length ? [`Já entregue pelos colegas:\n${before.join("\n\n")}`] : []),
    `Sua tarefa: ${task.title}\nEntrada: ${task.input || "a ordem acima"}\nFica pronto quando: ${task.criterion}`,
    ...(task.review ? [`Corrija o que o supervisor ou o sócio apontou: ${task.review}`] : []),
    ...(task.review && task.result ? [`Versão anterior:\n${task.result.slice(0, 4000)}`] : []),
  ].join("\n\n");
}

export const reviewPrompt = (order: Order, task: AgentTask) => [
  "Você é o supervisor. Confira a entrega contra a ordem, o critério de pronto e as regras acima.",
  "Reprove só por erro real: fugiu do pedido, inventou dado, prometeu resultado, mudou preço oficial ou está incompleta.",
  "Responda só com JSON: {\"ok\":true,\"motivo\":\"\"}",
  `Ordem: ${order.text}`, `Tarefa: ${task.title}`, `Critério: ${task.criterion}`,
  `Entrega:\n${task.result.slice(0, 7000)}`,
].join("\n\n");

/** Conferência que não depende de IA: pega o que nunca pode passar. */
export function deliveryIssue(text: string, roleId?: RoleId): string | null {
  if (text.trim().length < 20) return "A entrega veio vazia ou curta demais.";
  if (looksLikeSecret(text)) return "A entrega contém algo parecido com senha ou chave.";
  if (/InVertex Solutions OS/i.test(text)) return "O nome certo é InVertex Solutions, sem OS.";
  if (/lorem ipsum/i.test(text)) return "A entrega tem texto de preenchimento.";
  if (/\b(resultado|lucro|venda)s? garantid[oa]s?\b|\bgarantimos (resultado|venda|lucro)/i.test(text)) {
    return "A entrega promete resultado.";
  }
  const plain = (value: string) =>
    value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const body = plain(text);
  const missing = ((roleId ? agentRole(roleId)?.parts : undefined) ?? [])
    .filter((part) => !body.includes(plain(part)));
  return missing.length ? `Falta na entrega: ${missing.join(", ")}.` : null;
}

function failOrder(desk: WorkDesk, order: Order, task: AgentTask | null,
  message: string, now: number) {
  order.state = "erro";
  order.error = message;
  if (task) task.state = "erro";
  note(desk, order, task, "erro", "", now);
}

export type StepResult = { ok: true; text: string } | { ok: false; error: string };

/**
 * Grava o resultado de um passo. Resposta atrasada, de posse vencida ou
 * de ordem cancelada é ignorada. Devolve a tarefa que passou a esperar
 * o sócio, para o aviso sair uma vez.
 */
export function finishStep(
  desk: WorkDesk, step: Step, result: StepResult, now = Date.now(),
): AgentTask | null {
  const order = desk.orders.find((entry) => entry.id === step.orderId);
  if (!order) return null;
  const at = new Date(now).toISOString();
  if (step.kind === "planejar") {
    if (order.state !== "planejando" || order.lease !== step.lease) return null;
    Object.assign(order, { lease: "", leaseUntil: "", updatedAt: at });
    const plan = result.ok ? parsePlan(result.text) : null;
    if (!plan) {
      if (result.ok && order.attempts < MAX_ATTEMPTS) { order.state = "planejar"; return null; }
      failOrder(desk, order, null,
        result.ok ? "O Diretor não conseguiu dividir a ordem." : result.error, now);
      return null;
    }
    if (plan.missing.length) {
      order.state = "falta_info";
      order.missing = plan.missing;
      note(desk, order, null, "aguardando", "", now);
      return null;
    }
    order.tasks = plan.tasks.map((entry, index) => ({
      ...entry, id: crypto.randomUUID(), state: "fila",
      final: index === plan.tasks.length - 1, result: "", version: 0, attempts: 0,
      review: "", decisions: [], lease: "", leaseUntil: "", updatedAt: at,
    }));
    order.state = "andamento";
    return null;
  }
  const task = order.tasks.find((entry) => entry.id === step.taskId);
  const expectedState = step.kind === "executar" ? "executando" : "conferindo";
  if (!task || task.lease !== step.lease || task.state !== expectedState) return null;
  Object.assign(task, { lease: "", leaseUntil: "", updatedAt: at });
  if (!result.ok) {
    failOrder(desk, order, task, result.error, now);
    return null;
  }
  if (step.kind === "executar") {
    task.result = result.text.trim().slice(0, 20_000);
    task.version += 1;
    task.state = "conferencia";
    return null;
  }
  const verdict = readJson(result.text);
  const issue = deliveryIssue(task.result, task.roleId)
    ?? (verdict && verdict.ok === false
      ? short(String(verdict.motivo || "O supervisor pediu correção."), 400) : null);
  if (issue) {
    task.review = issue;
    note(desk, order, task, "devolvida", "", now);
    if (task.attempts >= MAX_ATTEMPTS) {
      failOrder(desk, order, task, `Parou depois de ${MAX_ATTEMPTS} tentativas: ${issue}`, now);
    } else task.state = "fila";
    return null;
  }
  task.review = "";
  note(desk, order, task, "conferida", "", now);
  if (task.final) {
    task.state = "aprovacao";
    order.state = "aprovacao";
    note(desk, order, task, "aguardando", "", now);
    return task;
  }
  task.state = "pronta";
  return null;
}

/* ---------------------------------------------------------------- aprovação */
/** Editar sempre cria versão nova e volta a pedir aprovação. */
export function editDelivery(
  desk: WorkDesk, taskId: string, text: string, now = Date.now(),
): AgentTask {
  const { order, task } = findTask(desk, taskId);
  if (!task.final || (task.state !== "aprovacao" && task.state !== "pronta")) {
    throw new Error("Esta entrega não pode ser editada agora.");
  }
  const issue = deliveryIssue(text);
  if (issue) throw new Error(issue);
  if (text.trim() === task.result) return task;
  Object.assign(task, { result: text.trim().slice(0, 20_000), version: task.version + 1,
    state: "aprovacao", updatedAt: new Date(now).toISOString() });
  order.state = "aprovacao";
  note(desk, order, task, "aguardando", "", now);
  return task;
}

/** A decisão vale só para a versão que estava na tela. */
export function decideDelivery(
  desk: WorkDesk, input: {
    taskId: string; version: number; approved: boolean; reason?: string;
  }, by: string, now = Date.now(),
): { order: Order; task: AgentTask } {
  const { order, task } = findTask(desk, input.taskId);
  if (task.state !== "aprovacao") throw new Error("Este item já foi resolvido.");
  if (task.version !== input.version) {
    throw new Error("A entrega mudou. Abra de novo e confira a versão atual.");
  }
  const at = new Date(now).toISOString();
  const reason = short(input.reason ?? "", 400);
  task.decisions.unshift({ version: task.version, by, at, approved: input.approved,
    reason, text: task.result });
  task.updatedAt = at;
  order.updatedAt = at;
  note(desk, order, task, input.approved ? "aprovada" : "recusada", by, now);
  if (input.approved) {
    task.state = "pronta";
    order.state = "concluida";
    note(desk, order, null, "concluida", by, now);
  } else if (reason) {
    Object.assign(task, { state: "fila", attempts: 0, review: reason });
    order.state = "andamento";
  } else {
    task.state = "recusada";
    order.state = "cancelada";
  }
  const routine = desk.routines.find((entry) => entry.id === order.routineId);
  if (routine && input.approved) routine.checked = true;
  return { order, task };
}

export const isApproved = (task: AgentTask) =>
  task.decisions[0]?.approved === true && task.decisions[0].version === task.version;

/* ---------------------------------------------------------------- rotinas */
export interface RoutineInput {
  id?: string; name: string; text: string; roleId: string;
  cadence: string; weekday?: number;
}
export function saveRoutine(
  desk: WorkDesk, input: RoutineInput, now = Date.now(),
): Routine {
  if (input.name.trim().length < 3) throw new Error("Escreva o nome da rotina.");
  const issue = orderIssue(input.text);
  if (issue) throw new Error(issue);
  const role = agentRole(input.roleId);
  if (!role) throw new Error("Escolha o setor responsável.");
  const fields = {
    name: short(input.name, 80), text: input.text.trim(), roleId: role.id,
    cadence: input.cadence === "semanal" ? "semanal" as const : "diaria" as const,
    weekday: Math.min(6, Math.max(0, Math.trunc(Number(input.weekday) || 0))),
  };
  const current = desk.routines.find((entry) => entry.id === input.id);
  if (current) {
    // Mudou o pedido: a primeira entrega precisa ser conferida de novo.
    if (current.text !== fields.text || current.roleId !== fields.roleId) {
      current.checked = false;
      current.on = false;
    }
    return Object.assign(current, fields);
  }
  if (desk.routines.length >= 30) throw new Error("Limite de 30 rotinas.");
  const routine: Routine = { ...fields, id: crypto.randomUUID(), on: false, checked: false,
    failures: 0, pausedReason: "", lastRunOn: "", runs: [],
    createdAt: new Date(now).toISOString() };
  desk.routines.unshift(routine);
  return routine;
}

const findRoutine = (desk: WorkDesk, id: string): Routine => {
  const routine = desk.routines.find((entry) => entry.id === id);
  if (!routine) throw new Error("Rotina não encontrada.");
  return routine;
};

export function switchRoutine(desk: WorkDesk, id: string, on: boolean) {
  const routine = findRoutine(desk, id);
  if (on && !routine.checked) {
    throw new Error("Gere e aprove a primeira entrega antes de ligar.");
  }
  routine.on = on;
  if (on) { routine.failures = 0; routine.pausedReason = ""; }
}

export function removeRoutine(desk: WorkDesk, id: string) {
  const routine = findRoutine(desk, id);
  if (routine.on) throw new Error("Desligue a rotina antes de apagar.");
  desk.routines = desk.routines.filter((entry) => entry.id !== id);
}

const openRun = (desk: WorkDesk, routine: Routine) => desk.orders.some((order) =>
  order.routineId === routine.id && OPEN_ORDERS.includes(order.state));

/** Roda uma vez: cria a ordem. Com entrega aberta, não empilha outra. */
export function runRoutine(
  desk: WorkDesk, id: string, by: string, today: string, now = Date.now(),
): Order {
  const routine = findRoutine(desk, id);
  if (openRun(desk, routine)) {
    throw new Error("A última entrega desta rotina ainda está aberta.");
  }
  const role = agentRole(routine.roleId);
  const order = createOrder(desk, { routineId: routine.id,
    text: `${routine.text}\n\nResponsável principal: ${role?.name}.` }, by, now);
  order.title = routine.name;
  routine.lastRunOn = today;
  routine.runs = [{ at: order.createdAt, orderId: order.id, ok: true, note: "" },
    ...routine.runs].slice(0, 30);
  return order;
}

export function dueRoutines(desk: WorkDesk, today: string, weekday: number): Routine[] {
  return desk.routines.filter((routine) => routine.on && routine.lastRunOn !== today
    && (routine.cadence === "diaria" || routine.weekday === weekday)
    && !openRun(desk, routine));
}

/** Falha conta uma vez por execução; repetida, a rotina para sozinha. */
export function recordRoutineOutcomes(desk: WorkDesk): Routine[] {
  const paused: Routine[] = [];
  for (const routine of desk.routines) {
    const run = routine.runs[0];
    const order = run && desk.orders.find((entry) => entry.id === run.orderId);
    if (!run || !order) continue;
    if (order.state === "erro" && run.ok) {
      run.ok = false;
      run.note = order.error;
      routine.failures += 1;
      if (routine.on && routine.failures >= ROUTINE_FAILURE_LIMIT) {
        routine.on = false;
        routine.pausedReason = `Parou depois de ${ROUTINE_FAILURE_LIMIT} falhas: ${order.error}`;
        paused.push(routine);
      }
    } else if (order.state === "concluida" || order.state === "aprovacao") {
      routine.failures = 0;
    }
  }
  return paused;
}

/* ---------------------------------------------------------------- estado único */
export type AgentState =
  | WorkGesture | "pensando" | "precisa" | "concluido" | "erro" | "sem_sinal" | "fora";
export const AGENT_STATE_LABELS: Record<AgentState, string> = {
  construindo: "Trabalhando", pesquisando: "Pesquisando", processando: "Executando",
  pensando: "Pensando", precisa: "Precisa de você", concluido: "Concluído",
  erro: "Com erro", sem_sinal: "Sem sinal", fora: "Sem tarefa",
};
export interface AgentStatus {
  roleId: RoleId; name: string; sector: string; cityJob: string;
  state: AgentState; label: string; task: string; href: string;
  since: string; approvalId: string;
}

/** Concluído só fica em destaque nas primeiras horas. */
const DONE_HOURS = 12;

export function agentStatuses(desk: WorkDesk, now = Date.now()): AgentStatus[] {
  const open = desk.orders.filter((order) => OPEN_ORDERS.includes(order.state));
  return AGENT_ROLES.map((role) => {
    const make = (state: AgentState, task = "", since = "", approvalId = "",
      href = role.href): AgentStatus => ({
      roleId: role.id, name: role.name, sector: role.sector, cityJob: role.cityJob,
      state, label: AGENT_STATE_LABELS[state], task, href, since, approvalId,
    });
    if (role.id === "diretor") {
      const asks = open.find((order) => order.state === "falta_info");
      if (asks) return make("precisa", asks.title, asks.updatedAt, asks.id, `/aprovacoes?item=${asks.id}`);
      const checking = open.flatMap((order) => order.tasks)
        .find((task) => task.state === "conferindo");
      const planning = open.find((order) => order.state === "planejando");
      const until = checking?.leaseUntil ?? planning?.leaseUntil;
      if (until) {
        return make(expired(until, now) ? "sem_sinal" : "pensando",
          checking ? `Conferindo: ${checking.title}` : planning?.title ?? "",
          checking?.updatedAt ?? planning?.updatedAt ?? "");
      }
      const failed = open.find((order) => order.state === "erro" && !order.tasks.length);
      if (failed) return make("erro", failed.title, failed.updatedAt, "", "/tarefas");
    }
    const tasks = desk.orders.flatMap((order) => order.tasks)
      .filter((task) => task.roleId === role.id);
    const pick = (state: TaskState) => tasks.find((task) => task.state === state);
    const running = pick("executando");
    if (running) {
      return make(expired(running.leaseUntil, now) ? "sem_sinal" : role.gesture,
        running.title, running.updatedAt);
    }
    const waiting = pick("aprovacao");
    if (waiting) {
      return make("precisa", waiting.title, waiting.updatedAt, waiting.id,
        `/aprovacoes?item=${waiting.id}`);
    }
    const failed = pick("erro");
    if (failed) return make("erro", failed.title, failed.updatedAt, "", "/tarefas");
    const queued = pick("conferencia") ?? pick("conferindo");
    if (queued) return make("concluido", queued.title, queued.updatedAt);
    const done = tasks.filter((task) => task.state === "pronta")
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    return done && now - Date.parse(done.updatedAt) < DONE_HOURS * 3_600_000
      ? make("concluido", done.title, done.updatedAt) : make("fora");
  });
}

export type StateFilter = "todos" | "trabalhando" | "aguardando" | "precisa" | "concluido" | "fora";
export const filterOfState = (state: AgentState): Exclude<StateFilter, "todos"> =>
  state === "precisa" || state === "concluido" || state === "fora" ? state
    : state === "pensando" || state === "sem_sinal" || state === "erro"
      ? "aguardando" : "trabalhando";

export interface WaitingItem {
  id: string; kind: "aprovacao" | "informacao"; sector: string; role: string;
  title: string; since: string; version: number; text: string; missing: string[];
  orderTitle: string; test: boolean; href: string;
}
/** Fila do sócio: o mais antigo primeiro. */
export function waitingItems(desk: WorkDesk): WaitingItem[] {
  return desk.orders.flatMap((order): WaitingItem[] => {
    if (order.state === "falta_info") {
      return [{ id: order.id, kind: "informacao", sector: "Coordenação", role: "Diretor",
        title: order.title, since: order.updatedAt, version: 0, text: "",
        missing: order.missing, orderTitle: order.title, test: order.test, href: "/tarefas" }];
    }
    return order.tasks.filter((task) => task.state === "aprovacao").map((task) => {
      const role = agentRole(task.roleId);
      return { id: task.id, kind: "aprovacao", sector: role?.sector ?? "", role: role?.name ?? "",
        title: task.title, since: task.updatedAt, version: task.version, text: task.result,
        missing: [], orderTitle: order.title, test: order.test, href: role?.href ?? "/tarefas" };
    });
  }).sort((a, b) => a.since.localeCompare(b.since));
}

/** O que mudou desde a última visita, só com fato registrado. */
export function summarySince(desk: WorkDesk, since: string) {
  const events = desk.events.filter((event) => event.at > since);
  const count = (kind: EventKind) => events.filter((event) => event.kind === kind).length;
  return {
    done: count("concluida"), errors: count("erro"),
    waiting: waitingItems(desk).length,
  };
}

/** Estado de cada funcionário num momento do passado. Só leitura. */
export function replayAt(events: WorkEvent[], at: string): Map<RoleId, EventKind> {
  const state = new Map<RoleId, EventKind>();
  for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    if (event.at > at) break;
    state.set(event.roleId, event.kind);
  }
  return state;
}

/* ---------------------------------------------------------------- sessões de IA */
export const SESSION_STATES =
  ["construindo", "pesquisando", "processando", "pensando", "precisa", "concluido"] as const;
export type SessionState = (typeof SESSION_STATES)[number];
export interface AgentSession {
  id: string; tool: string; title: string; state: SessionState;
  startedAt: string; lastAt: string;
}
/** Sem notícia por este tempo, a sessão fica "sem sinal". */
export const SESSION_SIGNAL_MINUTES = 10;
const SESSION_KEEP_HOURS = 24;

/** A ferramenta conectada conta só o título curto e o estado dela. */
export function reportSession(
  desk: WorkDesk, tool: string, input: { session: string; title: string; state: string },
  now = Date.now(),
): AgentSession {
  if (!SESSION_STATES.includes(input.state as SessionState)) throw new Error("Estado inválido.");
  if (!input.session.trim() || !input.title.trim()) throw new Error("Informe a sessão e o título.");
  if (looksLikeSecret(input.title)) throw new Error("O título parece ter senha ou chave.");
  const at = new Date(now).toISOString();
  const id = `${tool}:${short(input.session, 60)}`;
  const fields = { title: short(input.title, 60), state: input.state as SessionState, lastAt: at };
  const limit = now - SESSION_KEEP_HOURS * 3_600_000;
  desk.sessions = desk.sessions.filter((entry) => Date.parse(entry.lastAt) >= limit).slice(0, 20);
  const current = desk.sessions.find((entry) => entry.id === id);
  if (current) return Object.assign(current, fields);
  const session: AgentSession = { id, tool, startedAt: at, ...fields };
  desk.sessions.unshift(session);
  return session;
}

export interface SessionStatus {
  id: string; tool: string; title: string; state: AgentState; label: string;
  startedAt: string; lastAt: string;
}
export function sessionStatuses(desk: WorkDesk, now = Date.now()): SessionStatus[] {
  return desk.sessions.flatMap((session) => {
    const age = now - Date.parse(session.lastAt);
    if (age > SESSION_KEEP_HOURS * 3_600_000) return [];
    const quiet = age > SESSION_SIGNAL_MINUTES * 60_000
      && session.state !== "concluido" && session.state !== "precisa";
    const state: AgentState = quiet ? "sem_sinal" : session.state;
    return [{ id: session.id, tool: session.tool, title: session.title, state,
      label: AGENT_STATE_LABELS[state], startedAt: session.startedAt, lastAt: session.lastAt }];
  });
}
