import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lead } from "../domain/types.ts";
import { isBlockedLead } from "../domain/leads.ts";
import { createRepositories } from "./repositories.ts";

/**
 * "Puxar leads não chamados": recurso DIFERENTE do Buscar.
 * Não cria busca nova nem interfere no limite de 30 por fonte — apenas
 * separa, para o usuário logado, leads que já estão no CRM, frios e ainda
 * não chamados (attempts = 0), assumindo cada um com a trava do claim_lead.
 * Lead de outra pessoa nunca é roubado dentro do prazo: conflito é pulado
 * e o próximo da fila entra no lugar. Status não muda (continua frio até o
 * envio manual). Cada pessoa puxa para si: Pabllo com a conta dele,
 * Matheus com a dele.
 *
 * Reserva até a meia-noite (regra de Pabllo): claimed_at é o início da
 * reserva de quem vai chamar e ela expira à meia-noite do mesmo dia em
 * America/Sao_Paulo — NÃO são 24h corridas. Virou o dia e não chamou
 * (attempts = 0 e last_contact_at nulo), o lead volta para a piscina de
 * não chamados e qualquer um pode puxar de novo, inclusive lead que o
 * outro prospectou. Atribuições separadas e permanentes: quem prospectou
 * (prospected_by, nunca muda), quem chamou (contacted_by) e quem
 * fechou/vendeu (sold_by). Ex.: Matheus prospectou, Pabllo puxou no dia
 * seguinte, chamou e fechou — planilha mostra prospectou Matheus,
 * chamou/fechou Pablo.
 */

export const PULL_QUANTITY_PRESETS = [10, 20, 30] as const;
export const PULL_QUANTITY_MAX = 100;
/** Valor do filtro quando o usuário quer todos os nichos (ordem aleatória). */
export const PULL_ALL_NICHES = "todos";
/** Fuso da regra da reserva: expira à meia-noite neste fuso. */
export const RESERVATION_TIME_ZONE = "America/Sao_Paulo";

export interface PullRequest {
  quantity: number;
  /** Nicho exato ou PULL_ALL_NICHES para todos, em ordem aleatória. */
  niche: string;
}

export function validatePullRequest(request: PullRequest): string | null {
  if (!Number.isInteger(request.quantity) || request.quantity < 1 || request.quantity > PULL_QUANTITY_MAX) {
    return `Quantidade deve ser um número inteiro de 1 a ${PULL_QUANTITY_MAX}.`;
  }
  if (!request.niche?.trim()) return "Selecione um nicho ou Todos.";
  return null;
}

