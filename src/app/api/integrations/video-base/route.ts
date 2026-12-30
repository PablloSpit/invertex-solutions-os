import { NextResponse } from "next/server";
import { videoIntegrationStatus } from "@/lib/domain/videoIntegrations";
/** Base das integrações dos vídeos + OpenCode (30/12/2026).
    Só booleanos de presença de chave; segredo nunca sai daqui.
    Sem chave, estado honesto "não conectado", sem simulação. */
export async function GET() {
  return NextResponse.json(
    { integrations: videoIntegrationStatus(process.env) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
