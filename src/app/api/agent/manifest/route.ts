import { NextResponse } from "next/server";
import { agentManifest } from "@/lib/domain/agentManifest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Manifesto público da ponte de agentes (sem segredos). */
export async function GET(request: Request) {
  return NextResponse.json(agentManifest(new URL(request.url).origin));
}
