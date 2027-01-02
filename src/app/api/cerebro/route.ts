import { NextResponse } from "next/server";
import {
  changeBrainStatus, isBrainStatusAction, officialOfferLines, saveBrainItem,
  withApproved, type BrainDoc, type BrainLayer,
} from "@/lib/domain/master-brain";
import { partnerFromAccount } from "@/lib/domain/partner";
import { parsePricingSettings } from "@/lib/domain/pricing";
import { adminClient } from "@/lib/server/accessGuard";
import { auditEvent } from "@/lib/server/authAudit";
import { brainKey, changeBrain, clientFacts, loadBrain } from "@/lib/server/masterBrain";
import { jsonError, requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LAYERS: BrainLayer[] = ["empresa", "socio", "cliente"];

/** Só os dois sócios abrem; cada um recebe apenas a própria camada. */
async function guard(action: "view" | "edit") {
  const g = await requireModule("conhecimento", action, "Cérebro Mestre");
  if (!g.ok) return g;
  const deny = (error: string, status: number) => ({
    ok: false as const, response: NextResponse.json({ ok: false, error }, { status }),
  });
  if (g.profile.role !== "admin_master") return deny("Só os sócios abrem o Cérebro Mestre.", 403);
  const db = adminClient();
  if (!db) return deny("Servidor sem configuração para abrir o Cérebro Mestre.", 503);
  const { data } = await g.supabase.from("profiles").select("full_name")
    .eq("id", g.profile.id).maybeSingle();
  const name = partnerFromAccount(data?.full_name, g.profile.email)
    ?? String(data?.full_name ?? "Sócio");
  return { ...g, db, name };
}

const visible = (layer: BrainLayer, doc: BrainDoc) =>
  layer === "empresa" ? withApproved(doc) : doc.items;

export async function GET(request: Request) {
  const g = await guard("view");
  if (!g.ok) return g.response;
  try {
    const clientId = new URL(request.url).searchParams.get("cliente");
    if (clientId) {
      const facts = await clientFacts(g.supabase, clientId);
      if (!facts) throw new Error("Cliente não encontrado.");
      const doc = await loadBrain(g.db, brainKey("cliente", g.profile.id, clientId));
      return NextResponse.json({ ok: true, facts, items: doc.items });
    }
    const [company, partner, pricing, clients] = await Promise.all([
      loadBrain(g.db, brainKey("empresa", g.profile.id)),
      loadBrain(g.db, brainKey("socio", g.profile.id)),
      g.supabase.from("settings").select("value").eq("key", "pricing").maybeSingle(),
      g.supabase.from("clients").select("id,company_name").order("company_name").limit(500),
    ]);
    return NextResponse.json({
      ok: true, partner: g.name,
      offer: officialOfferLines(parsePricingSettings(pricing.data?.value)),
      company: withApproved(company), partnerItems: partner.items,
      clients: (clients.data ?? []).map((row) => ({ id: row.id, name: row.company_name })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error, "Não foi possível abrir o Cérebro Mestre.");
  }
}

export async function POST(request: Request) {
  const g = await guard("edit");
  if (!g.ok) return g.response;
  try {
    const body = await request.json() as Record<string, unknown>;
    const layer = String(body.layer ?? "") as BrainLayer;
    if (!LAYERS.includes(layer)) throw new Error("Escolha onde salvar.");
    const clientId = layer === "cliente" ? String(body.clientId ?? "") : null;
    if (clientId !== null && !await clientFacts(g.supabase, clientId)) {
      throw new Error("Cliente não encontrado.");
    }
    const key = brainKey(layer, g.profile.id, clientId);
    const action = String(body.action ?? "");
    const id = body.id ? String(body.id) : undefined;
    const { value, result } = await changeBrain(g.db, key, g.profile.id, (doc) => {
      if (action === "salvar") {
        return saveBrainItem(doc, {
          id, section: String(body.section ?? ""),
          title: String(body.title ?? ""), body: String(body.body ?? ""),
        }, g.name, crypto.randomUUID(), { approved: layer === "empresa" });
      }
      if (id && isBrainStatusAction(action)) {
        return changeBrainStatus(doc, id, action, g.name, layer === "empresa");
      }
      throw new Error("Ação inválida.");
    });
    // O registro geral guarda quem e o quê; o texto fica só no histórico.
    await auditEvent(g.supabase, g.profile.id, `cerebro.${action}`, "master_brain",
      null, { camada: layer, secao: result.section });
    return NextResponse.json({ ok: true, items: visible(layer, value) });
  } catch (error) {
    return jsonError(error, "Não foi possível salvar.");
  }
}
