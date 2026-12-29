import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule, jsonError } from "@/lib/server/routeGuard";
import { runSiteChecks } from "@/lib/server/siteMonitor";
import {
  domainExpiryState, normalizeDomain, validateDestinationUrl,
  validateDomain,
} from "@/lib/domain/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Sites e domínios por cliente, ligados ao monitoramento da Fase 3.
 * DNS aqui é registro manual identificado (leitura/anotação): alterar
 * DNS exige integração real com o provedor e confirmação — não acontece.
 * Website Builder não é simulado: cadastra site, status e monitoramento.
 */

export async function GET() {
  const guard = await requireModule("produtos", "view", "sites e domínios");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const ref = adminClient() ?? supabase;
  const [domains, sites, checks, clients, projects, contracts, people] =
    await Promise.all([
      supabase.from("domains").select("*").is("deleted_at", null)
        .order("expires_at", { ascending: true, nullsFirst: false })
        .limit(500),
      supabase.from("monitored_sites").select("*").is("deleted_at", null)
        .order("name").limit(500),
      supabase.from("site_checks")
        .select("id,monitored_site_id,checked_at,ok,http_status,final_url,response_ms,ssl_valid,ssl_expires_at,error_message")
        .order("checked_at", { ascending: false }).limit(300),
      ref.from("clients").select("id,company_name")
        .is("deleted_at", null).order("company_name").limit(500),
      ref.from("projects").select("id,name,client_id,production_url,status")
        .order("updated_at", { ascending: false }).limit(500),
      ref.from("contracts").select("id,client_id,status,created_at")
        .order("created_at", { ascending: false }).limit(500),
      ref.from("people").select("id,full_name").eq("status", "active")
        .order("full_name").limit(300),
    ]);
  if (domains.error) return jsonError(domains.error, "Falha ao carregar domínios.", 500);
  return NextResponse.json({
    ok: true,
    domains: (domains.data ?? []).map((domain) => ({
      ...domain,
      expiry: domainExpiryState(
        domain.expires_at, domain.renewal_alert_days ?? 30),
    })),
    sites: sites.data ?? [], checks: checks.data ?? [],
    clients: clients.data ?? [], projects: projects.data ?? [],
    contracts: contracts.data ?? [], people: people.data ?? [],
  });
}

