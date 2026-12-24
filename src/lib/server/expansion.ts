import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  jobBackoffSeconds, jobNextState, monitorTransition, planRuleExecution,
  type AutomationRuleDef, type InternalEvent,
} from "@/lib/domain/expansion";
import { auditEvent } from "@/lib/server/authAudit";

/**
 * Servidor da expansão: eventos internos, fila, feature flags, token de
 * aprovação (só hash), assinatura Cakto, PDF de comprovante, motor de
 * regras e incidentes do monitor. Segredo nunca em log/resposta.
 */

export async function emitInternalEvent(
  supabase: SupabaseClient,
  input: {
    type: string; origin?: string; entityType: string;
    entityId?: string | null; clientId?: string | null;
    correlationId?: string; payload?: Record<string, unknown>;
    actorId?: string | null;
  },
): Promise<InternalEvent | null> {
  const { data, error } = await supabase.from("internal_events").insert({
    type: input.type,
    origin: input.origin ?? "app",
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    client_id: input.clientId ?? null,
    ...(input.correlationId ? { correlation_id: input.correlationId } : {}),
    payload: input.payload ?? {},
    actor_id: input.actorId ?? null,
  }).select("id,type,origin,entity_type,entity_id,client_id,correlation_id,payload,created_at")
    .maybeSingle();
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    id: String(row.id), type: String(row.type), origin: String(row.origin),
    entityType: String(row.entity_type),
    entityId: (row.entity_id as string | null) ?? null,
    clientId: (row.client_id as string | null) ?? null,
    correlationId: String(row.correlation_id),
    payload: (row.payload as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at),
  };
}

export async function enqueueJob(
  supabase: SupabaseClient,
  input: {
    kind: string; payload?: Record<string, unknown>;
    dedupeKey?: string; correlationId?: string; createdBy?: string | null;
  },
): Promise<{ ok: boolean; duplicate?: boolean; error?: string }> {
  const { error } = await supabase.from("job_queue").insert({
    kind: input.kind,
    payload: input.payload ?? {},
    dedupe_key: input.dedupeKey ?? null,
    correlation_id: input.correlationId ?? null,
    created_by: input.createdBy ?? null,
  });
  if (error) {
    if (/duplicate|unique/i.test(error.message)) {
      return { ok: true, duplicate: true };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/** Marca falha do job com espera progressiva ou fila de falhas. */
export async function failJob(
  supabase: SupabaseClient, jobId: string, attempts: number,
  maxAttempts: number, error: string,
): Promise<void> {
  const next = jobNextState(attempts + 1, maxAttempts);
  await supabase.from("job_queue").update({
    state: next,
    attempts: attempts + 1,
    last_error: error.slice(0, 500),
    next_attempt_at: new Date(
      Date.now() + jobBackoffSeconds(attempts + 1) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", jobId);
}

export interface FeatureFlag {
  module: string; enabled: boolean;
  config: Record<string, unknown>; pending_reason: string | null;
}

export async function loadFeatureFlags(
  supabase: SupabaseClient,
): Promise<FeatureFlag[]> {
  const { data } = await supabase.from("feature_flags")
    .select("module,enabled,config,pending_reason").order("module");
  return (data ?? []) as FeatureFlag[];
}

export async function featureEnabled(
  supabase: SupabaseClient, module: string,
): Promise<{ enabled: boolean; pendingReason: string | null }> {
  const { data } = await supabase.from("feature_flags")
    .select("enabled,pending_reason").eq("module", module).maybeSingle();
  if (!data) return { enabled: false, pendingReason: "Aguardando configuração." };
  const row = data as { enabled: boolean; pending_reason: string | null };
  return { enabled: row.enabled, pendingReason: row.pending_reason };
}

/* ------------------------------------------------ token de aprovação */

/** Token aleatório de 256 bits; no banco fica só o hash SHA-256. */
export function newApprovalToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function contentHash(content: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(content ?? {})).digest("hex");
}

/* ------------------------------------------------ Cakto (docs 24/12/2026) */

/**
 * Valida a origem do webhook Cakto: HMAC-SHA256 de
 * "{timestamp}.{corpo cru}" com o secret como chave, header
 * X-Cakto-Signature: v1=<hex>, tolerância de 5 minutos; e o campo
 * secret do corpo em tempo constante. Sem secret configurado, rejeita.
 */
export function verifyCaktoWebhook(input: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  bodySecret: string | null;
  configuredSecret: string | null;
  nowSeconds?: number;
}): { ok: boolean; reason: string } {
  const secret = input.configuredSecret?.trim();
  if (!secret) {
    return { ok: false, reason: "Aguardando configuração: secret do webhook Cakto não configurado (DP-14)." };
  }
  if (input.signature && input.timestamp) {
    const ts = Number(input.timestamp);
    const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > 5 * 60) {
      return { ok: false, reason: "Timestamp do webhook fora da tolerância." };
    }
    const expected = createHmac("sha256", secret)
      .update(`${input.timestamp}.`).update(input.rawBody).digest("hex");
    const provided = input.signature.split(",")
      .map((part) => part.trim()).find((part) => part.startsWith("v1="));
    if (!provided) return { ok: false, reason: "Assinatura v1 ausente." };
    const a = Buffer.from(provided);
    const b = Buffer.from(`v1=${expected}`);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, reason: "Assinatura do webhook inválida." };
    }
    return { ok: true, reason: "Assinatura HMAC válida." };
  }
  if (input.bodySecret) {
    const a = Buffer.from(input.bodySecret);
    const b = Buffer.from(secret);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return { ok: true, reason: "Secret do corpo válido." };
    }
    return { ok: false, reason: "Secret do webhook inválido." };
  }
  return { ok: false, reason: "Webhook sem assinatura nem secret." };
}

