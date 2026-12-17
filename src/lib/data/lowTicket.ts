import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildLowTicketTaskFilters, validateLowTicketSearch, type LowTicketSearchInput,
} from "../domain/low-ticket.ts";

/**
 * Low Ticket Espião: ofertas salvas/favoritas/ideias + busca pela fila da
 * Muse (lote origin=low_ticket_espiao, tarefa meta_ads_library) e
 * agendamento (scheduled_searches com fonte meta_ads_library, 07h).
 */

export interface LowTicketOffer {
  id: string;
  name: string;
  niche: string | null;
  subniche: string | null;
  audience: string | null;
  productFormat: string | null;
  funnelFormat: string | null;
  price: number | null;
  promise: string | null;
  daysActive: number | null;
  activeAds: number | null;
  score: number;
  advertiser: string | null;
  pageUrl: string | null;
  libraryUrl: string | null;
  screenshotUrl: string | null;
  fullScreenshotUrl: string | null;
  lastSeenAt: string;
  isFavorite: boolean;
}

export interface LowTicketIdea {
  id: string;
  offerId: string | null;
  kind: string | null;
  title: string;
  audience: string | null;
  promise: string | null;
  suggestedPrice: number | null;
  isFavorite: boolean;
  createdAt: string;
}

export interface LowTicketSchedule {
  id: string;
  label: string | null;
  niche: string | null;
  quantity: number;
  isActive: boolean;
}

export interface LowTicketState {
  offers: LowTicketOffer[];
  ideas: LowTicketIdea[];
  schedules: LowTicketSchedule[];
  runningTasks: number;
  configured: boolean;
  error?: string;
}

const NOT_CONFIGURED = "Supabase não conectado neste ambiente: nada foi lido nem criado.";

interface OfferRow {
  id: string; name: string; niche: string | null; subniche: string | null;
  audience: string | null; product_format: string | null; funnel_format: string | null;
  price: number | string | null; promise: string | null;
  days_active: number | null; active_ads: number | null; score: number;
  advertiser: string | null; page_url: string | null; library_url: string | null;
  screenshot_url: string | null; full_screenshot_url: string | null;
  last_seen_at: string;
}

export function mapOfferRow(row: OfferRow, favoriteIds: Set<string>): LowTicketOffer {
  return {
    id: row.id, name: row.name, niche: row.niche, subniche: row.subniche,
    audience: row.audience, productFormat: row.product_format,
    funnelFormat: row.funnel_format,
    price: row.price === null ? null : Number(row.price),
    promise: row.promise, daysActive: row.days_active, activeAds: row.active_ads,
    score: row.score, advertiser: row.advertiser, pageUrl: row.page_url,
    libraryUrl: row.library_url, screenshotUrl: row.screenshot_url,
    fullScreenshotUrl: row.full_screenshot_url, lastSeenAt: row.last_seen_at,
    isFavorite: favoriteIds.has(row.id),
  };
}

export async function fetchLowTicketState(
  client: SupabaseClient | null,
): Promise<LowTicketState> {
  const empty: LowTicketState = {
    offers: [], ideas: [], schedules: [], runningTasks: 0, configured: false,
  };
  if (!client) return { ...empty, error: NOT_CONFIGURED };
  const { data: auth } = await client.auth.getUser();
  const [offers, favorites, ideas, schedules, tasks] = await Promise.all([
    client.from("low_ticket_offers").select("*")
      .order("score", { ascending: false }).order("last_seen_at", { ascending: false })
      .limit(500),
    auth.user
      ? client.from("low_ticket_favorites").select("offer_id").eq("profile_id", auth.user.id)
      : Promise.resolve({ data: [], error: null }),
    client.from("low_ticket_ideas").select("*")
      .order("is_favorite", { ascending: false }).order("created_at", { ascending: false })
      .limit(500),
    client.from("scheduled_searches").select("id,label,niche,quantity_per_source,is_active,sources")
      .contains("sources", ["meta_ads_library"]).order("created_at", { ascending: false }),
    client.from("search_tasks").select("id,status,filters")
      .eq("source", "meta_ads_library")
      .in("status", ["queued", "claimed", "running"]),
  ]);
  const firstError = offers.error ?? ideas.error ?? schedules.error ?? tasks.error;
  const favoriteIds = new Set(
    ((favorites.data ?? []) as { offer_id: string }[]).map((f) => f.offer_id),
  );
  return {
    offers: ((offers.data ?? []) as OfferRow[]).map((r) => mapOfferRow(r, favoriteIds)),
    ideas: ((ideas.data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: r.id as string,
      offerId: (r.offer_id as string | null) ?? null,
      kind: (r.kind as string | null) ?? null,
      title: r.title as string,
      audience: (r.audience as string | null) ?? null,
      promise: (r.promise as string | null) ?? null,
      suggestedPrice: r.suggested_price === null ? null : Number(r.suggested_price),
      isFavorite: Boolean(r.is_favorite),
      createdAt: r.created_at as string,
    })),
    schedules: ((schedules.data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: r.id as string,
      label: (r.label as string | null) ?? null,
      niche: (r.niche as string | null) ?? null,
      quantity: (r.quantity_per_source as number) ?? 15,
      isActive: Boolean(r.is_active),
    })),
    runningTasks: (tasks.data ?? []).length,
    configured: true,
    error: firstError?.message,
  };
}

