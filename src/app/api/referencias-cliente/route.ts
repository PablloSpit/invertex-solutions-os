import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import { socialAdmin } from "@/lib/server/socialHub";
import { friendlyError } from "@/lib/domain/display-text";
import {
  mediaUploadIssue, mediaUploadPath, parseUploadRequest,
} from "@/lib/domain/upload-direct";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Upload privado de referência (imagem/vídeo/PDF) e abertura assinada. */
export async function POST(req: Request) {
  const g = await requireModule("studio", "create", "referências de cliente");
  if (!g.ok) return g.response;
  const db = socialAdmin();
  if (!db) {
    return NextResponse.json(
      { ok: false, error: "Armazenamento não configurado no servidor." },
      { status: 503 });
  }
  try {
    const body = await req.json() as Record<string, unknown>;
    if (body.action === "preparar-envio") {
      const file = parseUploadRequest(body);
      const issue = mediaUploadIssue(
        file, /^(image\/|video\/|application\/pdf$)/, "imagem, vídeo ou PDF");
      if (issue) throw new Error(issue);
      const path = mediaUploadPath("referencias-cliente", g.profile.id, file.name);
      const { data, error } = await db.storage.from("whatsapp-media")
        .createSignedUploadUrl(path);
      if (error || !data) throw error || new Error("Não foi possível preparar o envio.");
      return NextResponse.json({ ok: true,
        upload: { path, token: data.token },
        asset: { storagePath: path, title: file.name, mime: file.mime } });
    }
    if (body.action === "signed") {
      const path = String(body.storagePath || "");
      if (!path.startsWith("referencias-cliente/")) {
        throw new Error("Referência não encontrada.");
      }
      const { data, error } = await db.storage.from("whatsapp-media")
        .createSignedUrl(path, 600);
      if (error || !data?.signedUrl) throw error || new Error("Não foi possível abrir.");
      return NextResponse.json({ ok: true, url: data.signedUrl });
    }
    throw new Error("Ação inválida.");
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: friendlyError(error instanceof Error ? error.message : "Erro na referência."),
    }, { status: 400 });
  }
}
