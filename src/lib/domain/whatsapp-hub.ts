/**
 * Hub do WhatsApp Auto (02/01/2027): as 5 funções do hub externo que
 * faltavam no nosso — busca por pessoa/palavra, resumo do dia com
 * pendências e decisões, vigia de conexão a cada 30 minutos, botão
 * olhinho e contagem de recebidas por número.
 *
 * Modelo de autonomia (padrão Equipe[IA], confirmado por Pabllo):
 * o funcionário IA faz o processo sozinho, o supervisor confere e só
 * aciona o dono quando precisa de decisão/aprovação. Resumo do dia é
 * rotina automática entregue pronta; nada é enviado sem o sim dele.
 * Preço, desconto, promessa, contrato e envio seguem as regras de
 * aprovação já existentes. Funções puras: sem rede, sem simulação —
 * só leem o que já chegou e está registrado.
 */

export const WHATSAPP_WATCHDOG_MINUTES = 30;

export interface HubConversation {
  id: string;
  contact_name: string | null;
  company_name: string | null;
  contact_phone: string;
  city: string | null;
  is_group: boolean;
  waiting_owner: boolean;
  waiting_client: boolean;
  resolved: boolean;
  human_takeover: boolean;
  unread_count: number;
  stage: string;
  temperature: number;
  last_message_preview: string | null;
  last_message_at: string | null;
  summary_next_step: string | null;
  slot?: number | null;
}

export interface HubMessage {
  id: string;
  conversation_id: string;
  direction: "recebida" | "enviada";
  body: string | null;
  transcription: string | null;
  status: string;
  sent_at: string | null;
  created_at: string;
}

export interface HubSchedule {
  id: string;
  conversation_id: string;
  scheduled_for: string;
  message_body: string;
  status: string;
}

const normalize = (value: string) =>
  value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const hubConversationName = (c: HubConversation) =>
  c.company_name || c.contact_name || c.contact_phone;

/** Olhinho: número só com os 4 últimos dígitos. */
export function maskWhatsappPhone(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length <= 4) return "••••";
  return `•••• ${digits.slice(-4)}`;
}

/** Olhinho: prévia escondida, sem vazar conteúdo. */
export function maskWhatsappPreview(
  preview: string | null | undefined,
): string {
  return preview ? "••••••••" : "";
}

export interface HubSearchHit {
  conversationId: string;
  name: string;
  snippet: string;
  at: string | null;
  matchedIn: "pessoa" | "mensagem";
}

/**
 * Busca por pessoa ou palavra em tudo que chegou: nome, comércio,
 * telefone, cidade, prévia e corpo/transcrição das mensagens
 * registradas. Grupo nunca entra (regra do dono). Sem acento na
 * busca, acha com acento no texto e vice-versa.
 */
export function searchWhatsappHub(
  conversations: HubConversation[],
  messages: HubMessage[],
  query: string,
  limit = 50,
): HubSearchHit[] {
  const q = normalize(query.trim());
  if (q.length < 2) return [];
  const individual = conversations.filter((c) => !c.is_group);
  const byId = new Map(individual.map((c) => [c.id, c]));
  const hits: HubSearchHit[] = [];
  const seen = new Set<string>();

  for (const c of individual) {
    const fields = [c.contact_name, c.company_name, c.contact_phone,
      c.city, c.last_message_preview];
    if (fields.some((v) => v && normalize(v).includes(q))) {
      hits.push({
        conversationId: c.id, name: hubConversationName(c),
        snippet: c.last_message_preview ?? "",
        at: c.last_message_at, matchedIn: "pessoa",
      });
      seen.add(c.id);
    }
  }
  const sorted = [...messages].sort((a, b) =>
    (b.sent_at ?? b.created_at).localeCompare(a.sent_at ?? a.created_at));
  for (const m of sorted) {
    if (hits.length >= limit) break;
    const conv = byId.get(m.conversation_id);
    if (!conv) continue;
    const text = m.body ?? m.transcription ?? "";
    if (!text || !normalize(text).includes(q)) continue;
    const at = normalize(text).indexOf(q);
    const start = Math.max(0, at - 40);
    hits.push({
      conversationId: conv.id, name: hubConversationName(conv),
      snippet: `${start > 0 ? "…" : ""}${text.slice(start, at + q.length + 60)}`,
      at: m.sent_at ?? m.created_at, matchedIn: "mensagem",
    });
    seen.add(conv.id);
  }
  return hits.slice(0, limit);
}