const tzParts = new Intl.DateTimeFormat("en-US", {
  timeZone: RESERVATION_TIME_ZONE,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

/** Deslocamento do fuso (ms) no instante dado, sem depender de DST fixo. */
function timeZoneOffsetMs(date: Date): number {
  const parts = Object.fromEntries(
    tzParts.formatToParts(date).map((part) => [part.type, Number(part.value)]),
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Fim da reserva: meia-noite (America/Sao_Paulo) do dia em que puxou —
 * o primeiro instante do dia seguinte nesse fuso. Null sem reserva.
 */
export function reservationExpiresAt(lead: Lead): string | null {
  if (!lead.assignedTo || !lead.claimedAt) return null;
  const claimed = new Date(lead.claimedAt);
  if (Number.isNaN(claimed.getTime())) return null;
  const parts = Object.fromEntries(
    tzParts.formatToParts(claimed).map((part) => [part.type, Number(part.value)]),
  );
  // Meia-noite do dia seguinte no fuso, convertida para UTC (refina o offset).
  const wallUtc = Date.UTC(parts.year, parts.month - 1, parts.day + 1);
  let expires = wallUtc - timeZoneOffsetMs(new Date(wallUtc));
  expires = wallUtc - timeZoneOffsetMs(new Date(expires));
  return new Date(expires).toISOString();
}

/** Milissegundos restantes da reserva; negativo/zero = vencida. */
export function reservationRemainingMs(lead: Lead, nowIso: string = new Date().toISOString()): number | null {
  const expires = reservationExpiresAt(lead);
  if (!expires) return null;
  return new Date(expires).getTime() - new Date(nowIso).getTime();
}

/**
 * Reserva vencida: virou o dia (meia-noite em São Paulo) sem contato. Sem
 * claimed_at não há reserva válida registrada, então também está vencida
 * (lead não fica preso para sempre). Lead já chamado nunca expira por aqui.
 */
export function isReservationExpired(lead: Lead, nowIso: string = new Date().toISOString()): boolean {
  if (!lead.assignedTo) return false;
  if (lead.attempts !== 0 || lead.lastContactAt) return false;
  const remaining = reservationRemainingMs(lead, nowIso);
  return remaining === null || remaining <= 0;
}

/** Follow-up vencido há mais de 24h sem novo contato (Pabllo 2026-12-18). */
export function isOverdueFollowUpPullable(
  lead: Lead,
  nowIso: string = new Date().toISOString(),
): boolean {
  return lead.status === "enviado" && Boolean(lead.nextContactAt)
    && new Date(lead.nextContactAt as string).getTime() <= new Date(nowIso).getTime() - 24 * 3600_000;
}

/**
 * Lead puxável (Pabllo 2026-12-18): frio não chamado OU follow-up vencido
 * há mais de 24h sem novo contato. Livre, do próprio usuário, de reserva
 * vencida (virou o dia) ou follow-up vencido de outra pessoa — puxar
 * transfere a reserva. Dentro do prazo, frio de outra pessoa nunca entra.
 */
export function isPullableLead(
  lead: Lead,
  personId?: string | null,
  nowIso: string = new Date().toISOString(),
): boolean {
  // Bloqueado (inclui 3 recusas) nunca é puxável, para ninguém.
  if (isBlockedLead(lead)) return false;
  const cold = lead.status === "frio" && lead.attempts === 0 && !lead.lastContactAt;
  const followUp = isOverdueFollowUpPullable(lead, nowIso);
  if (!cold && !followUp) return false;
  if (!lead.assignedTo) return true;
  if (personId && lead.assignedTo === personId) return true;
  if (followUp) return true; // vencido há +24h: qualquer um puxa
  return isReservationExpired(lead, nowIso);
}

export interface NicheOption {
  niche: string;
  /** Leads não chamados puxáveis neste nicho agora. */
  available: number;
}

/** Nichos existentes nos leads não chamados, com quantos dá para puxar. */
export function pullNicheOptions(
  leads: Lead[],
  personId?: string | null,
  nowIso: string = new Date().toISOString(),
): NicheOption[] {
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const niche = lead.niche?.trim();
    if (!niche || !isPullableLead(lead, personId, nowIso)) continue;
    counts.set(niche, (counts.get(niche) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([niche, available]) => ({ niche, available }))
    .sort((a, b) => b.available - a.available || a.niche.localeCompare(b.niche, "pt-BR"));
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Fila ordenada de candidatos ao puxar (pool inteiro, não só a quantidade:
 * se um claim conflitar, o próximo entra). Livres primeiro, em ordem
 * aleatória — em Todos e também dentro do nicho escolhido. Entram no pool
 * principal os livres e os de reserva vencida (inclusive a própria vencida,
 * que renova ao puxar); os já assumidos pelo próprio usuário dentro do
 * prazo só completam se faltar lead do pool. Sem duplicar o mesmo lead.
 */
export function selectPullCandidates(
  leads: Lead[],
  request: PullRequest,
  personId?: string | null,
  random: () => number = Math.random,
  nowIso: string = new Date().toISOString(),
): Lead[] {
  const seen = new Set<string>();
  const followUps: Lead[] = [];
  const free: Lead[] = [];
  const mine: Lead[] = [];
  for (const lead of leads) {
    if (seen.has(lead.id) || !isPullableLead(lead, personId, nowIso)) continue;
    if (request.niche !== PULL_ALL_NICHES && lead.niche?.trim() !== request.niche) continue;
    seen.add(lead.id);
    if (isOverdueFollowUpPullable(lead, nowIso)) { followUps.push(lead); continue; }
    const mineActive = Boolean(personId) && lead.assignedTo === personId
      && !isReservationExpired(lead, nowIso);
    (mineActive ? mine : free).push(lead);
  }
  // Follow-up vencido primeiro (mais antigo antes), depois frios.
  followUps.sort((a, b) => (a.nextContactAt ?? "") < (b.nextContactAt ?? "") ? -1 : 1);
  return [...followUps, ...shuffled(free, random), ...shuffled(mine, random)];
}

export interface PullResult {
  /** Leads que entraram na fila de prospecção do usuário, já assumidos. */
  pulled: Lead[];
  requested: number;
  /** Quantos havia puxáveis no filtro no momento do puxar. */
  available: number;
  /** Candidatos pulados porque outra pessoa assumiu no meio (trava). */
  skippedConflicts: number;
  configured: boolean;
  error?: string;
  warning?: string;
}

/** Pessoa (public.people) do usuário logado, se já existir. */
export async function currentPersonId(
  client: SupabaseClient | null,
): Promise<{ personId: string | null; profileId: string | null }> {
  if (!client) return { personId: null, profileId: null };
  const { data: auth } = await client.auth.getUser();
  const user = auth.user;
  if (!user) return { personId: null, profileId: null };
  const { data } = await client
    .from("people").select("id").eq("profile_id", user.id).maybeSingle();
  return { personId: data?.id ?? null, profileId: user.id };
}

/**
 * Puxa até `quantity` leads não chamados para o usuário logado.
 * Cada lead livre — ou de reserva vencida — é assumido pela RPC claim_lead
 * (trava atômica + evento "claimed" + fila de sincronização da planilha,
 * via repositories), transferindo a reserva quando era de outra pessoa e
 * sem tocar em prospected_by. Ganha também o evento "pulled" (ou
 * "reservation_transferred", com quem tinha a reserva) e nova reserva
 * até a meia-noite do dia. Lead já do próprio usuário dentro
 * do prazo entra na fila sem nova trava. Se houver menos que o pedido,
 * puxa o que houver — quem chama avisa quantos vieram.
 */
export async function pullNotCalledLeads(
  client: SupabaseClient | null,
  leads: Lead[],
  request: PullRequest,
  random: () => number = Math.random,
  nowIso: string = new Date().toISOString(),
): Promise<PullResult> {
  const base: PullResult = {
    pulled: [], requested: request.quantity, available: 0,
    skippedConflicts: 0, configured: client !== null,
  };
  const invalid = validatePullRequest(request);
  if (invalid) return { ...base, error: invalid };
  if (!client) {
    return { ...base, error: "Supabase não conectado neste ambiente: nenhum lead foi puxado." };
  }

  const { personId, profileId } = await currentPersonId(client);
  const candidates = selectPullCandidates(leads, request, personId, random, nowIso);
  base.available = candidates.length;
  if (candidates.length === 0) {
    return {
      ...base,
      error: request.niche === PULL_ALL_NICHES
        ? "Nenhum lead disponível para puxar agora (frio não chamado ou follow-up vencido há mais de 24h)."
        : `Nenhum lead de "${request.niche}" disponível para puxar agora.`,
    };
  }

  const repos = createRepositories(client);
  const warnings: string[] = [];
  const failures: string[] = [];

  for (const candidate of candidates) {
    if (base.pulled.length >= request.quantity) break;

    if (candidate.assignedTo && candidate.assignedTo === personId
      && candidate.status === "frio" && !isReservationExpired(candidate, nowIso)) {
      // Já é do próprio usuário dentro do prazo: só entra na fila.
      base.pulled.push(candidate);
      continue;
    }
    const previousOwner = candidate.assignedTo && candidate.assignedTo !== personId
      ? candidate.assignedTo
      : null;

    const result = await repos.claimLead(candidate);
    if (!result.lead) {
      // Outra pessoa assumiu entre a leitura e o claim: pula, sem roubar.
      if (/já assumido|bloqueado/i.test(result.error ?? "")) base.skippedConflicts++;
      else failures.push(result.error ?? "falha ao assumir lead.");
      continue;
    }
    base.pulled.push(result.lead);
    if (result.warning) warnings.push(result.warning);

    const { error: eventError } = await client.from("lead_events").insert({
      lead_id: result.lead.id,
      event_type: previousOwner ? "reservation_transferred" : "pulled",
      actor_profile: profileId,
      actor_person: result.lead.assignedTo ?? personId,
      detail: {
        quantity: request.quantity,
        niche: request.niche === PULL_ALL_NICHES ? null : request.niche,
        from_status: candidate.status,
        to_status: result.lead.status,
        previous_assigned_to: previousOwner,
        reservation_expires_at: reservationExpiresAt(result.lead),
      },
    });
    if (eventError) {
      warnings.push(`Lead assumido, mas o evento do puxar falhou: ${eventError.message}`);
    }
  }

  if (base.pulled.length === 0 && failures.length > 0) {
    return { ...base, error: failures[0] };
  }
  if (failures.length > 0) warnings.push(failures[0]);
  return { ...base, warning: [...new Set(warnings)].join(" ") || undefined };
}
