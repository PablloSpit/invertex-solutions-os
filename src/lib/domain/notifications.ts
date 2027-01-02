/**
 * Notificações push (Web Push) — domínio puro, sem rede nem banco.
 *
 * Eventos que avisam no celular/computador:
 * - busca pronta para aprovação (dono da busca);
 * - venda fechada por contrato, dizendo quem vendeu (Pabllo/Matheus);
 * - lead respondeu ou ficou interessado;
 * - follow-up vencido perguntando se o cliente respondeu (link direto
 *   para o lead com as opções abertas).
 *
 * O payload é pequeno de propósito: título, corpo curto, destino e tipo.
 * Nunca leva telefone, e-mail ou dado sensível do lead/cliente.
 */

export type PushEventType = "busca_pronta" | "venda" | "lead_respondeu" | "lead_interessado" | "lead_followup" | "oferta_escalando" | "oferta_parou" | "oferta_preco" | "pagamento_cakto" | "cobranca_mensalidade" | "whatsapp_ia" | "whatsapp_autorizacao" | "contrato" | "tarefa" | "aviso" | "orcamento";

/** Configuração definida pelo Pabllo em 28/12/2026: os dois sócios
 * recebem tudo; venda/pagamento com som de caixa e sempre toca;
 * silêncio das 22h às 7h (America/Sao_Paulo) para o restante. */
export function isSaleOrPayment(type: PushEventType): boolean {
  return type === "venda" || type === "pagamento_cakto";
}

export function saoPauloHour(now = new Date()): number {
  return Number(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23",
  }).format(now));
}

/** Silêncio 22h–7h: só venda/pagamento (e aviso manual da Central) toca. */
export function pushSilenced(type: PushEventType, now = new Date(), manual = false): boolean {
  if (manual || isSaleOrPayment(type) || type === "aviso") return false;
  const hour = saoPauloHour(now);
  return hour >= 22 || hour < 7;
}

/** Ícone da notificação (Pabllo 28/12/2026): só WhatsApp IA leva a
 * logo do WhatsApp; todo o resto leva a logo da InVertex. */
export function pushIconFor(type: PushEventType | string): "whatsapp" | "invertex" {
  return type === "whatsapp_ia" ? "whatsapp" : "invertex";
}

/** Grupo no Android (Pabllo 28/12/2026): WhatsApp IA separado do
 * restante (vendas, contratos, leads, cobrança, tarefa, sistema). */
export function pushGroupFor(type: PushEventType | string):
  { key: "whatsapp_ia" | "invertex"; title: string } {
  return type === "whatsapp_ia"
    ? { key: "whatsapp_ia", title: "WhatsApp IA" }
    : { key: "invertex", title: "InVertex Solutions" };
}

export interface PushPayload {
  type: PushEventType;
  title: string;
  body: string;
  /** Caminho interno aberto ao tocar na notificação. */
  url: string;
  /** Agrupa/substitui notificações do mesmo assunto no aparelho. */
  tag: string;
  /** Aviso manual da Central: respeita audiência e sempre toca. */
  manual?: boolean;
  /** Decisão de um sócio: não vai para o outro. */
  ownerOnly?: boolean;
}

const clean = (value: string | null | undefined, fallback: string): string => {
  const text = (value ?? "").trim().replace(/\s+/g, " ");
  return text ? text.slice(0, 80) : fallback;
};

const brl = (value: number | null | undefined): string | null => {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
};

/** Busca automática/manual terminou: lote aguardando aprovação do dono. */
export function searchReadyPayload(input: {
  batchId: string;
  leadCount: number;
  niche?: string | null;
  city?: string | null;
}): PushPayload {
  const where = [clean(input.niche, ""), clean(input.city, "")].filter(Boolean).join(" · ");
  const count = Math.max(0, Math.floor(input.leadCount));
  return {
    type: "busca_pronta",
    title: "Busca pronta para aprovação",
    body: `${count} lead(s) aguardando sua aprovação${where ? ` — ${where}` : ""}. Nada foi enviado.`,
    url: "/buscar",
    tag: `busca:${input.batchId}`,
  };
}

