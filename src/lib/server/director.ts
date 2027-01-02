import type { SupabaseClient } from "@supabase/supabase-js";
import { agentRole, AGENT_ROLES, roleInstruction } from "@/lib/domain/agent-roles";
import {
  claimNextStep, dueRoutines, emptyDesk, findTask, finishStep, planPrompt,
  recordRoutineOutcomes, reviewPrompt, runRoutine, taskPrompt,
  type Order, type Step, type StepResult, type WorkDesk,
} from "@/lib/domain/director";
import { friendlyError } from "@/lib/domain/display-text";
import { partnerFromAccount } from "@/lib/domain/partner";
import { chatWithFallback, loadHub } from "@/lib/server/aiHub";
import { brainContextFor } from "@/lib/server/masterBrain";
import { notifyProfiles } from "@/lib/server/pushNotifications";
import { changeSecureDoc, loadSecureDoc } from "@/lib/server/secureDoc";

/** Mesa de cada sócio, cifrada e com chave própria. */
export const deskKey = (ownerId: string) => `work_desk:${ownerId}`;

export interface DeskOwner { id: string; email: string; name: string }

export const loadDesk = async (db: SupabaseClient, ownerId: string): Promise<WorkDesk> =>
  (await loadSecureDoc<WorkDesk>(db, deskKey(ownerId))).value ?? emptyDesk();

export const changeDesk = <R>(
  db: SupabaseClient, ownerId: string, change: (desk: WorkDesk) => R,
) => changeSecureDoc<WorkDesk, R>(db, deskKey(ownerId), emptyDesk(), ownerId, change);

/** Aviso no aparelho: só o setor, sem conteúdo nem nome de cliente. */
async function notifyWaiting(ownerId: string, sector: string, id: string, key: string) {
  await notifyProfiles([ownerId], {
    type: "tarefa", ownerOnly: true,
    title: `${sector} precisa da sua decisão`,
    body: "Toque para abrir e decidir.",
    url: `/aprovacoes?item=${id}`, tag: `decisao:${id}`,
  }, `decisao:${id}:${key}`);
}

const PURPOSE: Record<string, string> = { comercial: "atendimento", suporte: "codigo" };

async function think(
  db: SupabaseClient, session: SupabaseClient, owner: DeskOwner, order: Order, step: Step,
): Promise<StepResult> {
  try {
    const brain = await brainContextFor({
      db, session, owner, clientId: order.clientId || null });
    const task = step.kind === "planejar" ? null
      : order.tasks.find((entry) => entry.id === step.taskId)!;
    const role = task && step.kind === "executar" ? agentRole(task.roleId) : null;
    const prompt = !task ? planPrompt(order)
      : step.kind === "executar" ? taskPrompt(order, task) : reviewPrompt(order, task);
    const hub = await loadHub(db);
    const answer = await chatWithFallback(db, hub, [
      { role: "system", content: role ? `${roleInstruction(role)}\n\n${brain}` : brain },
      { role: "user", content: prompt },
    ], role ? PURPOSE[role.id] ?? "conteudo" : "padrao");
    return { ok: true, text: answer.text };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return { ok: false, error: /HTTP 429/.test(message)
      ? "As IAs grátis estão sem cota agora. Tente mais tarde."
      : /nenhum modelo|falta/i.test(message)
        ? "Nenhuma IA grátis conectada. Conecte uma no InVertex AI Hub."
        : /HTTP \d|timeout|resposta vazia/i.test(message)
          ? "As IAs grátis não responderam agora. Tente de novo."
          : friendlyError(message || "Não foi possível concluir agora.") };
  }
}

