import { NextResponse } from "next/server";
import { agentProviderLabel } from "@/lib/domain/agentBridge";
import { reportSession } from "@/lib/domain/director";
import { authenticateAgent, requireAgentScope } from "@/lib/server/agentAuth";
import { changeDesk } from "@/lib/server/director";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A ferramenta conectada informa o próprio estado na City do dono. */
export async function POST(request: Request) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const scope = requireAgentScope(auth.agent, "tasks:read");
  if (scope) return NextResponse.json({ ok: false, error: scope.error }, { status: scope.status });
  try {
    const body = await request.json() as Record<string, unknown>;
    const { result } = await changeDesk(auth.client, auth.agent.profileId, (desk) =>
      reportSession(desk, agentProviderLabel(auth.agent.provider), {
        session: String(body.session ?? ""), title: String(body.title ?? ""),
        state: String(body.state ?? "") }));
    return NextResponse.json({ ok: true, state: result.state });
  } catch (error) {
    return jsonError(error, "Não foi possível registrar o estado.");
  }
}