/** Busca agora: lote + tarefa na fila da Muse. */
export async function createLowTicketSearch(
  client: SupabaseClient | null,
  input: LowTicketSearchInput,
): Promise<{ batchId?: string; error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const invalid = validateLowTicketSearch(input);
  if (invalid) return { error: invalid };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo para espionar ofertas." };

  const { data: batch, error: batchError } = await client
    .from("search_batches")
    .insert({ origin: "low_ticket_espiao", status: "em_execucao", created_by: auth.user.id })
    .select("id").single();
  if (batchError) return { error: batchError.message };

  const { error: taskError } = await client.from("search_tasks").insert({
    batch_id: batch.id,
    task_type: "search",
    source: "meta_ads_library",
    niche: input.niche.trim() || null,
    country: input.country.trim().toUpperCase(),
    quantity: input.quantity,
    filters: buildLowTicketTaskFilters(input),
    status: "queued",
    requested_by: auth.user.id,
    idempotency_key: `search:${batch.id}:meta_ads_library:espiao`,
  });
  if (taskError) {
    await client.from("search_batches").update({ status: "erro" }).eq("id", batch.id);
    return { error: `Lote criado, mas a tarefa não entrou na fila: ${taskError.message}` };
  }
  return { batchId: batch.id };
}

/** Programar: agendamento diário 07h (materializa no cron, igual ao Buscar). */
export async function createLowTicketSchedule(
  client: SupabaseClient | null,
  input: LowTicketSearchInput,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const invalid = validateLowTicketSearch(input);
  if (invalid) return { error: invalid };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo." };
  const niche = input.niche.trim();
  const { error } = await client.from("scheduled_searches").insert({
    label: `Espião Ticket${niche ? ` — ${niche}` : " — todos os nichos"}`,
    sources: ["meta_ads_library"],
    niche: niche || null,
    country: input.country.trim().toUpperCase(),
    quantity_per_source: input.quantity,
    run_time: "07:00",
    timezone: "America/Sao_Paulo",
    is_active: true,
    created_by: auth.user.id,
  });
  return error ? { error: error.message } : {};
}

export async function toggleLowTicketSchedule(
  client: SupabaseClient | null, id: string, isActive: boolean,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { error } = await client.from("scheduled_searches")
    .update({ is_active: isActive }).eq("id", id);
  return error ? { error: error.message } : {};
}

export async function deleteLowTicketSchedule(
  client: SupabaseClient | null, id: string,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { error } = await client.from("scheduled_searches").delete().eq("id", id);
  return error ? { error: error.message } : {};
}

export async function toggleOfferFavorite(
  client: SupabaseClient | null, offerId: string, favorite: boolean,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo." };
  if (favorite) {
    const { error } = await client.from("low_ticket_favorites")
      .upsert({ offer_id: offerId, profile_id: auth.user.id },
        { onConflict: "offer_id,profile_id", ignoreDuplicates: true });
    return error ? { error: error.message } : {};
  }
  const { error } = await client.from("low_ticket_favorites").delete()
    .eq("offer_id", offerId).eq("profile_id", auth.user.id);
  return error ? { error: error.message } : {};
}

export async function saveIdea(
  client: SupabaseClient | null,
  idea: {
    offerId?: string | null; kind?: string | null; title: string;
    audience?: string | null; promise?: string | null;
    suggestedPrice?: number | null; isFavorite?: boolean;
  },
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  if (!idea.title.trim()) return { error: "A ideia precisa de um título." };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo." };
  const { error } = await client.from("low_ticket_ideas").insert({
    offer_id: idea.offerId ?? null,
    kind: idea.kind ?? "manual",
    title: idea.title.trim(),
    audience: idea.audience ?? null,
    promise: idea.promise ?? null,
    suggested_price: idea.suggestedPrice ?? null,
    is_favorite: idea.isFavorite ?? false,
    created_by: auth.user.id,
  });
  return error ? { error: error.message } : {};
}

export async function toggleIdeaFavorite(
  client: SupabaseClient | null, id: string, favorite: boolean,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { error } = await client.from("low_ticket_ideas")
    .update({ is_favorite: favorite }).eq("id", id);
  return error ? { error: error.message } : {};
}

