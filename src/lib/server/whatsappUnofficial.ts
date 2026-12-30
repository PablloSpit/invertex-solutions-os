import { createClient as adminClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, vaultConfigured } from "@/lib/server/products";
import {
  parseWhatsappUnofficial, type WhatsappUnofficialConfig,
} from "@/lib/domain/whatsapp-unofficial";

/** Conexão WhatsApp não oficial por dono (cada sócio a sua). Chave cifrada no servidor. */
export function whatsappAdmin() {
  const u = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return u && k ? adminClient(u, k, { auth: { persistSession: false } }) : null;
}
const cfgKey = (owner: string) => `whatsapp_unofficial:${owner}`;
const secretKey = (owner: string) => `whatsapp_unofficial_secret:${owner}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadUnofficial(db: any, owner: string) {
  const { data } = await db.from("settings").select("value").eq("key", cfgKey(owner)).maybeSingle();
  return parseWhatsappUnofficial(data?.value);
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function saveUnofficial(db: any, owner: string, cfg: WhatsappUnofficialConfig) {
  const { error } = await db.from("settings").upsert({ key: cfgKey(owner), value: cfg });
  if (error) throw error;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function saveUnofficialKey(db: any, owner: string, key: string) {
  if (!vaultConfigured()) throw new Error("Defina VAULT_ENCRYPTION_KEY na Vercel antes de cadastrar a chave.");
  const { error } = await db.from("settings")
    .upsert({ key: secretKey(owner), value: encryptSecret(key) });
  if (error) throw error;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getKey(db: any, owner: string): Promise<string | null> {
  const { data } = await db.from("settings").select("value").eq("key", secretKey(owner)).maybeSingle();
  return data?.value ? decryptSecret(data.value) : null;
}

async function call(cfg: WhatsappUnofficialConfig, key: string | null, path: string,
  init: RequestInit = {}, extraHeaders: Record<string, string> = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...extraHeaders };
  if (key) {
    if (cfg.provider === "evolution") headers.apikey = key;
    else if (cfg.provider === "waha") headers["X-Api-Key"] = key;
    else if (cfg.provider === "baileys") headers.Authorization = `Bearer ${key}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(cfg.baseUrl + path, { ...init, headers, signal: controller.signal });
    const text = await res.text();
    let json: unknown = null;
    try { json = JSON.parse(text); } catch { /* resposta não-JSON */ }
    return { status: res.status, ok: res.ok, json, text: text.slice(0, 500) };
  } catch (e) {
    const msg = e instanceof Error && e.name === "AbortError" ? "tempo esgotado" : "servidor inacessível";
    throw new Error(`Não consegui falar com o servidor (${msg}). Confira URL pública HTTPS e se ele está ligado.`);
  } finally { clearTimeout(timer); }
}

function qrFrom(json: unknown): string | null {
  const j = json as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  const raw = j?.base64 || j?.qrcode?.base64 || j?.qr || j?.code || j?.qrcode || null;
  if (typeof raw !== "string" || raw.length < 20) return null;
  return raw.startsWith("data:") ? raw : `data:image/png;base64,${raw.replace(/^data:image\/\w+;base64,/, "")}`;
}
function stateFrom(json: unknown): string {
  const j = json as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  return String(j?.instance?.state || j?.state || j?.status || j?.connectionStatus || "desconhecido");
}

export type UnofficialAction = "test" | "connect" | "status" | "send-test";

