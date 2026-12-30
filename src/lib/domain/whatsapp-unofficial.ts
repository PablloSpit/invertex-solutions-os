export const WHATSAPP_UNOFFICIAL_PROVIDERS = [
  { id: "evolution", label: "Evolution API", hint: "Servidor Evolution (Oracle/VPS). URL pública HTTPS + apikey global ou da instância." },
  { id: "waha", label: "WAHA", hint: "Servidor WAHA. URL pública HTTPS + X-Api-Key (se configurada)." },
  { id: "wppconnect", label: "WPPConnect Server", hint: "Servidor WPPConnect. URL pública HTTPS + secretKey do servidor." },
  { id: "baileys", label: "Baileys (worker próprio)", hint: "Baileys é biblioteca, não servidor: aponte para seu worker REST com /health, /status, /qr e /send." },
] as const;
export type WhatsappUnofficialProvider = typeof WHATSAPP_UNOFFICIAL_PROVIDERS[number]["id"];
export interface WhatsappUnofficialConfig {
  provider: WhatsappUnofficialProvider;
  baseUrl: string;
  instance: string;
  enabled: boolean;
  hasKey: boolean;
  status: string;
  lastTest: string | null;
}
export const EMPTY_WHATSAPP_UNOFFICIAL: WhatsappUnofficialConfig = {
  provider: "evolution", baseUrl: "", instance: "invertex", enabled: false,
  hasKey: false, status: "não conectado", lastTest: null,
};
export function parseWhatsappUnofficial(value: unknown): WhatsappUnofficialConfig {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const provider = WHATSAPP_UNOFFICIAL_PROVIDERS.some((p) => p.id === v.provider)
    ? v.provider as WhatsappUnofficialProvider : "evolution";
  return {
    provider,
    baseUrl: typeof v.baseUrl === "string" ? v.baseUrl : "",
    instance: typeof v.instance === "string" && v.instance ? v.instance : "invertex",
    enabled: Boolean(v.enabled), hasKey: Boolean(v.hasKey),
    status: typeof v.status === "string" ? v.status : "não conectado",
    lastTest: typeof v.lastTest === "string" ? v.lastTest : null,
  };
}
/** Só HTTPS público: o servidor roda fora (Oracle/VPS), nunca localhost/rede interna. */
export function validWhatsappBaseUrl(raw: string): string {
  let url: URL;
  try { url = new URL(raw.trim()); } catch { throw new Error("URL do servidor inválida."); }
  if (url.protocol !== "https:") throw new Error("Use a URL pública HTTPS do servidor (Oracle/VPS com domínio e certificado).");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host === "169.254.169.254"
    || /^10\./.test(host) || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === "::1") {
    throw new Error("Endereço interno não é aceito. Use o domínio público HTTPS do servidor.");
  }
  return url.origin + url.pathname.replace(/\/$/, "");
}
export function cleanInstance(raw: string): string {
  const value = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 60);
  if (!value) throw new Error("Informe o nome da instância/sessão.");
  return value;
}
export function cleanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) throw new Error("Telefone de teste inválido (DDI+DDD+número).");
  return digits;
}