function parseDnsRecords(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.slice(0, 50);
  if (typeof value === "string" && value.trim()) {
    return value.split("\n").map((line) => line.trim()).filter(Boolean)
      .slice(0, 50).map((line) => ({ registroManual: line }));
  }
  return [];
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");

  if (action === "create_domain" || action === "create_site") {
    const guard = await requireModule("produtos", "create", "cadastrar site/domínio");
    if (!guard.ok) return guard.response;
    const { supabase, profile } = guard;
    if (action === "create_domain") {
      const domain = normalizeDomain(String(body.domain ?? ""));
      const error = validateDomain(domain);
      if (error) return NextResponse.json({ ok: false, error }, { status: 400 });
      const { data, error: insertError } = await supabase.from("domains")
        .insert({
          domain,
          client_id: body.clientId || null,
          project_id: body.projectId || null,
          contract_id: body.contractId || null,
          registrar: String(body.registrar ?? "").trim() || null,
          provider: String(body.provider ?? "").trim() || null,
          owner_name: String(body.ownerName ?? "").trim() || null,
          responsible_person_id: body.responsiblePersonId || null,
          status: String(body.status ?? "ativo"),
          expires_at: body.expiresAt || null,
          auto_renew: body.autoRenew === true,
          renewal_alert_days: Math.min(365, Math.max(0,
            Number(body.renewalAlertDays ?? 30))),
          dns_records: parseDnsRecords(body.dnsRecords),
          dns_source: "manual",
          notes: String(body.notes ?? "").trim() || null,
          portal_visible: body.portalVisible === true,
        }).select("*").single();
      if (insertError) return jsonError(insertError, "Não foi possível cadastrar o domínio.");
      return NextResponse.json({ ok: true, domain: data });
    }
    const url = String(body.url ?? "").trim();
    const urlError = validateDestinationUrl(url).error ?? null;
    if (urlError) return NextResponse.json(
      { ok: false, error: urlError }, { status: 400 });
    const { data, error } = await supabase.from("monitored_sites").insert({
      name: String(body.name ?? "").trim(),
      url,
      client_id: body.clientId || null,
      project_id: body.projectId || null,
      domain_id: body.domainId || null,
      platform: String(body.platform ?? "").trim() || null,
      hosting_provider: String(body.hostingProvider ?? "").trim() || null,
      builder_template: String(body.builderTemplate ?? "").trim() || null,
      publication_status: String(body.publicationStatus ?? "publicado"),
      active: body.active !== false,
      check_interval_minutes: Math.min(10080, Math.max(60,
        Number(body.checkIntervalMinutes ?? 1440))),
      notes: String(body.notes ?? "").trim() || null,
      portal_visible: body.portalVisible === true,
      created_by: profile.id,
    }).select("*").single();
    if (error) return jsonError(error, "Não foi possível cadastrar o site.");
    return NextResponse.json({ ok: true, site: data });
  }

  const guard = await requireModule("produtos", "edit", "editar sites e domínios");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;

  if (action === "update_domain") {
    const domain = normalizeDomain(String(body.domain ?? ""));
    const error = validateDomain(domain);
    if (error) return NextResponse.json({ ok: false, error }, { status: 400 });
    const { data, error: updateError } = await supabase.from("domains")
      .update({
        domain,
        client_id: body.clientId || null,
        project_id: body.projectId || null,
        contract_id: body.contractId || null,
        registrar: String(body.registrar ?? "").trim() || null,
        provider: String(body.provider ?? "").trim() || null,
        owner_name: String(body.ownerName ?? "").trim() || null,
        responsible_person_id: body.responsiblePersonId || null,
        status: String(body.status ?? "ativo"),
        expires_at: body.expiresAt || null,
        auto_renew: body.autoRenew === true,
        renewal_alert_days: Math.min(365, Math.max(0,
          Number(body.renewalAlertDays ?? 30))),
        dns_records: parseDnsRecords(body.dnsRecords),
        dns_source: "manual",
        notes: String(body.notes ?? "").trim() || null,
        portal_visible: body.portalVisible === true,
      }).eq("id", String(body.id ?? "")).select("*").single();
    if (updateError) return jsonError(updateError, "Não foi possível atualizar o domínio.");
    return NextResponse.json({ ok: true, domain: data });
  }

  if (action === "update_site") {
    const url = String(body.url ?? "").trim();
    const urlError = validateDestinationUrl(url).error ?? null;
    if (urlError) return NextResponse.json(
      { ok: false, error: urlError }, { status: 400 });
    const { data, error } = await supabase.from("monitored_sites").update({
      name: String(body.name ?? "").trim(), url,
      client_id: body.clientId || null,
      project_id: body.projectId || null,
      domain_id: body.domainId || null,
      platform: String(body.platform ?? "").trim() || null,
      hosting_provider: String(body.hostingProvider ?? "").trim() || null,
      builder_template: String(body.builderTemplate ?? "").trim() || null,
      publication_status: String(body.publicationStatus ?? "publicado"),
      active: body.active !== false,
      check_interval_minutes: Math.min(10080, Math.max(60,
        Number(body.checkIntervalMinutes ?? 1440))),
      notes: String(body.notes ?? "").trim() || null,
      portal_visible: body.portalVisible === true,
    }).eq("id", String(body.id ?? "")).select("*").single();
    if (error) return jsonError(error, "Não foi possível atualizar o site.");
    return NextResponse.json({ ok: true, site: data });
  }

  if (action === "delete_domain" || action === "delete_site") {
    const table = action === "delete_domain" ? "domains" : "monitored_sites";
    const { error } = await supabase.from(table)
      .update({ deleted_at: new Date().toISOString(), portal_visible: false })
      .eq("id", String(body.id ?? ""));
    if (error) return jsonError(error, "Não foi possível remover o cadastro.");
    return NextResponse.json({ ok: true });
  }

  if (action === "check_now") {
    const summary = await runSiteChecks(supabase, {
      siteId: String(body.id ?? ""), force: true,
    });
    if (summary.errors.length && summary.checked === 0) {
      return NextResponse.json(
        { ok: false, error: summary.errors.join(" ") }, { status: 400 });
    }
    return NextResponse.json({ ok: true, summary });
  }

  return NextResponse.json(
    { ok: false, error: "Ação desconhecida." }, { status: 400 });
}