/** Venda fechada (contrato gerado): diz quem vendeu. */
export function salePayload(input: {
  contractId: string;
  sellerName?: string | null;
  companyName?: string | null;
  totalAmount?: number | null;
}): PushPayload {
  const seller = clean(input.sellerName, "A equipe");
  const company = clean(input.companyName, "");
  const amount = brl(input.totalAmount);
  const detail = [company, amount].filter(Boolean).join(" · ");
  return {
    type: "venda",
    title: `Venda fechada — ${seller} vendeu`,
    body: detail ? `${detail}. Contrato gerado no sistema.` : "Contrato gerado no sistema.",
    url: "/contratos",
    tag: `venda:${input.contractId}`,
  };
}

/** Lead respondeu ou ficou interessado (registrado manualmente na tela). */
export function leadStatusPayload(input: {
  leadId: string;
  companyName?: string | null;
  status: "respondeu" | "interessado";
}): PushPayload {
  const company = clean(input.companyName, "Um lead");
  const interested = input.status === "interessado";
  return {
    type: interested ? "lead_interessado" : "lead_respondeu",
    title: interested ? "Lead interessado" : "Lead respondeu",
    body: interested
      ? `${company} está interessado. Veja o próximo passo em Leads.`
      : `${company} respondeu. Veja a conversa e registre o próximo passo.`,
    url: leadResponseUrl(input.leadId),
    tag: `lead:${input.leadId}:${input.status}`,
  };
}

/** Link direto que abre o lead já com as opções de resposta. */
export function leadResponseUrl(leadId: string): string {
  return `/leads?lead=${encodeURIComponent(leadId)}&acao=resposta`;
}

/**
 * Follow-up vencido (Pabllo 2026-12-18): o sistema pergunta se o cliente
 * respondeu; tocar abre o aplicativo direto no lead, com as opções
 * respondeu / não respondeu / interessado / não quis.
 */
export function followUpDuePayload(input: {
  leadId: string;
  companyName?: string | null;
  attempts?: number | null;
}): PushPayload {
  const company = clean(input.companyName, "O cliente");
  const attempts = input.attempts != null && input.attempts > 0
    ? ` Tentativa ${Math.floor(input.attempts)} de 3.` : "";
  return {
    type: "lead_followup",
    title: `${company} respondeu?`,
    body: `Follow-up vencido.${attempts} Toque para marcar: respondeu, não respondeu, interessado ou não quis.`,
    url: leadResponseUrl(input.leadId),
    tag: `lead-followup:${input.leadId}`,
  };
}

/** Alerta de pagamento Cakto (recusado/chargeback/reembolso) aos sócios. */
export function caktoPaymentAlertPayload(input: {
  externalId: string;
  title: string;
  amountLabel: string;
}): PushPayload {
  return {
    type: "pagamento_cakto",
    title: input.title,
    body: `${input.amountLabel} · pedido ${input.externalId}. Veja no Financeiro.`,
    url: "/financeiro",
    tag: `cakto:${input.externalId}:${input.title}`,
  };
}

/**
 * Lembrete de cobrança de mensalidade (26/12/2026): avisa o dono da
 * venda no celular e no desktop/notebook (push existente). Tocar abre
 * Cobranças, onde o botão abre o WhatsApp com a mensagem pronta.
 * Em modo conferência (Cakto cobra sozinha), o texto não pede cobrança.
 */
export function billingDuePayload(input: {
  reminderId: string;
  customerName?: string | null;
  serviceLabel: string;
  monthlyCents?: number | null;
  dueOn: string;
  timing: "amanha" | "hoje" | "vencido";
  kind: "cobranca" | "conferencia";
}): PushPayload {
  const customer = clean(input.customerName, "Cliente");
  const value = input.monthlyCents != null
    ? brl(input.monthlyCents / 100) : null;
  const detail = [input.serviceLabel, value ? `${value}/mês` : null]
    .filter(Boolean).join(" · ");
  const when = input.timing === "amanha" ? "vence amanhã"
    : input.timing === "hoje" ? "vence hoje" : "está vencida";
  return {
    type: "cobranca_mensalidade",
    title: input.kind === "conferencia"
      ? `Conferir mensalidade — ${customer}`
      : `Cobrar mensalidade — ${customer}`,
    body: input.kind === "conferencia"
      ? `${detail} ${when} (${input.dueOn.split("-").reverse().join("/")}). A Cakto cobra sozinha: só confira se caiu.`
      : `${detail} ${when} (${input.dueOn.split("-").reverse().join("/")}). Toque para abrir a cobrança com a mensagem pronta.`,
    url: "/cobrancas",
    tag: `cobranca:${input.reminderId}`,
  };
}

