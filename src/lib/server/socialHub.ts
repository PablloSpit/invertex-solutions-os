import { createClient as adminClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  decryptSecret, encryptSecret, vaultConfigured, type EncryptedSecret,
} from "@/lib/server/products";
import { parseSocialHub, type SocialHubConfig } from "@/lib/domain/socialHub";

/**
 * Social Media Hub isolado por sócio.
 * A configuração inteira fica cifrada no servidor, numa chave por dono.
 * A API sempre usa o profile da sessão; nunca aceita owner vindo do navegador.
 */
export function socialAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key
    ? adminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;
}

const configKey = (owner: string) => `social_media_hub:${owner}`;

export async function loadSocialHub(
  db: SupabaseClient, owner: string, ownerEmail: string,
): Promise<SocialHubConfig> {
  const { data, error } = await db.from("settings")
    .select("value").eq("key", configKey(owner)).maybeSingle();
  if (error) throw error;
  if (!data?.value) return parseSocialHub(null, ownerEmail);
  const raw = data.value as { encrypted?: EncryptedSecret };
  if (!raw.encrypted) return parseSocialHub(data.value, ownerEmail);
  return parseSocialHub(JSON.parse(decryptSecret(raw.encrypted)), ownerEmail);
}

export async function saveSocialHub(
  db: SupabaseClient, owner: string, ownerEmail: string, input: unknown,
): Promise<SocialHubConfig> {
  if (!vaultConfigured()) {
    throw new Error("Falta uma configuração do servidor para salvar. Avise o administrador.");
  }
  const config = parseSocialHub(input, ownerEmail);
  const isPablo = /pabllo|pablo/i.test(ownerEmail);
  if (!isPablo && config.accounts.some((a) =>
    a.handle.toLowerCase() === "invertexsolutions")) {
    throw new Error("A conta @invertexsolutions fica somente na operação do Pablo.");
  }
  const { error } = await db.from("settings").upsert({
    key: configKey(owner),
    value: { encrypted: encryptSecret(JSON.stringify(config)) },
    updated_by: owner,
  });
  if (error) throw error;
  return config;
}

/**
 * Webhook Cakto -> cliente Makers no Hub do sócio dono da venda.
 * Liga assinatura/cliente sem duplicar: casa por assinatura, cliente do
 * CRM, e-mail, WhatsApp ou nome exato (só único); sem match e com
 * ativação, cria o cliente em onboarding. Cancelar/pausar/atrasar
 * reflete no status. Devolve o que fez, para o webhook registrar.
 */
export async function syncMakersClientFromCakto(
  db: SupabaseClient,
  input: {
    ownerId: string; ownerEmail: string; packageId: string;
    action: "ativar" | "atrasar" | "pausar" | "cancelar";
    /** null = venda por contrato, ainda sem assinatura na Cakto. */
    subscriptionExternalId: string | null;
    crmClientId: string | null;
    businessName: string | null; contactName: string | null;
    email: string | null; whatsapp: string | null;
  },
): Promise<string> {
  const config = await loadSocialHub(db, input.ownerId, input.ownerEmail);
  const digits = (v: string | null) => (v ?? "").replace(/\D/g, "");
  const plain = (v: string | null) => (v ?? "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const unique = <T,>(hits: T[]): T | null => hits.length === 1 ? hits[0] : null;
  const fromContract = input.subscriptionExternalId === null;
  const client = (fromContract ? null : unique(config.clients.filter(
    (c) => c.caktoSubscriptionId === input.subscriptionExternalId)))
    ?? (input.crmClientId ? unique(config.clients.filter(
      (c) => c.crmClientId === input.crmClientId)) : null)
    ?? (input.email ? unique(config.clients.filter(
      (c) => c.email.toLowerCase() === input.email!.toLowerCase())) : null)
    ?? (digits(input.whatsapp) ? unique(config.clients.filter(
      (c) => digits(c.whatsapp) === digits(input.whatsapp))) : null)
    ?? (plain(input.businessName) ? unique(config.clients.filter(
      (c) => plain(c.businessName) === plain(input.businessName))) : null);
  const status = input.action === "cancelar" ? "encerrado" as const
    : input.action === "ativar" ? null : "pausado" as const;
  let result: string;
  if (client) {
    client.packageId = input.packageId;
    if (input.subscriptionExternalId) {
      client.caktoSubscriptionId = input.subscriptionExternalId;
    }
    if (input.crmClientId) client.crmClientId = input.crmClientId;
    if (input.email && !client.email) client.email = input.email;
    if (input.whatsapp && !client.whatsapp) {
      client.whatsapp = digits(input.whatsapp);
    }
    client.status = status
      ?? (client.status === "captacao" || client.status === "encerrado"
        || client.status === "pausado" ? "onboarding" : client.status);
    result = `cliente Makers atualizado (${client.businessName})`;
  } else if (input.action === "ativar"
    && (input.businessName || input.contactName)) {
    config.clients.unshift({
      id: `cliente-makers-${Date.now()}`,
      businessName: input.businessName ?? input.contactName ?? "Cliente Makers",
      contactName: input.contactName ?? "", handle: "",
      packageId: input.packageId, status: "onboarding",
      objective: "", offer: "", keyword: "",
      whatsapp: digits(input.whatsapp), tone: "", audience: "",
      materialNotes: "", crmClientId: input.crmClientId ?? "",
      email: input.email ?? "",
      caktoSubscriptionId: input.subscriptionExternalId ?? "",
      nextReportOn: "",
      notes: fromContract ? "Criado ao fechar o contrato."
        : "Criado ao ativar a assinatura Makers na Cakto.", metaPartnerStatus: "nao_solicitado",
    });
    result = "cliente Makers criado em onboarding";
  } else {
    return "sem cliente Makers correspondente (nada criado)";
  }
  config.events.unshift({
    id: `evento-cakto-${Date.now()}`, at: new Date().toISOString(),
    accountId: "", type: fromContract ? "contrato_makers" : "cakto_makers",
    detail: `${fromContract ? "Contrato" : "Assinatura"} Makers ${input.action}: ${result}.`,
    status: input.action,
  });
  config.events = config.events.slice(0, 300);
  await saveSocialHub(db, input.ownerId, input.ownerEmail, config);
  return result;
}