/** Executa ação real no servidor escolhido. Nada é simulado. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function runUnofficial(db: any, owner: string, cfg: WhatsappUnofficialConfig,
  action: UnofficialAction, phone = "") {
  if (!cfg.baseUrl) throw new Error("Salve a URL do servidor primeiro.");
  const key = await getKey(db, owner);
  const inst = encodeURIComponent(cfg.instance);
  let result: { status: number; ok: boolean; json: unknown; text: string };
  let qr: string | null = null;

  if (cfg.provider === "evolution") {
    if (action === "test") result = await call(cfg, key, "/instance/fetchInstances");
    else if (action === "status") result = await call(cfg, key, `/instance/connectionState/${inst}`);
    else if (action === "connect") {
      result = await call(cfg, key, "/instance/create", {
        method: "POST",
        body: JSON.stringify({ instanceName: cfg.instance, integration: "WHATSAPP-BAILEYS", qrcode: true }),
      });
      if (!result.ok) result = await call(cfg, key, `/instance/connect/${inst}`);
      qr = qrFrom(result.json);
    } else result = await call(cfg, key, `/message/sendText/${inst}`, {
      method: "POST", body: JSON.stringify({ number: phone, text: "Teste InVertex Solutions: conexão WhatsApp funcionando." }),
    });
  } else if (cfg.provider === "waha") {
    if (action === "test") result = await call(cfg, key, "/api/sessions");
    else if (action === "status") result = await call(cfg, key, `/api/sessions/${inst}`);
    else if (action === "connect") {
      result = await call(cfg, key, `/api/sessions/${inst}/start`, { method: "POST", body: "{}" });
      const qrRes = await call(cfg, key, `/api/${inst}/auth/qr`);
      qr = qrFrom(qrRes.json);
      if (!qr && qrRes.ok && qrRes.text.length > 100) qr = `data:image/png;base64,${qrRes.text}`;
    } else result = await call(cfg, key, "/api/sendText", {
      method: "POST", body: JSON.stringify({ session: cfg.instance, chatId: `${phone}@c.us`, text: "Teste InVertex Solutions: conexão WhatsApp funcionando." }),
    });
  } else if (cfg.provider === "wppconnect") {
    // WPPConnect: secretKey gera token da sessão; token autoriza o resto.
    if (!key) throw new Error("Cadastre a secretKey do WPPConnect primeiro.");
    const tokenRes = await call(cfg, null, `/api/${inst}/generate-token`, {
      method: "POST", body: JSON.stringify({ secretKey: key }),
    });
    const token = (tokenRes.json as Record<string, any> | null)?.token; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!tokenRes.ok || !token) {
      throw new Error(`WPPConnect recusou a secretKey (HTTP ${tokenRes.status}). Confira a chave do servidor.`);
    }
    const auth = { Authorization: `Bearer ${token}` };
    if (action === "test") result = await call(cfg, null, `/api/${inst}/status-session`, {}, auth);
    else if (action === "status") result = await call(cfg, null, `/api/${inst}/status-session`, {}, auth);
    else if (action === "connect") {
      result = await call(cfg, null, `/api/${inst}/start-session`, {
        method: "POST", body: JSON.stringify({ webhook: "" }),
      }, auth);
      qr = qrFrom(result.json);
      if (!qr) {
        const qrRes = await call(cfg, null, `/api/${inst}/qrcode-session`, {}, auth);
        qr = qrFrom(qrRes.json);
      }
    } else result = await call(cfg, null, `/api/${inst}/send-message`, {
      method: "POST", body: JSON.stringify({ phone, message: "Teste InVertex Solutions: conexão WhatsApp funcionando." }),
    }, auth);
  } else {
    // Worker Baileys próprio: contrato REST documentado na tela.
    if (action === "test") result = await call(cfg, key, "/health");
    else if (action === "status") result = await call(cfg, key, `/status?instance=${inst}`);
    else if (action === "connect") {
      result = await call(cfg, key, "/connect", { method: "POST", body: JSON.stringify({ instance: cfg.instance }) });
      qr = qrFrom(result.json);
    } else result = await call(cfg, key, "/send", {
      method: "POST", body: JSON.stringify({ instance: cfg.instance, number: phone, text: "Teste InVertex Solutions: conexão WhatsApp funcionando." }),
    });
  }

  if (!result.ok) {
    throw new Error(`Servidor respondeu HTTP ${result.status}. Confira URL, chave e instância/sessão.`);
  }
  return { state: stateFrom(result.json), qr };
}
