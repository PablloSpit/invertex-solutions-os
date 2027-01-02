import { NextResponse } from "next/server";
import { AGENT_ROLES } from "@/lib/domain/agent-roles";
import {
  agentStatuses, answerMissing, cancelOrder, createOrder, decideDelivery, editDelivery,
  EVENT_RETENTION_DAYS,
  moveOrder, removeRoutine, removeTestOrder, retryOrder, saveRoutine, sessionStatuses,
  summarySince,
  switchRoutine, waitingItems, type WorkDesk,
} from "@/lib/domain/director";
import { partnerFromAccount } from "@/lib/domain/partner";
import { adminClient } from "@/lib/server/accessGuard";
import { auditEvent } from "@/lib/server/authAudit";
import {
  changeDesk, deliverApproved, loadDesk, runDesk, startRoutine,
} from "@/lib/server/director";
import { jsonError, requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cada sócio abre só a própria mesa; o dono vem sempre da sessão. */
async function guard(action: "view" | "edit") {
  const g = await requireModule("tarefas", action, "o Diretor");
  if (!g.ok) return g;
  const deny = (error: string, status: number) => ({
    ok: false as const, response: NextResponse.json({ ok: false, error }, { status }),
  });
  if (g.profile.role !== "admin_master") return deny("Só os sócios usam o Diretor.", 403);
  const db = adminClient();
  if (!db) return deny("Sistema sem conexão agora. Tente de novo em instantes.", 503);
  const { data } = await g.supabase.from("profiles").select("full_name")
    .eq("id", g.profile.id).maybeSingle();
  const name = partnerFromAccount(data?.full_name, g.profile.email)
    ?? String(data?.full_name ?? "Sócio");
  return { ...g, db, owner: { id: g.profile.id, email: g.profile.email, name } };
}

/** O que a tela recebe: sem posse de execução nem texto repetido. */
function view(desk: WorkDesk) {
  return {
    orders: desk.orders.map((order) => ({
      ...order, lease: "", leaseUntil: "",
      tasks: order.tasks.map((task) => ({
        ...task, lease: "", leaseUntil: "",
        decisions: task.decisions.map((decision) => ({ ...decision, text: "" })),
      })),
    })),
    routines: desk.routines, events: desk.events, seenAt: desk.seenAt,
    agents: agentStatuses(desk), sessions: sessionStatuses(desk),
    waiting: waitingItems(desk),
    summary: summarySince(desk, desk.seenAt),
  };
}

export async function GET() {
  const g = await guard("view");
  if (!g.ok) return g.response;
  try {
    const week = new Date(Date.now() - EVENT_RETENTION_DAYS * 86_400_000).toISOString();
    const [desk, clients, payments] = await Promise.all([
      loadDesk(g.db, g.owner.id),
      g.supabase.from("clients").select("id,company_name").order("company_name").limit(500),
      g.supabase.from("payments").select("id,amount,currency,paid_at").eq("status", "pago")
        .gte("paid_at", week).order("paid_at", { ascending: false }).limit(100),
    ]);
    return NextResponse.json({
      ok: true, partner: g.owner.name, ...view(desk),
      roles: AGENT_ROLES.map(({ id, name, sector, does, output, never, href }) =>
        ({ id, name, sector, does, output, never, href })),
      clients: (clients.data ?? []).map((row) => ({ id: row.id, name: row.company_name })),
      payments: (payments.data ?? []).map((row) => ({ id: row.id, at: row.paid_at,
        amount: Number(row.amount ?? 0), currency: String(row.currency || "BRL") })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error, "Não foi possível abrir a mesa do Diretor.");
  }
}

export async function POST(request: Request) {
  const g = await guard("edit");
  if (!g.ok) return g.response;
  try {
    const body = await request.json() as Record<string, unknown>;
    const text = (key: string) => String(body[key] ?? "");
    const action = text("action");
    const by = g.owner.name;

    if (action === "executar") {
      const steps = await runDesk({ db: g.db, session: g.supabase, owner: g.owner,
        orderId: text("orderId") || undefined });
      return NextResponse.json({ ok: true, steps, ...view(await loadDesk(g.db, g.owner.id)) });
    }
    let clientName = "";
    if (action === "criar" && text("clientId")) {
      const { data } = await g.supabase.from("clients").select("company_name")
        .eq("id", text("clientId")).maybeSingle();
      if (!data) throw new Error("Cliente não encontrado.");
      clientName = String(data.company_name);
    }
    const { value, result } = await changeDesk(g.db, g.owner.id, (desk) => {
      switch (action) {
        case "criar": return createOrder(desk, { text: text("text"),
          clientId: text("clientId"), clientName, dueOn: text("dueOn"),
          test: body.test === true }, by).id;
        case "completar": answerMissing(desk, text("orderId"), text("text")); return "";
        case "repetir": retryOrder(desk, text("orderId")); return "";
        case "cancelar": cancelOrder(desk, text("orderId"), by); return "";
        case "apagar-teste": removeTestOrder(desk, text("orderId")); return "";
        case "mover": moveOrder(desk, text("orderId"), body.direction === -1 ? -1 : 1); return "";
        case "editar": editDelivery(desk, text("taskId"), text("text")); return "";
        case "decidir": return decideDelivery(desk, { taskId: text("taskId"),
          version: Number(body.version), approved: body.approved === true,
          reason: text("reason") }, by).task.id;
        case "salvar-rotina": return saveRoutine(desk, { id: text("id") || undefined,
          name: text("name"), text: text("text"), roleId: text("roleId"),
          cadence: text("cadence"), weekday: Number(body.weekday) }).id;
        case "ligar-rotina": switchRoutine(desk, text("id"), body.on === true); return "";
        case "apagar-rotina": removeRoutine(desk, text("id")); return "";
        case "rodar-rotina": return startRoutine(desk, text("id"), by).id;
        case "visto": desk.seenAt = new Date().toISOString(); return "";
        default: throw new Error("Ação inválida.");
      }
    });
    let warning: string | null = null;
    if (action === "decidir") {
      await auditEvent(g.supabase, g.owner.id,
        body.approved === true ? "diretor.aprovar" : "diretor.recusar",
        "work_desk", result, { versao: Number(body.version) });
      if (body.approved === true) {
        warning = await deliverApproved(g.supabase, g.owner, value, result);
      }
    }
    return NextResponse.json({ ok: true, id: result, warning, ...view(value) });
  } catch (error) {
    return jsonError(error, "Não foi possível concluir.");
  }
}