export async function deleteIdea(
  client: SupabaseClient | null, id: string,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { error } = await client.from("low_ticket_ideas").delete().eq("id", id);
  return error ? { error: error.message } : {};
}

export interface SwipeItem {
  id: string;
  offerId: string | null;
  title: string;
  hookType: string;
  kind: string;
  niche: string | null;
  url: string | null;
  screenshotUrl: string | null;
  notes: string | null;
}

export async function fetchSwipe(
  client: SupabaseClient | null,
): Promise<{ items: SwipeItem[]; error?: string }> {
  if (!client) return { items: [], error: NOT_CONFIGURED };
  const { data, error } = await client.from("low_ticket_swipe").select("*")
    .order("created_at", { ascending: false }).limit(500);
  if (error) return { items: [], error: error.message };
  return {
    items: ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: r.id as string,
      offerId: (r.offer_id as string | null) ?? null,
      title: r.title as string,
      hookType: (r.hook_type as string) ?? "outro",
      kind: (r.kind as string) ?? "criativo",
      niche: (r.niche as string | null) ?? null,
      url: (r.url as string | null) ?? null,
      screenshotUrl: (r.screenshot_url as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
    })),
  };
}

export async function saveSwipe(
  client: SupabaseClient | null,
  item: { offerId?: string | null; title: string; hookType: string; kind: string;
    niche?: string | null; url?: string | null; screenshotUrl?: string | null;
    notes?: string | null },
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  if (!item.title.trim()) return { error: "O item do swipe precisa de título." };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo." };
  const { error } = await client.from("low_ticket_swipe").insert({
    offer_id: item.offerId ?? null, title: item.title.trim(),
    hook_type: item.hookType, kind: item.kind, niche: item.niche ?? null,
    url: item.url ?? null, screenshot_url: item.screenshotUrl ?? null,
    notes: item.notes ?? null, created_by: auth.user.id,
  });
  return error ? { error: error.message } : {};
}

export async function deleteSwipe(
  client: SupabaseClient | null, id: string,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { error } = await client.from("low_ticket_swipe").delete().eq("id", id);
  return error ? { error: error.message } : {};
}

/** "Virar produto": cria projeto no Studio com briefing Markdown versionado. */
export async function turnIntoProduct(
  client: SupabaseClient | null,
  input: { title: string; niche?: string | null; product?: string | null; briefing: string },
): Promise<{ projectId?: string; error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  if (!input.title.trim()) return { error: "O produto precisa de nome." };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo." };
  const { data: project, error } = await client.from("projects").insert({
    name: input.title.trim(), niche: input.niche ?? null,
    product: input.product ?? input.title.trim(),
    status: "aguardando_criacao",
  }).select("id").single();
  if (error || !project) return { error: error?.message ?? "Falha ao criar projeto." };
  const { error: mdError } = await client.from("project_markdowns").insert({
    project_id: project.id, kind: "projeto",
    title: `Briefing — ${input.title.trim()}`,
    content: input.briefing, version: 1, created_by: auth.user.id,
  });
  if (mdError) {
    return { projectId: project.id, error: `Projeto criado, mas o briefing falhou: ${mdError.message}` };
  }
  return { projectId: project.id };
}

export interface ChecklistState {
  byIdea: Record<string, string[]>;
  byOffer: Record<string, string[]>;
}

export async function fetchChecklist(
  client: SupabaseClient | null,
): Promise<{ state: ChecklistState; error?: string }> {
  const empty: ChecklistState = { byIdea: {}, byOffer: {} };
  if (!client) return { state: empty, error: NOT_CONFIGURED };
  const { data, error } = await client.from("low_ticket_checklist")
    .select("idea_id,offer_id,item_key,done").eq("done", true).limit(2000);
  if (error) return { state: empty, error: error.message };
  const state: ChecklistState = { byIdea: {}, byOffer: {} };
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    if (row.idea_id) (state.byIdea[row.idea_id as string] ??= []).push(row.item_key as string);
    if (row.offer_id) (state.byOffer[row.offer_id as string] ??= []).push(row.item_key as string);
  }
  return { state };
}

export async function toggleChecklistItem(
  client: SupabaseClient | null,
  target: { ideaId?: string; offerId?: string },
  itemKey: string, done: boolean,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo." };
  const row = {
    idea_id: target.ideaId ?? null, offer_id: target.offerId ?? null,
    item_key: itemKey, done,
    done_by: done ? auth.user.id : null,
    done_at: done ? new Date().toISOString() : null,
  };
  const conflict = target.ideaId ? "idea_id,item_key" : "offer_id,item_key";
  const { error } = await client.from("low_ticket_checklist")
    .upsert(row, { onConflict: conflict });
  return error ? { error: error.message } : {};
}