/** Chave de deduplicação do evento (uma notificação por fato, sem repetir). */
export function pushEventKey(payload: PushPayload, discriminator = ""): string {
  return discriminator ? `${payload.tag}:${discriminator}` : payload.tag;
}

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  deviceLabel?: string;
}

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/**
 * Valida a assinatura que o navegador devolve (PushSubscription.toJSON()).
 * Endpoint precisa ser HTTPS de um serviço de push; chaves em base64url
 * com tamanhos plausíveis (p256dh = ponto EC de 65 bytes, auth = 16 bytes).
 */
export function validatePushSubscription(raw: unknown):
  | { ok: true; value: PushSubscriptionInput }
  | { ok: false; error: string } {
  const body = (raw ?? {}) as Record<string, unknown>;
  const keys = (body.keys ?? {}) as Record<string, unknown>;
  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  const p256dh = typeof keys.p256dh === "string" ? keys.p256dh.trim()
    : typeof body.p256dh === "string" ? body.p256dh.trim() : "";
  const auth = typeof keys.auth === "string" ? keys.auth.trim()
    : typeof body.auth === "string" ? body.auth.trim() : "";

  let url: URL;
  try { url = new URL(endpoint); } catch {
    return { ok: false, error: "Endpoint de notificação inválido." };
  }
  if (url.protocol !== "https:" || endpoint.length > 2048) {
    return { ok: false, error: "Endpoint de notificação inválido." };
  }
  // 65 bytes -> 87/88 chars base64url; 16 bytes -> 22/24 chars.
  if (!BASE64URL.test(p256dh) || p256dh.length < 80 || p256dh.length > 120) {
    return { ok: false, error: "Chave do aparelho inválida." };
  }
  if (!BASE64URL.test(auth) || auth.length < 16 || auth.length > 64) {
    return { ok: false, error: "Segredo do aparelho inválido." };
  }
  const userAgent = typeof body.userAgent === "string"
    ? body.userAgent.slice(0, 300) : undefined;
  const deviceLabel = typeof body.deviceLabel === "string"
    ? body.deviceLabel.trim().slice(0, 80) || undefined : undefined;
  return { ok: true, value: { endpoint, p256dh, auth, userAgent, deviceLabel } };
}

/** Rótulo amigável do aparelho a partir do user agent (sem rastrear nada). */
export function deviceLabelFromUserAgent(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  if (/android/i.test(ua)) return "Celular Android";
  if (/macintosh|mac os/i.test(ua)) return "Mac (desktop/notebook)";
  if (/windows/i.test(ua)) return "Windows (desktop/notebook)";
  if (/linux/i.test(ua)) return "Linux (desktop/notebook)";
  return "Este aparelho";
}

/** Preferência do som de venda neste aparelho (localStorage). */
export const SALE_SOUND_PREF_KEY = "invertex:som-venda";
export function saleSoundEnabled(stored: string | null | undefined): boolean {
  return stored !== "off"; // padrão: ligado
}

/**
 * Pop-up pós-login (Pabllo 2026-12-17): ao instalar/abrir o PWA, primeiro
 * login; depois do login, pop-up para ativar notificações e som — uma vez
 * por aparelho. Se já ativado, nunca repete; se adiar ("Depois"), lembra
 * de novo depois de alguns dias.
 */
export const NOTIF_PROMPT_ACTIVATED_KEY = "invertex:notif-prompt-ativado";
export const NOTIF_PROMPT_SNOOZED_KEY = "invertex:notif-prompt-adiado-ate";
export const NOTIF_PROMPT_SNOOZE_DAYS = 3;

