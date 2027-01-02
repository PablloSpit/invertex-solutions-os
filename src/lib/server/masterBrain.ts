import type { SupabaseClient } from "@supabase/supabase-js";
import {
  brainInputIssue, buildBrainContext, officialOfferLines, saveBrainItem, withApproved,
  type BrainDoc, type BrainFacts, type BrainInput, type BrainLayer,
} from "@/lib/domain/master-brain";
import { PROJECT_STATUS_LABELS } from "@/lib/domain/modules";
import { partnerFromAccount } from "@/lib/domain/partner";
import { parsePricingSettings } from "@/lib/domain/pricing";
import { adminClient } from "@/lib/server/accessGuard";
import { changeSecureDoc, loadSecureDoc } from "@/lib/server/secureDoc";

const EMPTY: BrainDoc = { items: [] };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Uma chave por camada: sócio e cliente nunca dividem documento. */
export function brainKey(layer: BrainLayer, ownerId: string, clientId?: string | null) {
  if (layer === "empresa") return "master_brain:empresa";
  if (layer === "socio") return `master_brain:socio:${ownerId}`;
  if (!clientId || !UUID.test(clientId)) throw new Error("Escolha o cliente.");
  return `master_brain:cliente:${clientId}`;
}

export const loadBrain = async (db: SupabaseClient, key: string): Promise<BrainDoc> =>
  (await loadSecureDoc<BrainDoc>(db, key)).value ?? { items: [] };

export const changeBrain = <R>(
  db: SupabaseClient, key: string, by: string, change: (doc: BrainDoc) => R,
) => changeSecureDoc<BrainDoc, R>(db, key, EMPTY, by, change);

/**
 * Dados do cliente lidos dos módulos, com a sessão de quem pediu: se a
 * pessoa não enxerga o cliente, não há contexto.
 */
export async function clientFacts(
  session: SupabaseClient, clientId: string,
): Promise<BrainFacts | null> {
  const { data: client } = await session.from("clients")
    .select("id,company_name,city,state").eq("id", clientId).maybeSingle();
  if (!client) return null;
  const [contracts, projects, references, tasks] = await Promise.all([
    session.from("contracts").select("services,status").eq("client_id", clientId)
      .neq("status", "cancelado").order("created_at", { ascending: false }).limit(5),
    session.from("projects").select("name,status").eq("client_id", clientId)
      .order("created_at", { ascending: false }).limit(5),
    session.from("client_references").select("id", { count: "exact", head: true })
      .eq("client_id", clientId).eq("status", "aprovada"),
    session.from("tasks").select("title").eq("client_id", clientId)
      .is("deleted_at", null).in("status", ["pendente", "em_andamento", "aguardando"])
      .limit(8),
  ]);
  const services = [...new Set((contracts.data ?? []).flatMap((contract) =>
    (Array.isArray(contract.services) ? contract.services : [])
      .map((item: unknown) => typeof item === "string" ? item
        : String((item as { name?: string })?.name ?? ""))).filter(Boolean))];
  return {
    name: String(client.company_name),
    lines: [
      `Cidade: ${[client.city, client.state].filter(Boolean).join("/") || "não informada"}`,
      `Serviços contratados: ${services.join(", ") || "nenhum contrato registrado"}`,
      ...(projects.data ?? []).map((project) =>
        `Projeto: ${project.name} (${PROJECT_STATUS_LABELS[project.status] ?? "em andamento"})`),
      `Referências aprovadas: ${references.count ?? 0}`,
      ...(tasks.data ?? []).map((task) => `Pendência: ${task.title}`),
    ],
  };
}

/** Contexto completo para uma tarefa: empresa, sócio dono e cliente. */
export async function brainContextFor(input: {
  db: SupabaseClient; session: SupabaseClient;
  owner: { id: string; email: string; name?: string | null };
  clientId?: string | null;
}): Promise<string> {
  const { db, session, owner, clientId } = input;
  const facts = clientId ? await clientFacts(session, clientId) : null;
  if (clientId && !facts) throw new Error("Cliente não encontrado.");
  const [pricing, company, partner, client] = await Promise.all([
    db.from("settings").select("value").eq("key", "pricing").maybeSingle(),
    loadBrain(db, brainKey("empresa", owner.id)),
    loadBrain(db, brainKey("socio", owner.id)),
    facts ? loadBrain(db, brainKey("cliente", owner.id, clientId)) : null,
  ]);
  return buildBrainContext({
    offer: officialOfferLines(parsePricingSettings(pricing.data?.value)),
    company: withApproved(company),
    partner: {
      name: partnerFromAccount(owner.name, owner.email) ?? "Sócio",
      items: partner.items,
    },
    client: facts ? { ...facts, items: client?.items ?? [] } : null,
  });
}

/**
 * Regras para um site do Studio. A tarefa fica visível aos dois sócios,
 * então leva só empresa e cliente; preço da InVertex não entra no site.
 */
export async function brainForSite(
  session: SupabaseClient, clientId: string | null,
): Promise<string> {
  const db = adminClient();
  if (!db) return "";
  const facts = clientId ? await clientFacts(session, clientId) : null;
  const [company, client] = await Promise.all([
    loadBrain(db, brainKey("empresa", "")),
    facts ? loadBrain(db, brainKey("cliente", "", clientId)) : null,
  ]);
  return buildBrainContext({
    offer: [],
    company: withApproved(company).filter((item) =>
      item.section === "nunca" || item.section === "padroes"),
    client: facts ? { ...facts, items: client?.items ?? [] } : null,
  });
}

/** Ideia de um funcionário IA: entra como sugestão, nunca como regra. */
export async function suggestToBrain(
  db: SupabaseClient, key: string, ownerId: string, agent: string, input: BrainInput,
) {
  const issue = brainInputIssue(input);
  if (issue) throw new Error(issue);
  return changeBrain(db, key, ownerId, (doc) => saveBrainItem(
    doc, { ...input, id: undefined }, agent, crypto.randomUUID(),
    { origin: "agente", status: "sugestao" }));
}
