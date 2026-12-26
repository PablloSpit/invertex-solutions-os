import { NextResponse } from "next/server";
import {
  miniAppTemplate, validateMiniAppEntry,
} from "@/lib/domain/studio-mini-apps";
import { extractClientIp } from "@/lib/domain/access-guard";
import { agentServiceClient } from "@/lib/server/agentAuth";
import { rateLimited } from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mini app público /app/<slug>: GET devolve só a estrutura do modelo
 * (registros nunca são públicos); POST salva registro validado contra
 * o esquema, com limite por IP. Desativado/inexistente = 404.
 */
async function loadActiveApp(slug: string) {
  const db = agentServiceClient();
  if (!db) return { error: "Servidor não configurado.", status: 503 as const };
  const { data: app } = await db.from("studio_mini_apps")
    .select("id,template_key,name,business_name,niche,description,slug,status")
    .eq("slug", slug).eq("status", "ativo").maybeSingle();
  if (!app) return { error: "Mini app não encontrado.", status: 404 as const };
  const template = miniAppTemplate(app.template_key as string);
  if (!template) return { error: "Mini app não encontrado.", status: 404 as const };
  return { db, app, template };
}

export async function GET(
  _request: Request, { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const loaded = await loadActiveApp(slug);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  return NextResponse.json({
    ok: true,
    app: {
      name: loaded.app.name,
      businessName: loaded.app.business_name,
      niche: loaded.app.niche,
      description: loaded.app.description,
      slug: loaded.app.slug,
    },
    template: {
      key: loaded.template.key,
      name: loaded.template.name,
      publicAction: loaded.template.publicAction,
      submitLabel: loaded.template.submitLabel,
      successMessage: loaded.template.successMessage,
      fields: loaded.template.fields,
    },
  });
}

export async function POST(
  request: Request, { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const ip = extractClientIp(request.headers);
  if (rateLimited(`mini-app:${slug}:${ip}`, 20, 60_000)) {
    return NextResponse.json(
      { ok: false, error: "Muitos envios seguidos. Aguarde um minuto." },
      { status: 429 });
  }
  const loaded = await loadActiveApp(slug);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const validated = validateMiniAppEntry(loaded.template, body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400 });
  }
  const { error } = await loaded.db.from("studio_mini_app_entries").insert({
    mini_app_id: loaded.app.id,
    title: validated.title,
    data: validated.data,
    amount: validated.amount,
    status: "novo",
  });
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível salvar. Tente de novo." },
      { status: 500 });
  }
  return NextResponse.json({
    ok: true, message: loaded.template.successMessage,
  }, { status: 201 });
}