export function notificationPromptSnoozeUntil(nowMs: number): number {
  return nowMs + NOTIF_PROMPT_SNOOZE_DAYS * 24 * 60 * 60 * 1000;
}

export function shouldShowNotificationPrompt(input: {
  /** Aparelho já recebe push (assinatura registrada no servidor). */
  deviceRegistered: boolean;
  /** Marca local de que já ativou pelo pop-up neste aparelho. */
  activatedStored: string | null | undefined;
  /** Até quando o "Depois" adia o pop-up (timestamp em texto). */
  snoozedUntilStored: string | null | undefined;
  nowMs: number;
}): boolean {
  if (input.deviceRegistered) return false;
  if (input.activatedStored) return false;
  const snoozedUntil = Number(input.snoozedUntilStored);
  if (Number.isFinite(snoozedUntil) && snoozedUntil > input.nowMs) return false;
  return true;
}

/** Oferta favorita começou a escalar (5+ anúncios ativos). */
export function offerEscalandoPayload(input: {
  offerId: string;
  offerName?: string | null;
  activeAds?: number | null;
}): PushPayload {
  const name = clean(input.offerName, "Uma oferta favorita");
  const ads = input.activeAds != null && input.activeAds > 0
    ? ` Agora são ${Math.floor(input.activeAds)} anúncios ativos.` : "";
  return {
    type: "oferta_escalando",
    title: "Oferta favorita escalando",
    body: `${name} começou a escalar.${ads}`,
    url: "/espiao-ticket",
    tag: `oferta-escalando:${input.offerId}`,
  };
}

/** Oferta favorita mudou de preço conferido (comparação só com preço real anterior). */
export function offerPriceChangedPayload(input: {
  offerId: string;
  offerName?: string | null;
  previousPrice?: number | null;
  price?: number | null;
}): PushPayload {
  const name = clean(input.offerName, "Uma oferta favorita");
  const before = brl(input.previousPrice);
  const now = brl(input.price);
  const detail = before && now ? `: de ${before} para ${now}.` : now ? `: agora ${now}.` : ".";
  return {
    type: "oferta_preco",
    title: "Preço de oferta favorita mudou",
    body: `${name} mudou de preço${detail}`,
    url: "/espiao-ticket",
    tag: `oferta-preco:${input.offerId}`,
  };
}

/** Oferta favorita parou de anunciar (queda). */
export function offerStoppedPayload(input: {
  offerId: string;
  offerName?: string | null;
}): PushPayload {
  const name = clean(input.offerName, "Uma oferta favorita");
  return {
    type: "oferta_parou",
    title: "Oferta favorita parou de anunciar",
    body: `${name} não tem mais anúncios ativos na última conferência.`,
    url: "/espiao-ticket",
    tag: `oferta-parou:${input.offerId}`,
  };
}

/** APK Android: WebView não tem Push API; o app busca avisos novos. */
export function isInVertexApk(userAgent: string | null | undefined): boolean {
  return /InVertexApp\//.test(userAgent ?? "");
}

const APK_DEVICE_ID = /^[A-Za-z0-9_-]{8,80}$/;

/** Valida o registro de aparelho do APK (id gerado no próprio aparelho). */
export function validateApkDevice(raw: unknown):
  | { ok: true; value: { deviceId: string; deviceLabel: string } }
  | { ok: false; error: string } {
  const body = (raw ?? {}) as Record<string, unknown>;
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (!APK_DEVICE_ID.test(deviceId)) {
    return { ok: false, error: "Aparelho inválido. Atualize o aplicativo e tente de novo." };
  }
  const deviceLabel = typeof body.deviceLabel === "string"
    ? body.deviceLabel.trim().slice(0, 80) || "Celular Android (app)"
    : "Celular Android (app)";
  return { ok: true, value: { deviceId, deviceLabel } };
}

/** Cursor `since` do APK: ISO válido ou null (primeira busca). */
export function parseApkSince(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const time = Date.parse(raw);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