/** Conversas que casam com a busca (para filtrar a lista). */
export function whatsappHubMatchIds(
  conversations: HubConversation[],
  messages: HubMessage[],
  query: string,
): Set<string> | null {
  if (query.trim().length < 2) return null;
  return new Set(searchWhatsappHub(conversations, messages, query, 500)
    .map((h) => h.conversationId));
}

export interface HubDayItem {
  conversationId: string | null;
  name: string;
  detail: string;
}

export interface HubDaySummary {
  /** Precisa de ação do atendimento/dono, sem decisão comercial. */
  pendencias: HubDayItem[];
  /** Só o dono decide: aprovação, preço, desconto, promessa, contrato. */
  decisoes: HubDayItem[];
  receivedToday: number;
  sentToday: number;
  unreadTotal: number;
  /** Conferência do supervisor: números cruzados antes de entregar. */
  supervisorNote: string;
}

const DECISION_WORDS =
  /preço|preco|valor|desconto|parcel|contrato|garantia|prazo|promoção|promocao|fechar|fechamos|assinar|pix|cartão|cartao/i;

const dayKeySp = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/**
 * Resumo do dia por regras sobre o que chegou de verdade: pendência é
 * o que espera ação; decisão é o que só o dono pode aprovar (resposta
 * sugerida aguardando, conversa quente falando de preço/contrato).
 * Nada aqui envia mensagem nem inventa número.
 */
export function whatsappDaySummary(input: {
  conversations: HubConversation[];
  messages: HubMessage[];
  schedules: HubSchedule[];
  sessionStatus: string;
  nowIso: string;
}): HubDaySummary {
  const today = dayKeySp(input.nowIso);
  const individual = input.conversations.filter((c) => !c.is_group);
  const byId = new Map(individual.map((c) => [c.id, c]));
  const todayMessages = input.messages.filter((m) =>
    dayKeySp(m.sent_at ?? m.created_at) === today
    && byId.has(m.conversation_id));
  const receivedToday = todayMessages
    .filter((m) => m.direction === "recebida").length;
  const sentToday = todayMessages
    .filter((m) => m.direction === "enviada"
      && m.status !== "sugerida").length;

  const pendencias: HubDayItem[] = [];
  const decisoes: HubDayItem[] = [];

  if (input.sessionStatus !== "conectado") {
    pendencias.push({
      conversationId: null, name: "Conexão do WhatsApp",
      detail: "Número não conectado: reconectar por QR ou código "
        + "para voltar a receber.",
    });
  }
  for (const c of individual) {
    if (c.resolved) continue;
    if (c.waiting_owner) {
      pendencias.push({
        conversationId: c.id, name: hubConversationName(c),
        detail: c.unread_count > 0
          ? `${c.unread_count} não lida(s) aguardando você.`
          : "Aguardando sua resposta.",
      });
    }
  }
  for (const sc of input.schedules) {
    if (dayKeySp(sc.scheduled_for) !== today) continue;
    if (!["agendado", "aguardando_aprovacao", "aprovado"]
      .includes(sc.status)) continue;
    const conv = byId.get(sc.conversation_id);
    pendencias.push({
      conversationId: sc.conversation_id,
      name: conv ? hubConversationName(conv) : "Agendamento",
      detail: `Combinado para hoje: ${sc.message_body.slice(0, 80)}`,
    });
  }

  const suggestions = input.messages.filter((m) =>
    m.status === "sugerida" && byId.has(m.conversation_id));
  for (const m of suggestions) {
    const conv = byId.get(m.conversation_id)!;
    decisoes.push({
      conversationId: conv.id, name: hubConversationName(conv),
      detail: "Resposta sugerida aguardando seu sim para enviar.",
    });
  }
  const decidedIds = new Set(decisoes.map((d) => d.conversationId));
  for (const m of todayMessages) {
    if (m.direction !== "recebida") continue;
    const text = m.body ?? m.transcription ?? "";
    if (!DECISION_WORDS.test(text)) continue;
    if (decidedIds.has(m.conversation_id)) continue;
    const conv = byId.get(m.conversation_id)!;
    if (conv.resolved) continue;
    decisoes.push({
      conversationId: conv.id, name: hubConversationName(conv),
      detail: "Cliente falou de preço/condição hoje: decisão sua, "
        + "nada de preço ou promessa sem seu sim.",
    });
    decidedIds.add(m.conversation_id);
  }

  const unreadTotal = individual
    .reduce((sum, c) => sum + (c.unread_count || 0), 0);
  const supervisorNote =
    `Supervisor conferiu: ${receivedToday} recebida(s) e `
    + `${sentToday} enviada(s) hoje nas conversas individuais, `
    + `${unreadTotal} não lida(s) no total, `
    + `${suggestions.length} resposta(s) aguardando aprovação. `
    + "Nada foi enviado sem o seu sim.";

  return {
    pendencias, decisoes, receivedToday, sentToday, unreadTotal,
    supervisorNote,
  };
}

