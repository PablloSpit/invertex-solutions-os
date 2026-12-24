import { NextResponse } from "next/server";
import { agentOpenApi } from "@/lib/domain/agentManifest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** OpenAPI público da ponte de agentes (sem segredos). */
export async function GET(request: Request) {
  return NextResponse.json(agentOpenApi(new URL(request.url).origin));
}
