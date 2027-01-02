import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import { brainContextFor } from "@/lib/server/masterBrain";
import { parseAiHub, recommendedPurposeModels } from "@/lib/domain/aiHub";
import {
  aiAdmin,
  loadHub,
  saveHub,
  saveKey,
  importModels,
  chatWithFallback,
} from "@/lib/server/aiHub";

async function guard() {
  const g = await requireModule("configuracoes", "admin", "InVertex AI Hub");
  if (!g.ok) return g;
  if (g.profile.role !== "admin_master") {
    return {
      ok: false as const,
      response: NextResponse.json({ ok: false, error: "Só administradores." }, { status: 403 }),
    };
  }
  return { ...g, db: aiAdmin() || g.supabase };
}

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.response;
  const cfg = await loadHub(g.db);
  const { data } = await g.db
    .from("settings")
    .select("value")
    .eq("key", "ai_connections")
    .maybeSingle();
  return NextResponse.json({ ok: true, config: cfg, legacyAgents: data?.value || {} });
}

export async function POST(req: Request) {
  const g = await guard();
  if (!g.ok) return g.response;
  try {
    const b = await req.json();
    let cfg = await loadHub(g.db);

    if (b.action === "save") {
      // Sanitiza no servidor: modelo pago/sem preço comprovado nunca grava,
      // e hasKey vem do estado real, não do navegador.
      const incoming = parseAiHub(b.config || {});
      cfg = parseAiHub({
        ...incoming,
        providers: incoming.providers.map((p) => ({
          ...p,
          hasKey: cfg.providers.find((x) => x.id === p.id)?.hasKey || false,
        })),
        usage: cfg.usage,
      });
      cfg = await saveHub(g.db, cfg);
    } else if (b.action === "recommend") {
      const recommended = recommendedPurposeModels(cfg.models);
      cfg = await saveHub(g.db, {
        ...cfg,
        purposeModels: recommended,
        defaultModels: recommended.padrao,
      });
    } else if (b.action === "key") {
      await saveKey(g.db, b.provider, String(b.key || ""));
      cfg.providers = cfg.providers.map((p) =>
        p.id === b.provider ? { ...p, hasKey: true, enabled: true, status: "chave cadastrada" } : p,
      );
      cfg = await saveHub(g.db, cfg);
    } else if (b.action === "test" || b.action === "import") {
      const n = await importModels(g.db, cfg, b.provider);
      cfg = await saveHub(g.db, cfg);
      return NextResponse.json({ ok: true, config: cfg, imported: n });
    } else if (b.action === "chat") {
      const brain = await brainContextFor({ db: g.db, session: g.supabase, owner: g.profile });
      const r = await chatWithFallback(
        g.db,
        cfg,
        [{ role: "system", content: brain },
          ...(b.messages || [{ role: "user", content: String(b.prompt || "Olá") }])],
        b.purpose || "",
      );
      return NextResponse.json({ ok: true, ...r, config: await loadHub(g.db) });
    }

    return NextResponse.json({ ok: true, config: cfg });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : "Erro" },
      { status: 400 },
    );
  }
}
