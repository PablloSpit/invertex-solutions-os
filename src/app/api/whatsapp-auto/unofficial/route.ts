import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import {
  cleanInstance, cleanPhone, validWhatsappBaseUrl,
  WHATSAPP_UNOFFICIAL_PROVIDERS,
} from "@/lib/domain/whatsapp-unofficial";
import {
  loadUnofficial, runUnofficial, saveUnofficial, saveUnofficialKey, whatsappAdmin,
  type UnofficialAction,
} from "@/lib/server/whatsappUnofficial";

async function guard() {
  const g = await requireModule("atendimento", "admin", "WhatsApp Auto");
  if (!g.ok) return g;
  if (g.profile.role !== "admin_master") {
    return { ok: false as const, response: NextResponse.json(
      { ok: false, error: "Só administradores." }, { status: 403 }) };
  }
  return { ...g, db: whatsappAdmin() || g.supabase };
}

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.response;
  const config = await loadUnofficial(g.db, g.profile.id);
  return NextResponse.json({ ok: true, config });
}

export async function POST(req: Request) {
  const g = await guard();
  if (!g.ok) return g.response;
  try {
    const body = await req.json();
    let cfg = await loadUnofficial(g.db, g.profile.id);
    if (body.action === "save") {
      const provider = WHATSAPP_UNOFFICIAL_PROVIDERS.some((p) => p.id === body.provider)
        ? body.provider : cfg.provider;
      cfg = {
        ...cfg, provider,
        baseUrl: validWhatsappBaseUrl(String(body.baseUrl || "")),
        instance: cleanInstance(String(body.instance || "")),
        enabled: Boolean(body.enabled),
      };
      const key = String(body.key || "").trim();
      if (key) { await saveUnofficialKey(g.db, g.profile.id, key); cfg.hasKey = true; }
      await saveUnofficial(g.db, g.profile.id, cfg);
      return NextResponse.json({ ok: true, config: cfg });
    }
    const actions: UnofficialAction[] = ["test", "connect", "status", "send-test"];
    if (!actions.includes(body.action)) {
      return NextResponse.json({ ok: false, error: "Ação inválida." }, { status: 400 });
    }
    const phone = body.action === "send-test" ? cleanPhone(String(body.phone || "")) : "";
    const result = await runUnofficial(g.db, g.profile.id, cfg, body.action, phone);
    cfg = {
      ...cfg, lastTest: new Date().toISOString(),
      status: body.action === "send-test" ? "mensagem de teste enviada"
        : `servidor respondeu · estado: ${result.state}`,
    };
    await saveUnofficial(g.db, g.profile.id, cfg);
    return NextResponse.json({ ok: true, config: cfg, qr: result.qr, state: result.state });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Erro na conexão." },
      { status: 400 });
  }
}
