import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalizeDestinationIcon, validateSavedDestination,
  type FinalDestination, type SavedDestination,
} from "@/lib/domain/proximo-lead";

const NOT_CONFIGURED = "Sistema não conectado neste ambiente. Nenhum destino é lido nem salvo aqui.";

interface DestinationRow {
  id: string;
  label: string;
  icon: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
}

function toDestination(row: DestinationRow): SavedDestination {
  return {
    id: row.id,
    label: row.label,
    icon: normalizeDestinationIcon(row.icon),
    address: row.address ?? "",
    coords: row.latitude != null && row.longitude != null
      ? { lat: row.latitude, lng: row.longitude }
      : null,
  };
}

export async function fetchSavedDestinations(
  client: SupabaseClient | null,
): Promise<{ destinations: SavedDestination[]; error?: string }> {
  if (!client) return { destinations: [], error: NOT_CONFIGURED };
  const { data, error } = await client
    .from("saved_destinations")
    .select("id,label,icon,address,latitude,longitude")
    .order("created_at", { ascending: true });
  if (error) return { destinations: [], error: error.message };
  return { destinations: ((data ?? []) as DestinationRow[]).map(toDestination) };
}

/** Salva ou atualiza o destaque pelo nome (Casa, Trabalho…), só do dono. */
export async function saveDestination(
  client: SupabaseClient | null,
  destination: FinalDestination & { id?: string },
): Promise<{ destination?: SavedDestination; error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const invalid = validateSavedDestination(destination);
  if (invalid) return { error: invalid };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo para salvar o destino." };
  const row = {
    profile_id: auth.user.id,
    label: destination.label.trim(),
    icon: normalizeDestinationIcon(destination.icon),
    address: destination.address.trim(),
    latitude: destination.coords?.lat ?? null,
    longitude: destination.coords?.lng ?? null,
    updated_at: new Date().toISOString(),
  };
  const query = destination.id
    ? client.from("saved_destinations").update(row).eq("id", destination.id)
    : client.from("saved_destinations").upsert(row, { onConflict: "profile_id,label" });
  const { data, error } = await query
    .select("id,label,icon,address,latitude,longitude")
    .single();
  if (error) return { error: error.message };
  return { destination: toDestination(data as DestinationRow) };
}

export async function deleteSavedDestination(
  client: SupabaseClient | null,
  id: string,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { error } = await client.from("saved_destinations").delete().eq("id", id);
  return error ? { error: error.message } : {};
}
