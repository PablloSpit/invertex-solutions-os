import type { SupabaseClient } from "@supabase/supabase-js";
import { fichaSlug, saleFichas } from "@/lib/domain/sale-fichas";
import { syncMakersClientFromCakto } from "@/lib/server/socialHub";

interface ContractForFichas {
  id: string; client_id: string | null; lead_id: string | null;
  sold_by: string | null;
  services: ({ name?: string } | string)[] | null;
  items: ({ name?: string } | string)[] | null;
}

/**
 * Venda fechada abre a ficha na área do serviço: Fideliza, mini app,
 * link inteligente (todos desligados até a configuração) e cliente
 * Makers no Hub de quem vendeu. Idempotente por cliente.
 */
export async function ensureContractFichas(
  db: SupabaseClient, contract: ContractForFichas, actorProfileId: string,
): Promise<{ created: string[]; failed: string[] }> {
  const created: string[] = [];
  const failed: string[] = [];
  const names = [...(contract.services ?? []), ...(contract.items ?? [])]
    .map((item) => typeof item === "string" ? item : String(item?.name ?? ""));
  const wanted = saleFichas(names);
  const clientId = contract.client_id;
  if (!clientId) return { created, failed };
  const { data: client } = await db.from("clients")
    .select("company_name,contact_name,email,phone")
    .eq("id", clientId).maybeSingle();
  const name = String(client?.company_name ?? "Cliente");
  const slug = fichaSlug(name, contract.id.slice(0, 8));

  const step = async (
    label: string, needed: boolean, run: () => Promise<boolean>,
  ) => {
    if (!needed) return;
    try { if (await run()) created.push(label); } catch { failed.push(label); }
  };
  const exists = async (table: string) => {
    const { data, error } = await db.from(table).select("id")
      .eq("client_id", clientId).limit(1);
    if (error) throw error;
    return Boolean(data?.length);
  };

  await step("Comércio Fideliza", wanted.fideliza, async () => {
    if (await exists("merchants")) return false;
    const { data: merchant, error } = await db.from("merchants").insert({
      display_name: name.slice(0, 120), slug, active: false,
      client_id: clientId,
    }).select("id").single();
    if (error) throw error;
    const { error: programError } = await db.from("loyalty_programs").insert({
      merchant_id: merchant.id, name: `Fideliza ${name}`.slice(0, 120),
      status: "draft",
    });
    if (programError) throw programError;
    return true;
  });
  await step("Mini app", wanted.miniApp, async () => {
    if (await exists("studio_mini_apps")) return false;
    const { error } = await db.from("studio_mini_apps").insert({
      client_id: clientId, lead_id: contract.lead_id,
      template_key: "generico", name: `Mini app ${name}`.slice(0, 120),
      business_name: name, slug: `app-${slug}`, status: "inativo",
      config: { origem: "contrato", contract_id: contract.id },
      created_by: actorProfileId,
    });
    if (error) throw error;
    return true;
  });
  await step("Link inteligente", wanted.smartLink, async () => {
    if (await exists("studio_smart_links")) return false;
    const { error } = await db.from("studio_smart_links").insert({
      client_id: clientId, lead_id: contract.lead_id,
      business_name: name, slug: `link-${slug}`, status: "inativo",
      whatsapp: client?.phone ?? null, created_by: actorProfileId,
    });
    if (error) throw error;
    return true;
  });
  await step("Cliente Makers", Boolean(wanted.makers), async () => {
    let ownerId = actorProfileId;
    if (contract.sold_by) {
      const { data: person } = await db.from("people").select("profile_id")
        .eq("id", contract.sold_by).maybeSingle();
      ownerId = (person?.profile_id as string | null) ?? actorProfileId;
    }
    const { data: owner } = await db.from("profiles").select("email")
      .eq("id", ownerId).maybeSingle();
    await syncMakersClientFromCakto(db, {
      ownerId, ownerEmail: String(owner?.email ?? ""),
      packageId: wanted.makers!, action: "ativar",
      subscriptionExternalId: null, crmClientId: clientId,
      businessName: name, contactName: client?.contact_name ?? null,
      email: client?.email ?? null, whatsapp: client?.phone ?? null,
    });
    return true;
  });
  return { created, failed };
}
