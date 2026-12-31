import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import { socialAdmin } from "@/lib/server/socialHub";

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
    if ((req.headers.get("content-type") || "").includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.size === 0) {
        throw new Error("Escolha um arquivo.");
      }
      if (!/^(image\/|video\/|application\/pdf$)/.test(file.type)) {
        throw new Error("Formato não aceito. Envie imagem, vídeo ou PDF.");
      }
      if (file.size > 200 * 1024 * 1024) throw new Error("Arquivo acima de 200 MB.");
      const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(-80) || "arquivo";
      const path = `referencias-cliente/${g.profile.id}/${Date.now()}-${safe}`;
      const { error } = await db.storage.from("whatsapp-media")
        .upload(path, Buffer.from(await file.arrayBuffer()),
          { contentType: file.type, upsert: false });
      if (error) throw error;
      return NextResponse.json({ ok: true, asset: {
        storagePath: path, title: file.name, mime: file.type,
      } });
    }
    const body = await req.json() as Record<string, unknown>;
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
      error: error instanceof Error ? error.message : "Erro na referência.",
    }, { status: 400 });
  }
}