/** Executa a fila até acabar o tempo desta chamada. */
export async function runDesk(input: {
  db: SupabaseClient; session: SupabaseClient; owner: DeskOwner;
  orderId?: string; budgetMs?: number;
}): Promise<number> {
  const { db, session, owner } = input;
  const deadline = Date.now() + (input.budgetMs ?? 25_000);
  let steps = 0;
  do {
    const { value: claimed, result: step } = await changeDesk(
      db, owner.id, (desk) => claimNextStep(desk, input.orderId));
    if (!step) break;
    const order = claimed.orders.find((entry) => entry.id === step.orderId)!;
    const answer = await think(db, session, owner, order, step);
    const { value: desk, result: waiting } = await changeDesk(
      db, owner.id, (current) => finishStep(current, step, answer));
    steps += 1;
    if (waiting) {
      await notifyWaiting(owner.id, agentRole(waiting.roleId)?.sector ?? "Coordenação",
        waiting.id, String(waiting.version));
    }
    const asked = desk.orders.find((entry) =>
      entry.id === step.orderId && entry.state === "falta_info");
    if (asked) await notifyWaiting(owner.id, "O Diretor", asked.id, asked.updatedAt);
  } while (Date.now() < deadline);
  return steps;
}

/** Depois do sim: a entrega vira tarefa real da Agenda, uma vez só. */
export async function deliverApproved(
  session: SupabaseClient, owner: DeskOwner, desk: WorkDesk, taskId: string,
): Promise<string | null> {
  const { order, task } = findTask(desk, taskId);
  if (order.test) return null;
  const role = agentRole(task.roleId);
  const { data: person } = await session.from("people").select("id")
    .eq("profile_id", owner.id).maybeSingle();
  const { error } = await session.from("tasks").insert({
    title: `Usar entrega aprovada: ${task.title}`.slice(0, 200),
    description: `${role?.name ?? "Equipe"} · versão ${task.version}\n\n${task.result}`.slice(0, 8000),
    status: "pendente", priority: "normal",
    assignee_person_id: person?.id ?? null, client_id: order.clientId || null,
    source_key: `diretor:${task.id}:v${task.version}`, created_by: owner.id,
  });
  return !error || error.code === "23505" ? null
    : "Aprovado, mas a tarefa não entrou na Agenda. Crie por lá se precisar.";
}

const spDay = () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
    .format(new Date());
  return { today, weekday: new Date(`${today}T12:00:00Z`).getUTCDay() };
};
export const startRoutine = (desk: WorkDesk, id: string, by: string) =>
  runRoutine(desk, id, by, spDay().today);

/** Rodada diária: liga as rotinas do dia e avisa o que parou ou espera. */
export async function runDailyRoutines(db: SupabaseClient, budgetMs: number) {
  const deadline = Date.now() + budgetMs;
  const { data: owners, error } = await db.from("profiles")
    .select("id,email,full_name").eq("role", "admin_master").eq("status", "active");
  if (error) throw error;
  const { today, weekday } = spDay();
  const report = { started: 0, steps: 0, paused: 0 };
  for (const row of owners ?? []) {
    const before = await loadDesk(db, row.id);
    if (!before.orders.length && !before.routines.some((routine) => routine.on)) continue;
    const owner = { id: row.id as string, email: String(row.email ?? ""),
      name: partnerFromAccount(row.full_name, row.email) ?? "Sócio" };
    const { result: started } = await changeDesk(db, owner.id, (desk) =>
      dueRoutines(desk, today, weekday).map((routine) =>
        runRoutine(desk, routine.id, "Rotina", today).id));
    report.started += started.length;
    report.steps += await runDesk({ db, session: db, owner,
      budgetMs: Math.max(0, deadline - Date.now()) / 2 });
    const { result: paused, value } = await changeDesk(db, owner.id, recordRoutineOutcomes);
    report.paused += paused.length;
    for (const routine of paused) {
      await notifyProfiles([owner.id], {
        type: "tarefa", ownerOnly: true, title: "Uma rotina parou",
        body: `${routine.name} falhou várias vezes e foi desligada.`,
        url: "/tarefas?aba=rotinas", tag: `rotina:${routine.id}`,
      }, `rotina:${routine.id}:${today}`);
    }
    // Lembrete único do que espera há mais de um dia.
    for (const order of value.orders) {
      const limit = Date.now() - 86_400_000;
      const waiting = order.tasks.find((task) => task.state === "aprovacao"
        && Date.parse(task.updatedAt) < limit);
      if (waiting) {
        await notifyWaiting(owner.id, agentRole(waiting.roleId)?.sector ?? "Coordenação",
          waiting.id, `${waiting.version}:lembrete`);
      }
    }
  }
  return report;
}

export const sectors = () => [...new Set(AGENT_ROLES.map((role) => role.sector))];
