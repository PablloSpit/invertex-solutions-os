import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  allowedSearchEntities, groupSearchResults, isSearchableTerm,
  sanitizeSearchTerm, SEARCH_LIMIT_PER_ENTITY, type SearchResultItem,
} from "@/lib/domain/global-search";
import { loadRoleOverrides, loadSessionProfile } from "@/lib/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Busca global: registros reais (leads, clientes, contratos, projetos,
 * comércios Fideliza, Otimização Google) com a sessão do usuário — a RLS
 * de cada tabela e a permissão de visualizar do papel decidem o que
 * aparece. Resultado agrupado, com navegação direta. Sem entidade
 * inventada e sem dado de módulo que o papel não pode ver.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const term = sanitizeSearchTerm(
    new URL(request.url).searchParams.get("q") ?? "",
  );
  if (!isSearchableTerm(term)) {
    return NextResponse.json({ ok: true, term, groups: [] });
  }
  const overrides = await loadRoleOverrides(supabase, profile.role);
  const allowed = new Set(allowedSearchEntities(profile.role, overrides));
  const like = `%${term}%`;
  const limit = SEARCH_LIMIT_PER_ENTITY;
  const items: SearchResultItem[] = [];

  const jobs: Promise<void>[] = [];
  if (allowed.has("lead")) {
    jobs.push((async () => {
      const { data } = await supabase.from("leads")
        .select("id,company_name,niche,city,state,status")
        .or(`company_name.ilike.${like},city.ilike.${like},niche.ilike.${like},phone.ilike.${like},email.ilike.${like}`)
        .order("company_name").limit(limit);
      for (const row of data ?? []) {
        items.push({
          entity: "lead", id: row.id, title: row.company_name,
          detail: [row.niche, row.city ? `${row.city}${row.state ? `/${row.state}` : ""}` : null, row.status]
            .filter(Boolean).join(" · "),
          href: `/leads?lead=${row.id}&acao=ficha`,
        });
      }
    })());
  }
  if (allowed.has("cliente")) {
    jobs.push((async () => {
      const { data } = await supabase.from("clients")
        .select("id,company_name,contact_name,city,state,status")
        .or(`company_name.ilike.${like},contact_name.ilike.${like},city.ilike.${like},email.ilike.${like},phone.ilike.${like}`)
        .order("company_name").limit(limit);
      for (const row of data ?? []) {
        items.push({
          entity: "cliente", id: row.id, title: row.company_name,
          detail: [row.contact_name, row.city ? `${row.city}${row.state ? `/${row.state}` : ""}` : null]
            .filter(Boolean).join(" · ") || "Cliente",
          href: "/clientes",
        });
      }
    })());
  }
  if (allowed.has("contrato")) {
    jobs.push((async () => {
      // Contrato não tem título próprio: busca pela empresa do cliente/lead
      // e pela cidade/status do próprio contrato.
      const [{ data: byClient }, { data: direct }] = await Promise.all([
        supabase.from("clients").select("id,company_name")
          .ilike("company_name", like).limit(limit),
        supabase.from("contracts")
          .select("id,status,city,total_amount,created_at")
          .or(`city.ilike.${like},status.ilike.${like}`)
          .order("created_at", { ascending: false }).limit(limit),
      ]);
      const clientIds = (byClient ?? []).map((row) => row.id);
      const nameByClient = new Map((byClient ?? []).map((row) => [row.id, row.company_name]));
      const seen = new Set<string>();
      const pushContract = (row: {
        id: string; status: string; city: string | null;
        total_amount: number | null; client_id?: string | null;
      }) => {
        if (seen.has(row.id)) return;
        seen.add(row.id);
        const company = row.client_id ? nameByClient.get(row.client_id) : null;
        items.push({
          entity: "contrato", id: row.id,
          title: company ? `Contrato — ${company}` : `Contrato ${row.status}`,
          detail: [row.status, row.city,
            row.total_amount != null
              ? Number(row.total_amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
              : null].filter(Boolean).join(" · "),
          href: "/contratos",
        });
      };
      if (clientIds.length) {
        const { data: contracts } = await supabase.from("contracts")
          .select("id,status,city,total_amount,client_id,created_at")
          .in("client_id", clientIds)
          .order("created_at", { ascending: false }).limit(limit);
        for (const row of contracts ?? []) pushContract(row);
      }
      for (const row of direct ?? []) pushContract(row);
    })());
  }
  if (allowed.has("projeto")) {
    jobs.push((async () => {
      const { data } = await supabase.from("projects")
        .select("id,name,product,niche,status")
        .or(`name.ilike.${like},product.ilike.${like},niche.ilike.${like}`)
        .order("name").limit(limit);
      for (const row of data ?? []) {
        items.push({
          entity: "projeto", id: row.id, title: row.name,
          detail: [row.product, row.niche, row.status].filter(Boolean).join(" · "),
          href: "/projetos",
        });
      }
    })());
  }
  if (allowed.has("comercio")) {
    jobs.push((async () => {
      const { data } = await supabase.from("merchants")
        .select("id,display_name,slug,is_test,active")
        .is("deleted_at", null)
        .or(`display_name.ilike.${like},slug.ilike.${like}`)
        .order("display_name").limit(limit);
      for (const row of data ?? []) {
        items.push({
          entity: "comercio", id: row.id,
          title: row.is_test ? `${row.display_name} (teste fictício)` : row.display_name,
          detail: `/${row.slug}${row.active ? "" : " · inativo"}`,
          href: "/comercio-fideliza",
        });
      }
    })());
  }
  if (allowed.has("otimizacao")) {
    jobs.push((async () => {
      const { data } = await supabase.from("otimizacao_google_projects")
        .select("id,code,company_name,city,state,status")
        .or(`company_name.ilike.${like},code.ilike.${like},city.ilike.${like}`)
        .order("company_name").limit(limit);
      for (const row of data ?? []) {
        items.push({
          entity: "otimizacao", id: row.id,
          title: `${row.code} — ${row.company_name}`,
          detail: [row.city ? `${row.city}${row.state ? `/${row.state}` : ""}` : null, row.status]
            .filter(Boolean).join(" · "),
          href: "/otimizacao-google",
        });
      }
    })());
  }

  if (allowed.has("conhecimento")) {
    jobs.push((async () => {
      const { data } = await supabase.from("knowledge_articles")
        .select("id,title,category,status")
        .is("deleted_at", null)
        .or(`title.ilike.${like},category.ilike.${like}`)
        .order("title").limit(limit);
      for (const row of data ?? []) {
        items.push({
          entity: "conhecimento", id: row.id, title: row.title,
          detail: [row.category, row.status].filter(Boolean).join(" · "),
          href: "/conhecimento",
        });
      }
    })());
  }

  await Promise.all(jobs);
  return NextResponse.json({ ok: true, term, groups: groupSearchResults(items) });
}
