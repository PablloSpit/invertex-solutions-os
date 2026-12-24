import { NextResponse } from "next/server";
import { auditEvent } from "@/lib/server/authAudit";
import {
  loadDiagnosticSettings, requireDiagnostico,
} from "@/lib/server/diagnostico";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TEXT_KEYS = [
  "contato_nome", "contato_whatsapp", "contato_email", "contato_site",
  "contato_instagram",
] as const;

/** Aliases aceitos da tela de configurações. */
const KEY_ALIASES: Record<string, string> = {
  contact_name: "contato_nome",
  contact_phone: "contato_whatsapp",
  contact_whatsapp: "contato_whatsapp",
  contact_email: "contato_email",
  contact_website: "contato_site",
  website: "contato_site",
  contact_instagram: "contato_instagram",
};

function settingsPayload(
  loaded: Awaited<ReturnType<typeof loadDiagnosticSettings>>,
) {
  return {
    ok: true,
    ...loaded,
    settings: {
      contact_name: loaded.contacts.name ?? null,
      contact_phone: loaded.contacts.whatsapp ?? null,
      contact_whatsapp: loaded.contacts.whatsapp ?? null,
      contact_email: loaded.contacts.email ?? null,
      contact_website: loaded.contacts.site ?? null,
      contact_instagram: loaded.contacts.instagram ?? null,
      show_score_default: loaded.showScoreDefault,
      // Sem provedor conectado: pendente de configuração, nunca simulado.
      integrations: { ai: false, google: false, instagram: false },
    },
  };
}

/** Configurações: contatos oficiais do PDF e padrão de score. */
export async function GET() {
  const guard = await requireDiagnostico("view", "configurações do diagnóstico");
  if (!guard.ok) return guard.response;
  const settings = await loadDiagnosticSettings(guard.supabase);
  return NextResponse.json(settingsPayload(settings));
}

/**
 * Atualiza configurações. Exige permissão admin do módulo (sócio ADM
 * Master sempre pode). Contato vazio some do PDF; nada é inventado.
 */
export async function PATCH(request: Request) {
  const guard = await requireDiagnostico(
    "admin", "administrar configurações do diagnóstico");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const updates: { key: string; value: unknown }[] = [];
  const seen = new Set<string>();
  for (const [rawKey, raw] of Object.entries(body)) {
    const key = (TEXT_KEYS as readonly string[]).includes(rawKey)
      ? rawKey : KEY_ALIASES[rawKey];
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (raw !== null && typeof raw !== "string") {
      return NextResponse.json(
        { ok: false, error: `Valor inválido para ${rawKey}.` }, { status: 400 });
    }
    updates.push({ key, value: (raw ?? "").trim().slice(0, 300) });
  }
  const showScore = body.mostrar_score_padrao ?? body.mostrarScorePadrao
    ?? body.showScoreDefault ?? body.show_score_default;
  if (showScore !== undefined) {
    if (typeof showScore !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "mostrar_score_padrao deve ser verdadeiro/falso." },
        { status: 400 });
    }
    updates.push({ key: "mostrar_score_padrao", value: showScore });
  }
  if (!updates.length) {
    return NextResponse.json(
      { ok: false, error: "Nenhuma configuração informada." }, { status: 400 });
  }
  for (const update of updates) {
    const { error } = await supabase.from("diagnostic_settings").upsert({
      key: update.key,
      value: update.value,
      updated_by: profile.id,
    }, { onConflict: "key" });
    if (error) {
      return jsonError(error, "Não foi possível salvar as configurações.", 500);
    }
  }
  await auditEvent(supabase, profile.id, "diagnostico.configuracoes.editar",
    "diagnostic_settings", null, { keys: updates.map((u) => u.key) });
  const settings = await loadDiagnosticSettings(supabase);
  return NextResponse.json(settingsPayload(settings));
}
