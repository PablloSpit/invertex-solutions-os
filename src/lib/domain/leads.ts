import { addDays, daysBetween, err, ok, type Lead, type LeadStatus, type Result, type SearchBatch } from "./types.ts";

/** Elegibilidade antes do lote: atividade ≤7 dias (Facebook ≤48h tratado em search.ts), contato e não bloqueado. */
export function leadEligibility(lead: Lead, nowIso: string): Result<Lead> {
  if (lead.status === "nunca_abordar" || lead.status === "bloqueado") {
    return err("Lead na lista Nunca abordar/bloqueado: nunca volta para lote nem reativação.");
  }
  const hasContact = Boolean(lead.phone || lead.email || lead.instagramUrl);
  if (!hasContact) return err("Sem telefone, e-mail ou direct confirmado: descartado antes do lote.");
  if (!lead.lastActivityAt) return err("Sem data de última atividade confirmada: descartado antes do lote.");
  if (daysBetween(lead.lastActivityAt, nowIso) > 7) {
    return err("Última atividade há mais de 7 dias: perfil inativo para esta busca.");
  }
  return ok(lead);
}

export function dedupeLeads(leads: Lead[]): Lead[] {
  const seen = new Set<string>();
  const out: Lead[] = [];
  for (const lead of leads) {
    const keys = [
      lead.phone ? `phone:${lead.phone.replace(/\D/g, "")}` : "",
      lead.email ? `email:${lead.email.trim().toLowerCase()}` : "",
      lead.instagramUrl ? `ig:${lead.instagramUrl.trim().toLowerCase().replace(/\/$/, "")}` : "",
      `name:${lead.companyName.trim().toLowerCase()}|${(lead.city ?? "").trim().toLowerCase()}`,
    ].filter(Boolean);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(lead);
  }
  return out;
}

/** Aprovação do lote inteiro. Bloqueada enquanto alguma fonte roda; nenhum lead entra aprovado sozinho. */
export function approveBatch(
  batch: SearchBatch,
  leads: Lead[],
  approvedBy: string,
  nowIso: string,
): Result<{ batch: SearchBatch; leads: Lead[]; discarded: Lead[] }> {
  if (batch.status !== "aguardando_aprovacao") {
    return err(`Lote em estado "${batch.status}" não pode ser aprovado.`);
  }
  if (batch.sourcesRunning.length > 0) {
    return err(`Aprovação bloqueada: fonte ainda em execução (${batch.sourcesRunning.join(", ")}).`);
  }
  const kept: Lead[] = [];
  const discarded: Lead[] = [];
  for (const lead of leads.filter((l) => l.batchId === batch.id)) {
    const eligible = lead.source === "manual" || leadEligibility(lead, nowIso).ok;
    if (eligible && lead.status === "aguardando_aprovacao") kept.push({ ...lead, status: "frio" });
    else if (lead.status === "aguardando_aprovacao") discarded.push(lead);
    else kept.push(lead);
  }
  return ok({
    batch: { ...batch, status: "aprovado", approvedBy, approvedAt: nowIso },
    leads: kept,
    discarded,
  });
}

/** Trava de assumir lead: duas pessoas não chamam o mesmo cliente sem alerta. */
export function claimLead(lead: Lead, personId: string, nowIso: string): Result<Lead> {
  if (lead.status === "nunca_abordar" || lead.status === "bloqueado") {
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
  if (lead.status === "nunca_abordar" || lead.status === "bloqueado") {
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

export type LeadResponse = "respondeu" | "interessado" | "sem_interesse" | "nunca_abordar";
export function registerResponse(lead: Lead, response: LeadResponse, nowIso: string): Lead {
  if (response === "nunca_abordar") {
    return { ...lead, status: "nunca_abordar", nextContactAt: null, assignedTo: null, claimedAt: null };
  }
  if (response === "sem_interesse") {
    // Reativação possível após 60 dias; quem recusar explicitamente usa nunca_abordar.
    return { ...lead, status: "morno", nextContactAt: addDays(nowIso, 60) };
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

/** Reativação após 60 dias sem resposta; nunca para quem recusou/bloqueou. */
export function isReactivationEligible(lead: Lead, nowIso: string): boolean {
  if (["nunca_abordar", "bloqueado", "fechado", "arquivado", "aguardando_aprovacao"].includes(lead.status)) return false;
  if (!lead.lastContactAt) return false;
  return daysBetween(lead.lastContactAt, nowIso) >= 60;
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

export type LeadAction = "marcar_enviado" | "respondeu" | "interessado" | "sem_interesse" | "nunca_abordar";

export interface LeadActionPatch {
  status: LeadStatus;
  attempts: number;
  lastContactAt: string | null;
  nextContactAt: string | null;
  assignedTo: string | null;
  claimedAt: string | null;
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
  };
  if (action === "marcar_enviado") {
    const sent = registerManualSend(lead, nowIso);
    if (!sent.ok) return sent;
    return ok({ ...base, status: "enviado", attempts: sent.value.attempts,
      lastContactAt: sent.value.lastContactAt ?? nowIso,
      nextContactAt: sent.value.nextContactAt ?? addDays(nowIso, 2), eventType: "message_sent" });
  }
  if (lead.status === "nunca_abordar" && action !== "nunca_abordar") {
    return err("Lead em Nunca abordar: nenhuma ação de contato é permitida.");
  }
  switch (action) {
    case "respondeu":
      return ok({ ...base, status: "respondeu", nextContactAt: addDays(nowIso, 2), eventType: "replied" });
    case "interessado":
      return ok({ ...base, status: "interessado", nextContactAt: addDays(nowIso, 2), eventType: "interested" });
    case "sem_interesse":
      // Sem interesse agora; reativação possível após 60 dias (recusa definitiva é nunca_abordar).
      return ok({ ...base, status: "sem_interesse", nextContactAt: addDays(nowIso, 60), eventType: "not_interested" });
    case "nunca_abordar":
      return ok({ ...base, status: "nunca_abordar", nextContactAt: null,
        assignedTo: null, claimedAt: null, eventType: "never_contact" });
  }
}
