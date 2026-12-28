import type { SupabaseClient } from "@supabase/supabase-js";
import {
  WHATSAPP_TAG_COLORS, WHATSAPP_TAG_LABELS,
  isWhatsappLabelId, nextWhatsappLabelId, type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";

/**
 * Etiqueta oficial do sistema, usada pela aba e pelo servidor.
 * Adota a etiqueta do WhatsApp com o mesmo nome em vez de duplicar e
 * troca o número antigo, grande demais para o aparelho, por um válido.
 * Etiqueta que o dono apagou no WhatsApp só volta com `recreate`.
 */
export async function ensureWhatsappSystemLabel(
  db: SupabaseClient, owner: string, tag: WhatsappTag, recreate: boolean,
): Promise<{ id: string | null; error?: string }> {
  const { data, error } = await db.from("whatsapp_labels")
    .select("id,external_id,name,system_tag,deleted")
    .eq("owner_profile_id", owner);
  if (error) return { id: null, error: error.message };
  const labels = (data ?? []) as {
    id: string; external_id: string; name: string;
    system_tag: string | null; deleted: boolean;
  }[];
  const now = new Date().toISOString();
  const nextId = nextWhatsappLabelId(labels.map((l) => l.external_id));
  const existing = labels.find((l) => l.system_tag === tag);
  if (existing) {
    if (existing.deleted && !recreate) return { id: null };
    if (!existing.deleted && isWhatsappLabelId(existing.external_id)) {
      return { id: existing.id };
    }
    const renewed = await db.from("whatsapp_labels").update({
      external_id: nextId, origin: "sistema", deleted: false,
      updated_at: now,
    }).eq("id", existing.id).eq("owner_profile_id", owner);
    if (renewed.error) return { id: null, error: renewed.error.message };
    // Com número novo, o vínculo precisa ir de novo para o aparelho.
    await db.from("whatsapp_conversation_labels").update({
      sync_state: "pendente_envio", updated_at: now,
    }).eq("owner_profile_id", owner).eq("label_id", existing.id)
      .eq("sync_state", "sincronizada");
    return { id: existing.id };
  }
  const name = WHATSAPP_TAG_LABELS[tag].toLowerCase();
  const sameName = labels.find((l) => !l.deleted && !l.system_tag
    && l.name.trim().toLowerCase() === name);
  if (sameName) {
    const adopted = await db.from("whatsapp_labels")
      .update({ system_tag: tag, updated_at: now })
      .eq("id", sameName.id).eq("owner_profile_id", owner);
    return adopted.error
      ? { id: null, error: adopted.error.message } : { id: sameName.id };
  }
  const created = await db.from("whatsapp_labels").insert({
    owner_profile_id: owner, external_id: nextId,
    name: WHATSAPP_TAG_LABELS[tag], color: WHATSAPP_TAG_COLORS[tag],
    origin: "sistema", system_tag: tag,
  }).select("id").single();
  return created.error || !created.data
    ? { id: null, error: created.error?.message ?? "sem linha" }
    : { id: created.data.id as string };
}
