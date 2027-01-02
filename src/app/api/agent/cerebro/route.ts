import { NextResponse } from "next/server";
import { authenticateAgent, requireAgentScope } from "@/lib/server/agentAuth";
import { brainContextFor } from "@/lib/server/masterBrain";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Cérebro Mestre para a ferramenta conectada, só do dono da chave. */
export async function GET(request: Request) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const scope = requireAgentScope(auth.agent, "tasks:read");
  if (scope) return NextResponse.json({ ok: false, error: scope.error }, { status: scope.status });
  try {
    // Chave usa o servidor: só sócio lê, porque aqui não há sessão com regra própria.
    const { data: owner } = await auth.client.from("profiles")
      .select("id,email,full_name,role").eq("id", auth.agent.profileId).maybeSingle();
    if (owner?.role !== "admin_master") {
      return NextResponse.json({ ok: false, error: "Só os sócios usam o Cérebro Mestre." },
        { status: 403 });
    }
    const context = await brainContextFor({
      db: auth.client, session: auth.client,
      owner: { id: owner.id, email: String(owner.email ?? ""), name: owner.full_name },
      clientId: new URL(request.url).searchParams.get("cliente"),
    });
    return NextResponse.json({ ok: true, context }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error, "Não foi possível ler o Cérebro Mestre.");
  }
}