/** Remove segredo e dado sensível desnecessário antes de persistir. */
export function sanitizeWebhookPayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const clean = { ...payload };
  delete clean.secret;
  return clean;
}

/* ------------------------------------------------ PDF de comprovante */

function escapePdfText(text: string): string {
  return text.replace(/[^\x20-\x7EÀ-ÿ]/g, "?")
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** PDF mínimo de uma página com o comprovante (sem dependência nova). */
export function approvalReceiptPdf(lines: string[]): Buffer {
  const content = [
    "BT /F1 13 Tf 56 780 Td",
    ...lines.slice(0, 42).map((line, index) => (
      `${index === 0 ? "" : "0 -17 Td "}(${escapePdfText(line.slice(0, 110))}) Tj`)),
    "ET",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
      + "/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`
    + `startxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

/* ------------------------------------------------ Automation Engine */

/**
 * Executa (ou simula) as regras ativas para um evento interno.
 * Simulação não grava nada nem produz efeito. Ação interna real:
 * notificar (sócios/responsável), criar_tarefa, registrar_historico.
 * Preparar aprovação/mensagem/evento externo nunca envia sozinho:
 * gera registro preparado para confirmação humana.
 */
export async function runAutomationEngine(
  supabase: SupabaseClient,
  input: {
    event: InternalEvent;
    context: Record<string, unknown>;
    simulation?: boolean;
    depth?: number;
    actorId?: string | null;
  },
): Promise<{ plans: ReturnType<typeof planRuleExecution>[]; simulation: boolean }> {
  const flags = await loadFeatureFlags(supabase);
  const engine = flags.find((f) => f.module === "automation_engine");
  const globalStop = Boolean(engine?.config?.parada_geral);
  const { data } = await supabase.from("automation_engine_rules")
    .select("id,version,state,trigger_event,conditions,actions,external_authorized,max_executions_per_period")
    .eq("trigger_event", input.event.type);
  const plans: ReturnType<typeof planRuleExecution>[] = [];
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const rule: AutomationRuleDef = {
      id: String(row.id),
      version: Number(row.version ?? 1),
      state: String(row.state),
      triggerEvent: String(row.trigger_event),
      conditions: (row.conditions as AutomationRuleDef["conditions"]) ?? null,
      actions: (row.actions as AutomationRuleDef["actions"]) ?? [],
      externalAuthorized: Boolean(row.external_authorized),
      maxExecutionsPerPeriod:
        (row.max_executions_per_period as number | null) ?? null,
    };
    let executionsInPeriod = 0;
    if (rule.maxExecutionsPerPeriod) {
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count } = await supabase.from("automation_engine_runs")
        .select("id", { count: "exact", head: true })
        .eq("rule_id", rule.id).eq("simulation", false)
        .gte("created_at", since);
      executionsInPeriod = count ?? 0;
    }
    const plan = planRuleExecution({
      rule, event: input.event, context: input.context,
      depth: input.depth ?? 0, globalStop, executionsInPeriod,
    });
    plans.push(plan);
    if (input.simulation) continue;
    const { data: run } = await supabase.from("automation_engine_runs")
      .insert({
        rule_id: rule.id, rule_version: rule.version,
        event_id: input.event.id, correlation_id: input.event.correlationId,
        simulation: false,
        state: plan.decision === "executar" ? "executando"
          : plan.decision === "bloquear" ? "bloqueada" : "ignorada",
        input: input.context, result: plan.reason,
        depth: input.depth ?? 0,
      }).select("id").maybeSingle();
    if (!run || plan.decision !== "executar") continue;
    const runId = String((run as { id: string }).id);
    let failures = 0;
    for (const action of plan.actions) {
      const result = await executeRuleAction(supabase, action.type, input);
      if (!result.ok) failures += 1;
      await supabase.from("automation_engine_run_actions").insert({
        run_id: runId, action_type: action.type,
        dedupe_key: action.dedupeKey,
        state: result.ok ? "concluida" : "falhou",
        result: result.detail, error: result.error ?? null,
      });
    }
    await supabase.from("automation_engine_runs").update({
      state: failures === 0 ? "concluida"
        : failures < plan.actions.length ? "parcial" : "falhou",
      updated_at: new Date().toISOString(),
    }).eq("id", runId);
  }
  return { plans, simulation: Boolean(input.simulation) };
}

async function executeRuleAction(
  supabase: SupabaseClient, type: string,
  input: { event: InternalEvent; context: Record<string, unknown>; actorId?: string | null },
): Promise<{ ok: boolean; detail: Record<string, unknown>; error?: string }> {
  try {
    if (type === "criar_tarefa") {
      const { data, error } = await supabase.from("tasks").insert({
        title: String(input.context.titulo ?? `Automação: ${input.event.type}`),
        description: `Criada pela regra de automação a partir do evento ${input.event.type}.`,
        client_id: input.event.clientId,
        source_key: `engine:${input.event.id}`,
        created_by: input.actorId ?? null,
      }).select("id").maybeSingle();
      if (error && !/duplicate|unique/i.test(error.message)) throw error;
      return { ok: true, detail: { taskId: (data as { id?: string } | null)?.id ?? null } };
    }
    if (type === "notificar") {
      const { data: partners } = await supabase.from("profiles")
        .select("id").eq("role", "admin_master").eq("status", "active");
      for (const partner of (partners ?? []) as { id: string }[]) {
        await supabase.from("notifications").insert({
          profile_id: partner.id, kind: "automacao",
          title: String(input.context.titulo ?? `Evento ${input.event.type}`),
          body: "Regra de automação executada. Veja Automações.",
          link: "/automacoes",
          event_key: `engine:${input.event.id}:${partner.id}`,
        });
      }
      return { ok: true, detail: { notified: (partners ?? []).length } };
    }
    if (type === "registrar_historico") {
      await auditEvent(supabase, input.actorId ?? null,
        "automacao.regra.executada", input.event.entityType,
        input.event.entityId, { evento: input.event.type });
      return { ok: true, detail: { registered: true } };
    }
    // preparar_*: nunca envia sozinho; fica preparado p/ confirmação humana.
    return {
      ok: true,
      detail: { preparado: true, aguardandoConfirmacaoHumana: true },
    };
  } catch (err) {
    return {
      ok: false, detail: {},
      error: err instanceof Error ? err.message : "Falha na ação.",
    };
  }
}

/* ------------------------------------------------ Monitor: incidentes */

/**
 * Sincroniza incidentes após as verificações: N falhas abre um único
 * incidente + alerta interno + tarefa; M sucessos recupera. Aviso ao
 * cliente não é enviado (DP-17: somente interno).
 */
export async function syncMonitorIncidents(
  supabase: SupabaseClient,
): Promise<{ opened: number; recovered: number }> {
  const { data: sites } = await supabase.from("monitored_sites")
    .select("id,name,client_id,project_id,consecutive_failures,consecutive_successes,failure_threshold,success_threshold,maintenance_from,maintenance_until,assignee_id,last_status")
    .eq("active", true).is("deleted_at", null).limit(100);
  let opened = 0;
  let recovered = 0;
  const now = new Date();
  for (const site of (sites ?? []) as Record<string, unknown>[]) {
    const { data: open } = await supabase.from("monitor_incidents")
      .select("id,state").eq("monitored_site_id", site.id)
      .in("state", ["suspeita", "aberto", "reconhecido", "em_tratamento"])
      .maybeSingle();
    const inMaintenance = Boolean(
      site.maintenance_from && site.maintenance_until
      && new Date(String(site.maintenance_from)) <= now
      && now <= new Date(String(site.maintenance_until)));
    const transition = monitorTransition({
      consecutiveFailures: Number(site.consecutive_failures ?? 0),
      consecutiveSuccesses: Number(site.consecutive_successes ?? 0),
      failureThreshold: Number(site.failure_threshold ?? 3),
      successThreshold: Number(site.success_threshold ?? 2),
      hasOpenIncident: Boolean(open), inMaintenance,
    });
    await supabase.from("monitored_sites")
      .update({ asset_state: transition.assetState })
      .eq("id", site.id);
    if (transition.action === "abrir_incidente" && !open) {
      const { data: incident } = await supabase.from("monitor_incidents")
        .insert({
          monitored_site_id: site.id,
          client_id: site.client_id ?? null,
          project_id: site.project_id ?? null,
          state: "aberto", severity: "alta",
          evidence: { motivo: transition.reason },
          assignee_id: site.assignee_id ?? null,
        }).select("id").maybeSingle();
      if (incident) {
        opened += 1;
        const incidentId = String((incident as { id: string }).id);
        await supabase.from("monitor_incident_events").insert({
          incident_id: incidentId, event: "aberto",
          detail: { motivo: transition.reason },
        });
        const event = await emitInternalEvent(supabase, {
          type: "incidente.aberto", origin: "monitor",
          entityType: "monitor_incident", entityId: incidentId,
          clientId: (site.client_id as string | null) ?? null,
          payload: { site: site.name },
        });
        if (event) {
          await runAutomationEngine(supabase, {
            event, context: { titulo: `Incidente: ${String(site.name)}` },
          });
        }
      }
    }
    if (transition.action === "recuperar_incidente" && open) {
      const incidentId = String((open as { id: string }).id);
      await supabase.from("monitor_incidents").update({
        state: "recuperado", recovered_at: now.toISOString(),
        updated_at: now.toISOString(),
      }).eq("id", incidentId);
      await supabase.from("monitor_incident_events").insert({
        incident_id: incidentId, event: "recuperado",
        detail: { motivo: transition.reason },
      });
      await emitInternalEvent(supabase, {
        type: "incidente.resolvido", origin: "monitor",
        entityType: "monitor_incident", entityId: incidentId,
        clientId: (site.client_id as string | null) ?? null,
      });
      recovered += 1;
    }
  }
  return { opened, recovered };
}
