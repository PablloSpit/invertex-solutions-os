import { addDays, daysBetween, err, ok, type Lead, type LeadStatus, type Result, type SearchBatch } from "./types.ts";

/** Recusas até bloquear de vez: 1ª e 2ª reativam em 60 dias; 3ª bloqueia. */
export const MAX_REFUSALS = 3;
export const REFUSAL_REACTIVATION_DAYS = 60;

/** Bloqueado permanente: status bloqueado/nunca abordar ou 3 recusas. */
export function isBlockedLead(lead: Pick<Lead, "status" | "refusalCount">): boolean {
  return lead.status === "nunca_abordar" || lead.status === "bloqueado"
    || (lead.refusalCount ?? 0) >= MAX_REFUSALS;
}

/** Chaves de otherLinks que registram direct/perfil da rede como contato. */
export const SOCIAL_CONTACT_KEYS = [
  "perfil_url", "perfilUrl", "direct_url", "directUrl", "contato_rede",
  "contatoRede", "facebook_url", "threads_url", "profile_url",
] as const;

/** Direct/perfil da rede registrado em otherLinks (contato válido social). */
export function socialContactUrl(
  otherLinks?: Record<string, unknown> | null,
): string | null {
  for (const key of SOCIAL_CONTACT_KEYS) {
    const value = otherLinks?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/** Elegibilidade antes do lote: atividade ≤7 dias (Facebook ≤48h em search.ts; Google Maps sem exigência de data, decisão de Pabllo em 19/12/2026), contato e não bloqueado. */
export function leadEligibility(lead: Lead, nowIso: string): Result<Lead> {
  if (isBlockedLead(lead)) {
    return err("Lead na lista Nunca abordar/bloqueado: nunca volta para lote nem reativação.");
  }
  const hasContact = Boolean(
    lead.phone || lead.email || lead.instagramUrl
    || socialContactUrl(lead.otherLinks),
  );
  if (!hasContact) return err("Sem telefone, e-mail ou direct/perfil confirmado: descartado antes do lote.");
  if (lead.source !== "google_maps" && !lead.lastActivityAt) return err("Sem data de última atividade confirmada: descartado antes do lote.");
  if (lead.source !== "google_maps" && lead.lastActivityAt && daysBetween(lead.lastActivityAt, nowIso) > 7) {
    return err("Última atividade há mais de 7 dias: perfil inativo para esta busca.");
  }
  return ok(lead);
}

/**
 * ANTI-REPETIÇÃO NA BUSCA (regra de Pabllo): lead que já existe no sistema
 * NUNCA volta em busca nova — mesma cidade/nicho, uma semana depois, tanto
 * faz. Vale para qualquer status, inclusive bloqueado, nunca abordar e
 * arquivado: quem já foi prospectado, chamou, recusou ou foi descartado
 * não reaparece. A comparação é por chaves de identidade normalizadas:
 * telefone, e-mail, Instagram, domínio do site, empresa+cidade e
 * external_lead_id. A ponte das Muses consulta antes de devolver
 * (POST /api/agent/check-leads) e a aprovação do lote barra de novo
 * (approve_batch no banco + camada de dados) — defesa em profundidade.
 */
export interface LeadIdentity {
  companyName?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
  instagramUrl?: string | null;
  website?: string | null;
  externalLeadId?: string | null;
  /** Perfil/direct da rede (otherLinks.perfil_url etc.) também identifica. */
  otherLinks?: Record<string, unknown> | null;
}

/** Telefone BR normalizado: só DDD+número, sem +55, sem zero de tronco. */
export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("55") && digits.length >= 12) digits = digits.slice(2);
  if (digits.startsWith("0") && digits.length >= 11) digits = digits.slice(1);
  return digits.length >= 10 && digits.length <= 11 ? digits : null;
}

export function normalizeEmail(email?: string | null): string | null {
  const value = email?.trim().toLowerCase();
  return value && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? value : null;
}

const INSTAGRAM_RESERVED = new Set([
  "p", "reel", "reels", "explore", "stories", "accounts", "direct", "tv", "about",
]);