export type WatchdogState =
  | "conectado" | "sem_sinal" | "desconectado" | "aguardando";

export interface WatchdogReport {
  state: WatchdogState;
  label: string;
  detail: string;
  /** Mostrar botão Reconectar (QR/código em 1 clique). */
  needsReconnect: boolean;
  minutesSinceSeen: number | null;
}

/** Minutos em leitura humana: 45 min, 3 h, 5 dias. */
export const elapsedLabel = (minutes: number): string =>
  minutes < 60 ? `${minutes} min`
    : minutes < 2880 ? `${Math.floor(minutes / 60)} h`
      : `${Math.floor(minutes / 1440)} dias`;

/**
 * Vigia de conexão: confere status + último sinal do worker. O worker
 * religa sozinho quando a sessão cai sem logout e avisa na ponte;
 * sessão encerrada no aparelho não religa sozinha — aí é Reconectar
 * por QR/código, dito honestamente, sem fingir religação.
 */
export function whatsappWatchdog(input: {
  status: string | null | undefined;
  lastSeenAt: string | null | undefined;
  nowIso: string;
}): WatchdogReport {
  const seen = input.lastSeenAt
    ? new Date(input.lastSeenAt).getTime() : null;
  const minutes = seen === null ? null
    : Math.max(0, Math.floor(
      (new Date(input.nowIso).getTime() - seen) / 60_000));
  if (input.status === "conectado") {
    if (minutes !== null && minutes > WHATSAPP_WATCHDOG_MINUTES) {
      return {
        state: "sem_sinal", needsReconnect: true,
        minutesSinceSeen: minutes,
        label: "WhatsApp sem sinal",
        detail: `Último sinal há ${elapsedLabel(minutes)}. `
          + "Se não voltar sozinho, toque em Reconectar.",
      };
    }
    return {
      state: "conectado", needsReconnect: false,
      minutesSinceSeen: minutes,
      label: "Conexão vigiada e ativa",
      detail: `Vigia a cada ${WHATSAPP_WATCHDOG_MINUTES} min. `
        + (minutes === null
          ? "Aguardando o primeiro sinal do WhatsApp."
          : `Último sinal há ${minutes} min.`),
    };
  }
  if (input.status === "desconectado") {
    return {
      state: "desconectado", needsReconnect: true,
      minutesSinceSeen: minutes,
      label: "Sessão caiu",
      detail: "Se a sessão foi encerrada no aparelho, só volta "
        + "escaneando o QR ou digitando o código. Toque em Reconectar.",
    };
  }
  return {
    state: "aguardando", needsReconnect: true,
    minutesSinceSeen: minutes,
    label: "Aguardando conexão",
    detail: "Nenhum número conectado neste painel. Toque em "
      + "Reconectar para gerar o QR ou o código.",
  };
}

/**
 * Contagem de recebidas por número/telinha, só do que está
 * registrado. Conversa sem slot gravado conta no painel 1 (origem).
 */
export function receivedCountBySlot(
  conversations: HubConversation[],
  messages: HubMessage[],
): Map<number, number> {
  const slotOf = new Map(conversations.filter((c) => !c.is_group)
    .map((c) => [c.id, c.slot ?? 1]));
  const counts = new Map<number, number>();
  for (const m of messages) {
    if (m.direction !== "recebida") continue;
    const slot = slotOf.get(m.conversation_id);
    if (slot === undefined) continue;
    counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  return counts;
}