/** Handle do Instagram a partir de URL, @usuário ou usuário puro. */
export function normalizeInstagram(value?: string | null): string | null {
  if (!value) return null;
  let handle = value.trim().toLowerCase();
  handle = handle.replace(/^https?:\/\//, "").replace(/^www\./, "");
  if (handle.startsWith("instagram.com/")) handle = handle.slice("instagram.com/".length);
  handle = handle.split(/[/?#]/)[0].replace(/^@/, "");
  if (!/^[a-z0-9._]{2,30}$/.test(handle) || INSTAGRAM_RESERVED.has(handle)) return null;
  return handle;
}

/** Domínios compartilhados não identificam empresa (muita gente no mesmo). */
const SHARED_DOMAINS = new Set([
  "instagram.com", "facebook.com", "fb.com", "linktr.ee", "wa.me",
  "whatsapp.com", "api.whatsapp.com", "google.com", "maps.google.com",
  "goo.gl", "bit.ly", "youtube.com", "tiktok.com", "threads.net",
]);

/** Domínio do site normalizado, sem www e sem caminho. */
export function normalizeDomain(website?: string | null): string | null {
  if (!website) return null;
  let host = website.trim().toLowerCase();
  host = host.replace(/^https?:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || SHARED_DOMAINS.has(host)) return null;
  return host;
}

/** Texto comparável: sem acento, sem pontuação, sem sufixo jurídico. */
export function normalizeText(value?: string | null): string | null {
  if (!value) return null;
  const text = value
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/\b(ltda|me|epp|eireli|sa|s a|mei)\b/g, " ")
    .replace(/\s{2,}/g, " ").trim();
  return text || null;
}

/** URL de perfil/direct normalizada para identidade (sem protocolo/www). */
export function normalizeProfileUrl(value?: string | null): string | null {
  if (!value) return null;
  const url = value.trim().toLowerCase()
    .replace(/^https?:\/\//, "").replace(/^www\./, "")
    .split(/[?#]/)[0].replace(/\/+$/, "");
  return /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/.test(url) ? url : null;
}

/** Chaves de identidade de um lead; bater qualquer uma = já existe. */
export function leadIdentityKeys(lead: LeadIdentity): string[] {
  const keys: string[] = [];
  const phone = normalizePhone(lead.phone);
  if (phone) keys.push(`phone:${phone}`);
  const email = normalizeEmail(lead.email);
  if (email) keys.push(`email:${email}`);
  const instagram = normalizeInstagram(lead.instagramUrl);
  if (instagram) keys.push(`ig:${instagram}`);
  const domain = normalizeDomain(lead.website);
  if (domain) keys.push(`domain:${domain}`);
  const company = normalizeText(lead.companyName);
  const city = normalizeText(lead.city);
  if (company && city) keys.push(`company:${company}|${city}`);
  const external = lead.externalLeadId?.trim().toLowerCase();
  if (external) keys.push(`external:${external}`);
  const profile = normalizeProfileUrl(socialContactUrl(lead.otherLinks));
  if (profile) keys.push(`perfil:${profile}`);
  return keys;
}

/** Índice de chaves de TODOS os leads existentes, qualquer status. */
export function buildLeadKeyIndex(leads: LeadIdentity[]): Set<string> {
  const index = new Set<string>();
  for (const lead of leads) leadIdentityKeys(lead).forEach((k) => index.add(k));
  return index;
}

/** Tipos de chave que bateram (sem expor o valor) — ex.: ["phone","ig"]. */
export function duplicateKeyTypes(lead: LeadIdentity, index: Set<string>): string[] {
  return leadIdentityKeys(lead)
    .filter((k) => index.has(k))
    .map((k) => k.split(":")[0]);
}

export interface DuplicateLead<T> { lead: T; matchedKeyTypes: string[] }

/**
 * Separa candidatos novos de repetidos: repetido é quem bate com lead já
 * existente (qualquer status) OU com candidato anterior do mesmo lote.
 */
export function filterNewLeads<T extends LeadIdentity>(
  candidates: T[],
  existing: LeadIdentity[],
): { fresh: T[]; duplicates: DuplicateLead<T>[] } {
  const index = buildLeadKeyIndex(existing);
  const fresh: T[] = [];
  const duplicates: DuplicateLead<T>[] = [];
  for (const candidate of candidates) {
    const matched = duplicateKeyTypes(candidate, index);
    if (matched.length > 0) {
      duplicates.push({ lead: candidate, matchedKeyTypes: [...new Set(matched)] });
      continue;
    }
    leadIdentityKeys(candidate).forEach((k) => index.add(k));
    fresh.push(candidate);
  }
  return { fresh, duplicates };
}

export function dedupeLeads(leads: Lead[]): Lead[] {
  return filterNewLeads(leads, []).fresh;
}

/**
 * Aprovação do lote inteiro. Bloqueada enquanto alguma fonte roda; nenhum
 * lead entra aprovado sozinho. Anti-repetição: candidato que já existe no
 * sistema (existingLeads, qualquer status) ou repete outro do lote é
 * descartado como duplicado — nunca entra de novo no CRM.
 */
export function approveBatch(
  batch: SearchBatch,
  leads: Lead[],
  approvedBy: string,
  nowIso: string,
  existingLeads: Lead[] = [],
): Result<{ batch: SearchBatch; leads: Lead[]; discarded: Lead[]; duplicates: DuplicateLead<Lead>[] }> {
  if (batch.status !== "aguardando_aprovacao") {
    return err(`Lote em estado "${batch.status}" não pode ser aprovado.`);
  }
  if (batch.sourcesRunning.length > 0) {
    return err(`Aprovação bloqueada: fonte ainda em execução (${batch.sourcesRunning.join(", ")}).`);
  }
  const inBatch = leads.filter((l) => l.batchId === batch.id);
  const pending = inBatch.filter((l) => l.status === "aguardando_aprovacao");
  const { duplicates } = filterNewLeads(pending, existingLeads);
  const duplicateIds = new Set(duplicates.map((d) => d.lead.id));
  const kept: Lead[] = [];
  const discarded: Lead[] = [];
  for (const lead of inBatch) {
    if (lead.status !== "aguardando_aprovacao") { kept.push(lead); continue; }
    const eligible = lead.source === "manual" || leadEligibility(lead, nowIso).ok;
    if (eligible && !duplicateIds.has(lead.id)) kept.push({ ...lead, status: "frio" });
    else discarded.push(lead);
  }
  return ok({
    batch: { ...batch, status: "aprovado", approvedBy, approvedAt: nowIso },
    leads: kept,
    discarded,
    duplicates,
  });
}

/** Trava de assumir lead: duas pessoas não chamam o mesmo cliente sem alerta. */
export function claimLead(lead: Lead, personId: string, nowIso: string): Result<Lead> {
  if (isBlockedLead(lead)) {
    return err("Lead bloqueado/Nunca abordar não pode ser assumido.");
  }
  if (lead.assignedTo && lead.assignedTo !== personId) {
    return err("Lead já assumido por outra pessoa. Combine antes de chamar para não duplicar contato.");
  }
  return ok({ ...lead, assignedTo: personId, claimedAt: nowIso });
}

export function releaseLead(lead: Lead, personId: string): Result<Lead> {
  if (lead.assignedTo && lead.assignedTo !== personId) {
    return err("Somente quem assumiu (ou um ADM Master) libera este lead.");
  }
  return ok({ ...lead, assignedTo: null, claimedAt: null });
}

/** Envio manual registrado: follow-up em 2 dias. Nunca dispara mensagem. */
export function registerManualSend(lead: Lead, sentAtIso: string): Result<Lead> {
  if (isBlockedLead(lead)) {
    return err("Envio proibido para lead bloqueado/Nunca abordar.");
  }
  if (lead.status === "aguardando_aprovacao") {
    return err("Lead ainda aguardando aprovação do lote: aprove o lote antes de chamar.");
  }
  return ok({
    ...lead,
    status: "enviado",
    attempts: lead.attempts + 1,
    lastContactAt: sentAtIso,
    nextContactAt: addDays(sentAtIso, 2),
  });
}

export type LeadResponse = "respondeu" | "interessado" | "sem_interesse" | "nao_quis" | "nunca_abordar";

/**
 * RECUSAS (regra de Pabllo): "cliente não quis" conta recusa. 1ª e 2ª vão
 * para reativação em 60 dias; na 3ª o lead vai para bloqueados permanente:
 * some do Puxar leads para Pabllo e Matheus e nunca mais aparece em busca
 * (a anti-repetição também barra, pois ele continua existindo no sistema).
 */
export function registerRefusal(lead: Lead, nowIso: string): Lead {
  const refusalCount = (lead.refusalCount ?? 0) + 1;
  if (refusalCount >= MAX_REFUSALS) {
    return {
      ...lead, refusalCount, lastRefusalAt: nowIso, status: "bloqueado",
      nextContactAt: null, assignedTo: null, claimedAt: null,
    };
  }
  return {
    ...lead, refusalCount, lastRefusalAt: nowIso, status: "sem_interesse",
    nextContactAt: addDays(nowIso, REFUSAL_REACTIVATION_DAYS),
    assignedTo: null, claimedAt: null,
  };
}

export function registerResponse(lead: Lead, response: LeadResponse, nowIso: string): Lead {
  if (response === "nunca_abordar") {
    return { ...lead, status: "nunca_abordar", nextContactAt: null, assignedTo: null, claimedAt: null };
  }
  if (response === "sem_interesse" || response === "nao_quis") {
    return registerRefusal(lead, nowIso);
  }
  return { ...lead, status: response === "interessado" ? "quente" : "respondeu", nextContactAt: addDays(nowIso, 2) };
}

export function isFollowUpDue(lead: Lead, nowIso: string): boolean {
  return Boolean(
    lead.nextContactAt &&
    lead.status === "enviado" &&
    new Date(lead.nextContactAt).getTime() <= new Date(nowIso).getTime(),
  );
}

/**
 * Reativação após 60 dias: sem resposta, ou recusa 1ª/2ª vencida
 * (nextContactAt é a data marcada na recusa). Bloqueado/3 recusas, nunca.
 */
export function isReactivationEligible(lead: Lead, nowIso: string): boolean {
  if (isBlockedLead(lead)) return false;
  if (["fechado", "arquivado", "aguardando_aprovacao"].includes(lead.status)) return false;
  if (lead.status === "sem_interesse") {
    return Boolean(lead.nextContactAt)
      && new Date(lead.nextContactAt as string).getTime() <= new Date(nowIso).getTime();
  }
  if (!lead.lastContactAt) return false;
  return daysBetween(lead.lastContactAt, nowIso) >= REFUSAL_REACTIVATION_DAYS;
}

/**
 * Renderiza modelo de mensagem. Regra vigente: assinatura somente com o nome de
 * quem chama — nenhum nome de empresa é acrescentado automaticamente.
 */
export function renderTemplate(
  body: string,
  vars: { companyName: string; city?: string; niche?: string; senderName: string },
): string {
  const rendered = body
    .replaceAll("{{empresa}}", vars.companyName)
    .replaceAll("{{cidade}}", vars.city ?? "")
    .replaceAll("{{nicho}}", vars.niche ?? "")
    .replaceAll("{{assinatura}}", vars.senderName)
    .replace(/\s{2,}/g, " ")
    .trim();
  return rendered.includes(vars.senderName) ? rendered : `${rendered}\n\n${vars.senderName}`;
}

export type LeadAction =
  | "marcar_enviado" | "respondeu" | "nao_respondeu" | "interessado"
  | "sem_interesse" | "nao_quis" | "nunca_abordar" | "reativar";

/** Tentativas de contato sem resposta antes de entrar no ciclo de recusas. */
export const MAX_NO_REPLY_ATTEMPTS = 3;

export interface LeadActionPatch {
  status: LeadStatus;
  attempts: number;
  lastContactAt: string | null;
  nextContactAt: string | null;
  assignedTo: string | null;
  claimedAt: string | null;
  refusalCount: number;
  lastRefusalAt: string | null;
  eventType: string;
}

/** Patch puro de cada ação real de lead (a gravação fica na camada de dados). */
export function leadActionPatch(lead: Lead, action: LeadAction, nowIso: string): Result<LeadActionPatch> {
  const base = {
    attempts: lead.attempts,
    lastContactAt: lead.lastContactAt ?? null,
    nextContactAt: lead.nextContactAt ?? null,
    assignedTo: lead.assignedTo ?? null,
    claimedAt: lead.claimedAt ?? null,
    refusalCount: lead.refusalCount ?? 0,
    lastRefusalAt: lead.lastRefusalAt ?? null,
  };
  if (action === "marcar_enviado") {
    const sent = registerManualSend(lead, nowIso);
    if (!sent.ok) return sent;
    return ok({ ...base, status: "enviado", attempts: sent.value.attempts,
      lastContactAt: sent.value.lastContactAt ?? nowIso,
      nextContactAt: sent.value.nextContactAt ?? addDays(nowIso, 2), eventType: "message_sent" });
  }
  if (isBlockedLead(lead) && action !== "nunca_abordar") {
    return err("Lead bloqueado/Nunca abordar: nenhuma ação de contato é permitida.");
  }
  switch (action) {
    case "respondeu":
      return ok({ ...base, status: "respondeu", nextContactAt: addDays(nowIso, 2), eventType: "replied" });
    case "interessado":
      return ok({ ...base, status: "interessado", nextContactAt: addDays(nowIso, 2), eventType: "interested" });
    case "nao_respondeu": {
      // "Cliente não respondeu" (Pabllo 2026-12-18): só faz sentido após o
      // envio, aguardando retorno. Tentativas 1ª/2ª: volta morno para a
      // fila de quem chamou, novo follow-up em 2 dias para tentar de novo
      // (envio continua manual). Na 3ª tentativa sem resposta entra no
      // processo de recusas já definido: conta recusa, reativação em 60
      // dias na 1ª/2ª e bloqueio permanente na 3ª.
      if (lead.status !== "enviado") {
        return err("Não respondeu só pode ser marcado em lead enviado, aguardando retorno.");
      }
      if (lead.attempts >= MAX_NO_REPLY_ATTEMPTS) {
        const refused = registerRefusal(lead, nowIso);
        return ok({ ...base, status: refused.status,
          nextContactAt: refused.nextContactAt ?? null,
          assignedTo: null, claimedAt: null,
          refusalCount: refused.refusalCount ?? base.refusalCount + 1,
          lastRefusalAt: nowIso,
          eventType: refused.status === "bloqueado" ? "no_reply_blocked" : "no_reply_refused" });
      }
      return ok({ ...base, status: "morno", nextContactAt: addDays(nowIso, 2), eventType: "no_reply" });
    }
    case "sem_interesse":
    case "nao_quis": {
      // "Cliente não quis": conta recusa; 1ª/2ª reativa em 60 dias, 3ª bloqueia.
      const refused = registerRefusal(lead, nowIso);
      return ok({ ...base, status: refused.status,
        nextContactAt: refused.nextContactAt ?? null,
        assignedTo: null, claimedAt: null,
        refusalCount: refused.refusalCount ?? base.refusalCount + 1,
        lastRefusalAt: nowIso,
        eventType: refused.status === "bloqueado" ? "refused_blocked" : "refused" });
    }
    case "reativar": {
      if (!isReactivationEligible(lead, nowIso)) {
        return err("Reativação só após 60 dias da recusa/sem resposta (e nunca na 3ª recusa).");
      }
      // Volta frio e puxável; recusas e histórico (lead_events) permanecem.
      return ok({ ...base, status: "frio", attempts: 0, lastContactAt: null,
        nextContactAt: null, assignedTo: null, claimedAt: null, eventType: "reactivated" });
    }
    case "nunca_abordar":
      return ok({ ...base, status: "nunca_abordar", nextContactAt: null,
        assignedTo: null, claimedAt: null, eventType: "never_contact" });
  }
}

/** Enviado aguardando retorno: mensagem registrada, ainda sem resposta. */
export function isAwaitingReturnLead(lead: Pick<Lead, "status">): boolean {
  return lead.status === "enviado";
}

/** Follow-up devido: enviado cujo prazo de 2 dias chegou (hoje/vencido). */
export function isFollowUpLead(lead: Pick<Lead, "status" | "nextContactAt">, nowIso: string): boolean {
  return isAwaitingReturnLead(lead) && ["vencido", "hoje"].includes(followUpState(lead, nowIso));
}

/** Aba Follow-ups: só os devidos, mais antigos primeiro. */
export function followUpLeads<T extends Pick<Lead, "status" | "nextContactAt" | "lastContactAt">>(leads: T[], nowIso: string): T[] {
  return leads.filter((l) => isFollowUpLead(l, nowIso)).sort((a, b) => {
    const ka = a.nextContactAt ?? "9999"; const kb = b.nextContactAt ?? "9999";
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

/** Aba Enviados: aguardando retorno ainda dentro dos 2 dias (follow-up devido sai daqui). */
export function awaitingReturnLeads<T extends Pick<Lead, "status" | "nextContactAt" | "lastContactAt">>(leads: T[], nowIso: string = new Date().toISOString()): T[] {
  return leads.filter((l) => isAwaitingReturnLead(l) && !isFollowUpLead(l, nowIso)).sort((a, b) => {
    const ka = a.nextContactAt ?? a.lastContactAt ?? "9999";
    const kb = b.nextContactAt ?? b.lastContactAt ?? "9999";
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

export type FollowUpState = "vencido" | "hoje" | "proximo" | "sem_data";

/** Estado do follow-up de 2 dias pelo dia em America/Sao_Paulo. */
export function followUpState(lead: Pick<Lead, "nextContactAt">, nowIso: string): FollowUpState {
  if (!lead.nextContactAt) return "sem_data";
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
  const due = fmt.format(new Date(lead.nextContactAt));
  const today = fmt.format(new Date(nowIso));
  return due < today ? "vencido" : due === today ? "hoje" : "proximo";
}

/** Não chamado apagável em massa: frio, zero tentativas, sem contato. */
export function isColdNotCalledLead(lead: Pick<Lead, "status" | "attempts" | "lastContactAt">): boolean {
  return lead.status === "frio" && lead.attempts === 0 && !lead.lastContactAt;
}

/** Etapas do pipeline em Leads (Pabllo 2026-12-18), uma aba por etapa. */
export type LeadStage = "frios" | "aguardando_resposta" | "respondido" | "interessado" | "fechou_contrato" | "followups";

export const LEAD_STAGES: { id: LeadStage; label: string }[] = [
  { id: "frios", label: "Frios" },
  { id: "aguardando_resposta", label: "Aguardando resposta" },
  { id: "respondido", label: "Respondido" },
  { id: "interessado", label: "Interessado" },
  { id: "fechou_contrato", label: "Fechou contrato" },
  { id: "followups", label: "Follow-ups" },
];

/** Etapa atual do lead; null = fora das abas de etapa (bloqueado, recusa etc.). */
export function leadStage(
  lead: Pick<Lead, "status" | "nextContactAt">,
  nowIso: string = new Date().toISOString(),
): LeadStage | null {
  switch (lead.status) {
    case "frio": return "frios";
    case "enviado": return isFollowUpLead(lead, nowIso) ? "followups" : "aguardando_resposta";
    case "respondeu": return "respondido";
    case "interessado": case "quente": case "em_negociacao": return "interessado";
    case "fechado": return "fechou_contrato";
    default: return null;
  }
}

export function leadsByStage<T extends Pick<Lead, "status" | "nextContactAt" | "lastContactAt">>(
  leads: T[], stage: LeadStage, nowIso: string = new Date().toISOString(),
): T[] {
  if (stage === "followups") return followUpLeads(leads, nowIso);
  if (stage === "aguardando_resposta") return awaitingReturnLeads(leads, nowIso);
  return leads.filter((l) => leadStage(l, nowIso) === stage);
}

/**
 * Quadro visual por etapa: ação real ao mover o card para a coluna.
 * Fechou contrato não move por arrastar (gera contrato na tela própria) e
 * Follow-ups é etapa derivada do prazo, não status gravável: null nos dois.
 */
export function stageMoveAction(
  from: LeadStage | null,
  to: LeadStage,
): LeadAction | null {
  if (!from || from === to) return null;
  switch (to) {
    case "aguardando_resposta": return "marcar_enviado";
    case "respondido": return "respondeu";
    case "interessado": return "interessado";
    case "frios": return from === "followups" ? "nao_respondeu" : null;
    case "fechou_contrato": return null;
    case "followups": return null;
  }
}

/** Contatos registrados hoje (America/Sao_Paulo) pelo último contato. */
export function countContactsToday(
  leads: Pick<Lead, "lastContactAt">[],
  now: Date = new Date(),
): number {
  const day = (date: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(date);
  const today = day(now);
  return leads.filter((lead) =>
    lead.lastContactAt && day(new Date(lead.lastContactAt)) === today).length;
}

/** Progresso da meta diária de contatos (0–100, teto na meta). */
export function dailyGoalProgress(done: number, goal: number): number {
  if (!Number.isFinite(goal) || goal <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, done) / goal) * 100));
}

export const DAILY_GOAL_SOURCES = [
  "google_maps", "instagram", "threads", "facebook", "google",
] as const;
export const DAILY_GOAL_PER_SOURCE_DEFAULT = 30;

/** Contatos de hoje por fonte/rede social (meta: 30 por fonte). */
export function countContactsTodayBySource(
  leads: Pick<Lead, "lastContactAt" | "source">[],
  now: Date = new Date(),
): Record<string, number> {
  const day = (date: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(date);
  const today = day(now);
  const counts: Record<string, number> = Object.fromEntries(
    DAILY_GOAL_SOURCES.map((source) => [source, 0]));
  for (const lead of leads) {
    if (!lead.lastContactAt || day(new Date(lead.lastContactAt)) !== today) continue;
    if (lead.source in counts) counts[lead.source] += 1;
  }
  return counts;
}

export interface PartnerRankingEntry {
  personId: string | null;
  name: string;
  contacts: number;
  replies: number;
  sales: number;
}

/**
 * Ranking Pablo x Matheus (sócios): contatos = leads que a pessoa chamou
 * (contacted_by), respostas = desses, quem respondeu/interessou/fechou,
 * vendas = fechados vendidos por ela (sold_by). Sem registro de quem
 * chamou/vendeu, não conta para ninguém — nunca chuta atribuição.
 */
export function buildPartnerRanking(
  leads: Pick<Lead, "status" | "contactedBy" | "soldBy">[],
  people: { id: string; fullName: string }[],
): PartnerRankingEntry[] {
  const ensure = (name: string) => {
    const person = people.find((p) =>
      p.fullName.toLocaleLowerCase("pt-BR").includes(name.toLocaleLowerCase("pt-BR")));
    return { personId: person?.id ?? null, name: person?.fullName ?? name,
      contacts: 0, replies: 0, sales: 0 };
  };
  const entries = [ensure("Pablo"), ensure("Matheus")];
  const byId = new Map(entries.filter((e) => e.personId)
    .map((e) => [e.personId as string, e]));
  for (const lead of leads) {
    const caller = lead.contactedBy ? byId.get(lead.contactedBy) : undefined;
    if (caller) {
      caller.contacts += 1;
      if (["respondeu", "interessado", "em_negociacao", "fechado"]
        .includes(lead.status)) caller.replies += 1;
    }
    const seller = lead.soldBy ? byId.get(lead.soldBy) : undefined;
    if (seller && lead.status === "fechado") seller.sales += 1;
  }
  return entries.sort((a, b) =>
    b.sales - a.sales || b.replies - a.replies || b.contacts - a.contacts);
}

/** Agenda do dia: follow-ups vencidos/hoje e aguardando retorno. */
export function agendaToday<T extends Pick<Lead, "status" | "nextContactAt">>(
  leads: T[],
  now: Date = new Date(),
): { overdue: T[]; dueToday: T[]; awaiting: T[] } {
  const day = (date: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(date);
  const today = day(now);
  const sent = leads.filter((l) => l.status === "enviado" && l.nextContactAt);
  return {
    overdue: sent.filter((l) => day(new Date(l.nextContactAt as string)) < today),
    dueToday: sent.filter((l) => day(new Date(l.nextContactAt as string)) === today),
    awaiting: sent.filter((l) => day(new Date(l.nextContactAt as string)) > today),
  };
}

export interface SourceFunnel {
  source: string;
  total: number;
  contacted: number;
  replied: number;
  interested: number;
  sales: number;
  replyRate: number;
  saleRate: number;
}

/** Funil de conversão por fonte, só com status real registrado. */
export function funnelBySource(
  leads: Pick<Lead, "source" | "status" | "attempts">[],
): SourceFunnel[] {
  const bySource = new Map<string, SourceFunnel>();
  for (const lead of leads) {
    const source = lead.source ?? "manual";
    const entry = bySource.get(source) ?? {
      source, total: 0, contacted: 0, replied: 0, interested: 0,
      sales: 0, replyRate: 0, saleRate: 0,
    };
    entry.total += 1;
    if ((lead.attempts ?? 0) > 0 ||
        ["enviado", "respondeu", "interessado", "em_negociacao", "fechado"]
          .includes(lead.status)) entry.contacted += 1;
    if (["respondeu", "interessado", "em_negociacao", "fechado"]
      .includes(lead.status)) entry.replied += 1;
    if (["interessado", "em_negociacao", "fechado"]
      .includes(lead.status)) entry.interested += 1;
    if (lead.status === "fechado") entry.sales += 1;
    bySource.set(source, entry);
  }
  return [...bySource.values()].map((entry) => ({
    ...entry,
    replyRate: entry.contacted > 0
      ? Math.round((entry.replied / entry.contacted) * 100) : 0,
    saleRate: entry.contacted > 0
      ? Math.round((entry.sales / entry.contacted) * 100) : 0,
  })).sort((a, b) => b.sales - a.sales || b.replied - a.replied || b.total - a.total);
}

/** Visão do relatório semanal (agendamento do envio é separado). */
export function weeklyReport(
  leads: Pick<Lead, "source" | "status" | "attempts" | "lastContactAt" | "createdAt">[],
  now: Date = new Date(),
) {
  const cutoff = now.getTime() - 7 * 86_400_000;
  const inWeek = (iso?: string | null) =>
    Boolean(iso) && new Date(iso as string).getTime() >= cutoff;
  const contacted = leads.filter((l) => inWeek(l.lastContactAt));
  return {
    newLeads: leads.filter((l) => inWeek(l.createdAt)).length,
    contacts: contacted.length,
    replies: contacted.filter((l) =>
      ["respondeu", "interessado", "em_negociacao", "fechado"].includes(l.status)).length,
    interested: leads.filter((l) =>
      ["interessado", "em_negociacao"].includes(l.status)).length,
    sales: leads.filter((l) => l.status === "fechado" && inWeek(l.lastContactAt)).length,
    funnel: funnelBySource(leads),
  };
}

/** Calendário de follow-ups: próximos dias com vencidos primeiro. */
export function followUpCalendar<T extends Pick<Lead, "status" | "nextContactAt">>(
  leads: T[], days = 14, now: Date = new Date(),
): { date: string; label: string; leads: T[] }[] {
  const dayKey = (date: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(date);
  const sent = leads.filter((l) => l.status === "enviado" && l.nextContactAt);
  const result: { date: string; label: string; leads: T[] }[] = [];
  const overdue = sent.filter((l) =>
    dayKey(new Date(l.nextContactAt as string)) < dayKey(now));
  if (overdue.length > 0) {
    result.push({ date: "vencidos", label: "Vencidos", leads: overdue });
  }
  for (let i = 0; i < days; i += 1) {
    const date = new Date(now.getTime() + i * 86_400_000);
    const key = dayKey(date);
    const dayLeads = sent.filter((l) =>
      dayKey(new Date(l.nextContactAt as string)) === key);
    if (dayLeads.length === 0) continue;
    result.push({
      date: key,
      label: i === 0 ? "Hoje" : i === 1 ? "Amanhã"
        : new Intl.DateTimeFormat("pt-BR", {
            weekday: "short", day: "2-digit", month: "2-digit",
            timeZone: "America/Sao_Paulo",
          }).format(date),
      leads: dayLeads,
    });
  }
  return result;
}

/** Mapa de calor por cidade: intensidade por leads, respostas e vendas. */
export function cityHeatMap(
  leads: Pick<Lead, "city" | "state" | "status">[],
): { city: string; state: string; total: number; replies: number;
     sales: number; heat: number }[] {
  const byCity = new Map<string, { city: string; state: string;
    total: number; replies: number; sales: number; heat: number }>();
  for (const lead of leads) {
    const city = lead.city?.trim();
    if (!city) continue;
    const key = `${city}/${lead.state ?? ""}`;
    const entry = byCity.get(key) ?? {
      city, state: lead.state ?? "", total: 0, replies: 0, sales: 0, heat: 0,
    };
    entry.total += 1;
    if (["respondeu", "interessado", "em_negociacao", "fechado"]
      .includes(lead.status)) entry.replies += 1;
    if (lead.status === "fechado") entry.sales += 1;
    byCity.set(key, entry);
  }
  const entries = [...byCity.values()];
  const max = Math.max(1, ...entries.map((e) => e.total + e.replies * 2 + e.sales * 5));
  return entries.map((entry) => ({
    ...entry,
    heat: Math.round(((entry.total + entry.replies * 2 + entry.sales * 5) / max) * 100),
  })).sort((a, b) => b.heat - a.heat || b.total - a.total);
}
