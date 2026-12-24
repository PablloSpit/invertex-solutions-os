import type { SupabaseClient } from "@supabase/supabase-js";
import {
  chamadoCriticoCandidate, contratoVencendoCandidate, countAvailableUnits,
  dayKey, estoqueBaixoCandidate, isRuleKey, isUniqueViolation,
  leadSemContatoCandidate, normalizeRuleConfig, oportunidadeGrowthCandidate,
  projetoAtrasadoCandidate, propostaAprovadaCandidate,
  propostaPendenteCandidate, ruleMeta, simulationDedupeKey,
  siteIndisponivelCandidate, tarefaAtrasadaCandidate, taskSourceKey,
  type Candidate, type RuleConfig, type RuleKey,
} from "@/lib/domain/automations";

/**
 * Motor das automações A–I (Fase 3). Avalia eventos reais e produz só
 * ações internas idempotentes: tarefa, notificação interna ou
 * oportunidade para revisão humana. Nenhuma mensagem, cobrança ou
 * publicação automática — em nenhum caminho deste arquivo.
 *
 * Idempotência: antes de agir, grava automation_runs com dedupe_key
 * única (regra+entidade+janela). Conflito com execução concluída =
 * skip sem repetir ação; conflito com execução em erro = retry seguro
 * (attempts+1), porque cada ação também tem chave própria
 * (tasks.source_key, opportunities.source_key, notifications.event_key
 * por perfil). Simulação grava status simulacao com dedupe_key
 * separada (prefixo sim:) e nunca bloqueia a execução real.
 *
 * Quem chama decide o cliente: rota manual confere permissão com a
 * sessão e executa com service role quando configurado (notificação
 * para outro sócio e tarefa de outro módulo não passam na RLS da
 * sessão); cron usa service role. Sem service role, a sessão executa
 * e erros de RLS aparecem por item, sem fingir sucesso.
 */

export interface RuleSummary {
  ruleKey: RuleKey;
  evaluated: number;
  acted: number;
  skipped: number;
  errors: number;
  simulated: number;
  note?: string;
}

export interface AutomationsRunResult {
  dryRun: boolean;
  startedAt: string;
  finishedAt: string;
  summaries: RuleSummary[];
  totals: { evaluated: number; acted: number; skipped: number; errors: number; simulated: number };
}

interface PlannedAction {
  description: string;
  execute: () => Promise<string>;
}

interface EvaluatedCandidate {
  candidate: Candidate;
  detail: Record<string, unknown>;
  actions: PlannedAction[];
}

interface EngineContext {
  client: SupabaseClient;
  config: RuleConfig;
  now: Date;
  actorProfileId: string | null;
  partnerProfileIds: string[];
  personProfile: Map<string, string>;
}

const LIMIT = 500;

function fmtDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

function plusDays(now: Date, days: number): string {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

/* ------------------------------------------------------------ ações internas */

function taskAction(
  ctx: EngineContext,
  task: {
    title: string; description: string; priority: string;
    sourceKey: string; assigneePersonId?: string | null;
    clientId?: string | null; projectId?: string | null;
    contractId?: string | null; dueAt?: string | null;
  },
): PlannedAction {
  return {
    description: `Criar tarefa interna: ${task.title}`,
    execute: async () => {
      const { error } = await ctx.client.from("tasks").insert({
        title: task.title,
        description: task.description,
        status: "pendente",
        priority: task.priority,
        assignee_person_id: task.assigneePersonId ?? null,
        client_id: task.clientId ?? null,
        project_id: task.projectId ?? null,
        contract_id: task.contractId ?? null,
        due_at: task.dueAt ?? null,
        source_key: task.sourceKey,
        created_by: ctx.actorProfileId,
      });
      if (error) {
        if (isUniqueViolation(error)) return "Tarefa já existia (idempotente).";
        throw new Error(error.message);
      }
      return "Tarefa criada.";
    },
  };
}

function notifyAction(
  ctx: EngineContext,
  profileIds: (string | null | undefined)[],
  notification: { kind: string; title: string; body: string; link: string; eventKey: string },
): PlannedAction {
  const targets = [...new Set(profileIds.filter((id): id is string => Boolean(id)))];
  return {
    description: `Notificar internamente (${targets.length} pessoa(s)): ${notification.title}`,
    execute: async () => {
      if (!targets.length) return "Nenhum destinatário ativo encontrado para notificar.";
      let created = 0;
      for (const profileId of targets) {
        const { error } = await ctx.client.from("notifications").insert({
          profile_id: profileId,
          kind: notification.kind,
          title: notification.title,
          body: notification.body,
          link: notification.link,
          event_key: notification.eventKey,
        });
        if (error) {
          if (isUniqueViolation(error)) continue;
          throw new Error(error.message);
        }
        created += 1;
      }
      return created
        ? `Notificação criada para ${created} pessoa(s).`
        : "Notificação já existia (idempotente).";
    },
  };
}

function responsibleProfile(
  ctx: EngineContext, personId: string | null | undefined,
): string | null {
  return personId ? ctx.personProfile.get(personId) ?? null : null;
}

/* ---------------------------------------------------------------- avaliadores */

async function evaluateLeadSemContato(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const { data, error } = await ctx.client.from("leads")
    .select("id,company_name,status,last_contact_at,created_at,assigned_to")
    .in("status", ["frio", "morno", "quente", "interessado", "em_negociacao"])
    .order("created_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error(error.message);
  const out: EvaluatedCandidate[] = [];
  for (const lead of data ?? []) {
    const candidate = leadSemContatoCandidate(lead, ctx.config, ctx.now);
    if (!candidate) continue;
    const hot = ["quente", "interessado", "em_negociacao"].includes(lead.status);
    out.push({
      candidate,
      detail: {
        companyName: lead.company_name, status: lead.status,
        daysWithoutContact: candidate.daysWithoutContact,
      },
      actions: [taskAction(ctx, {
        title: `Retomar contato: ${lead.company_name}`,
        description: `Lead ${lead.status} sem contato registrado há ${candidate.daysWithoutContact} dia(s). Lembrete interno da automação A — nenhuma mensagem foi enviada; o contato é manual.`,
        priority: hot ? "alta" : "normal",
        sourceKey: taskSourceKey("A", lead.id, candidate.window),
        assigneePersonId: lead.assigned_to,
        dueAt: plusDays(ctx.now, 1),
      })],
    });
  }
  return out;
}

async function evaluatePropostaPendente(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const { data, error } = await ctx.client.from("proposals")
    .select("id,number,title,status,client_id,updated_at,deleted_at")
    .eq("status", "enviada").is("deleted_at", null)
    .order("updated_at", { ascending: true }).limit(LIMIT);
  if (error) throw new Error(error.message);
  const out: EvaluatedCandidate[] = [];
  for (const proposal of data ?? []) {
    const candidate = propostaPendenteCandidate(proposal, ctx.config, ctx.now);
    if (!candidate) continue;
    out.push({
      candidate,
      detail: { number: proposal.number, daysWithoutUpdate: candidate.daysWithoutUpdate },
      actions: [taskAction(ctx, {
        title: `Follow-up da proposta ${proposal.number}`,
        description: `Proposta "${proposal.title}" enviada e sem atualização há ${candidate.daysWithoutUpdate} dia(s). Follow-up manual — nenhuma mensagem foi enviada.`,
        priority: "alta",
        sourceKey: taskSourceKey("B", proposal.id, candidate.window),
        clientId: proposal.client_id,
        dueAt: plusDays(ctx.now, 1),
      })],
    });
  }
  return out;
}

async function evaluatePropostaAprovada(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const { data, error } = await ctx.client.from("proposals")
    .select("id,number,title,status,client_id,converted_contract_id,deleted_at")
    .eq("status", "aprovada").is("converted_contract_id", null)
    .is("deleted_at", null).limit(LIMIT);
  if (error) throw new Error(error.message);
  const out: EvaluatedCandidate[] = [];
  for (const proposal of data ?? []) {
    const candidate = propostaAprovadaCandidate(proposal);
    if (!candidate) continue;
    out.push({
      candidate,
      detail: { number: proposal.number },
      actions: [taskAction(ctx, {
        title: `Oferecer contrato/onboarding: proposta ${proposal.number}`,
        description: `Proposta "${proposal.title}" aprovada e ainda sem contrato. Revisão humana: preparar contrato e onboarding manualmente — a automação não cria contrato.`,
        priority: "alta",
        sourceKey: taskSourceKey("C", proposal.id),
        clientId: proposal.client_id,
        dueAt: plusDays(ctx.now, 2),
      })],
    });
  }
  return out;
}

async function evaluateContratoVencendo(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const { data, error } = await ctx.client.from("contracts")
    .select("id,status,client_id,ends_on,renewal_alert_days")
    .in("status", ["gerado", "fechado"]).not("ends_on", "is", null)
    .order("ends_on", { ascending: true }).limit(LIMIT);
  if (error) throw new Error(error.message);
  const out: EvaluatedCandidate[] = [];
  for (const contract of data ?? []) {
    const candidate = contratoVencendoCandidate(contract, ctx.config, ctx.now);
    if (!candidate || !contract.ends_on) continue;
    const overdue = candidate.daysUntilEnd < 0;
    const title = overdue
      ? `Contrato vencido em ${fmtDate(contract.ends_on)} — renovação pendente`
      : `Contrato vence em ${fmtDate(contract.ends_on)} (${candidate.daysUntilEnd} dia(s))`;
    out.push({
      candidate,
      detail: { endsOn: contract.ends_on, daysUntilEnd: candidate.daysUntilEnd },
      actions: [
        notifyAction(ctx, ctx.partnerProfileIds, {
          kind: "automacao_contrato_vencendo",
          title,
          body: "Automação D: revisar renovação com o cliente. Nenhuma cobrança foi enviada.",
          link: "/contratos",
          eventKey: candidate.dedupeKey,
        }),
        taskAction(ctx, {
          title: `Renovação de contrato (${fmtDate(contract.ends_on)})`,
          description: `${title}. Tarefa interna de renovação — contato e cobrança são manuais.`,
          priority: overdue || candidate.daysUntilEnd <= 7 ? "alta" : "normal",
          sourceKey: taskSourceKey("D", contract.id, contract.ends_on),
          clientId: contract.client_id,
          contractId: contract.id,
          dueAt: `${contract.ends_on}T12:00:00.000Z`,
        }),
      ],
    });
  }
  return out;
}

async function evaluateProjetoAtrasado(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const today = dayKey(ctx.now);
  const [projects, tasks] = await Promise.all([
    ctx.client.from("projects")
      .select("id,name,status,due_on,owner_person_id")
      .lt("due_on", today)
      .not("status", "in", "(entregue,arquivado)")
      .order("due_on", { ascending: true }).limit(LIMIT),
    ctx.client.from("tasks")
      .select("id,title,status,due_at,assignee_person_id,deleted_at")
      .in("status", ["pendente", "em_andamento", "aguardando"])
      .lt("due_at", ctx.now.toISOString()).is("deleted_at", null)
      .order("due_at", { ascending: true }).limit(LIMIT),
  ]);
  if (projects.error) throw new Error(projects.error.message);
  if (tasks.error) throw new Error(tasks.error.message);
  const out: EvaluatedCandidate[] = [];
  for (const project of projects.data ?? []) {
    const candidate = projetoAtrasadoCandidate(project, ctx.now);
    if (!candidate || !project.due_on) continue;
    out.push({
      candidate,
      detail: { name: project.name, dueOn: project.due_on, daysLate: candidate.daysLate },
      actions: [notifyAction(
        ctx,
        [responsibleProfile(ctx, project.owner_person_id), ...ctx.partnerProfileIds],
        {
          kind: "automacao_projeto_atrasado",
          title: `Projeto atrasado: ${project.name}`,
          body: `Prazo ${fmtDate(project.due_on)} vencido há ${candidate.daysLate} dia(s), status ${project.status}. Destaque interno da automação E.`,
          link: "/projetos",
          eventKey: candidate.dedupeKey,
        },
      )],
    });
  }
  for (const task of tasks.data ?? []) {
    const candidate = tarefaAtrasadaCandidate(task, ctx.now);
    if (!candidate || !task.due_at) continue;
    out.push({
      candidate,
      detail: { title: task.title, dueAt: task.due_at },
      actions: [notifyAction(
        ctx,
        [responsibleProfile(ctx, task.assignee_person_id), ...ctx.partnerProfileIds],
        {
          kind: "automacao_tarefa_atrasada",
          title: `Tarefa atrasada: ${task.title}`,
          body: "Prazo vencido sem conclusão. Destaque interno da automação E — nenhuma tarefa nova foi criada.",
          link: "/tarefas",
          eventKey: candidate.dedupeKey,
        },
      )],
    });
  }
  return out;
}

async function evaluateChamadoCritico(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const { data, error } = await ctx.client.from("support_tickets")
    .select("id,number,subject,priority,status,assignee_person_id,deleted_at")
    .eq("priority", "critica").in("status", ["aberto", "em_atendimento"])
    .is("deleted_at", null).limit(LIMIT);
  if (error) throw new Error(error.message);
  const out: EvaluatedCandidate[] = [];
  for (const ticket of data ?? []) {
    const candidate = chamadoCriticoCandidate(ticket);
    if (!candidate) continue;
    out.push({
      candidate,
      detail: { number: ticket.number, status: ticket.status },
      actions: [notifyAction(
        ctx,
        [responsibleProfile(ctx, ticket.assignee_person_id), ...ctx.partnerProfileIds],
        {
          kind: "automacao_chamado_critico",
          title: `Chamado crítico ${ticket.number}: ${ticket.subject}`,
          body: `Prioridade crítica, status ${ticket.status === "aberto" ? "aberto" : "em atendimento"}. Alerta interno da automação F.`,
          link: "/atendimento",
          eventKey: candidate.dedupeKey,
        },
      )],
    });
  }
  return out;
}

async function evaluateOportunidadeGrowth(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const [clients, opportunities] = await Promise.all([
    ctx.client.from("clients")
      .select("id,company_name,status,last_contact_at,deleted_at")
      .eq("status", "active").is("deleted_at", null).limit(LIMIT),
    ctx.client.from("opportunities")
      .select("client_id").in("status", ["aberta", "em_contato"]).limit(2000),
  ]);
  if (clients.error) throw new Error(clients.error.message);
  if (opportunities.error) throw new Error(opportunities.error.message);
  const withOpen = new Set((opportunities.data ?? []).map((row) => row.client_id));
  const out: EvaluatedCandidate[] = [];
  for (const client of clients.data ?? []) {
    const candidate = oportunidadeGrowthCandidate(
      client, withOpen.has(client.id), ctx.config, ctx.now);
    if (!candidate) continue;
    const justification = candidate.daysWithoutContact === null
      ? "Cliente ativo sem contato registrado e sem oportunidade aberta. Revisão humana antes de qualquer abordagem."
      : `Cliente ativo sem contato registrado há ${candidate.daysWithoutContact} dia(s) e sem oportunidade aberta. Revisão humana antes de qualquer abordagem.`;
    out.push({
      candidate,
      detail: { companyName: client.company_name, daysWithoutContact: candidate.daysWithoutContact },
      actions: [{
        description: `Criar oportunidade Growth para revisão: ${client.company_name}`,
        execute: async () => {
          const { error } = await ctx.client.from("opportunities").insert({
            client_id: client.id,
            kind: "novo_servico",
            title: `Oportunidade Growth — ${client.company_name}`,
            justification,
            status: "aberta",
            source_key: `auto:G:${client.id}:${candidate.window}`,
            created_by: ctx.actorProfileId,
          });
          if (error) {
            if (isUniqueViolation(error)) return "Oportunidade já existia (idempotente).";
            throw new Error(error.message);
          }
          return "Oportunidade criada para revisão humana.";
        },
      }],
    });
  }
  return out;
}

async function evaluateEstoqueBaixo(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const [products, units] = await Promise.all([
    ctx.client.from("inventory_products")
      .select("id,name,min_stock,status")
      .eq("status", "active").gt("min_stock", 0).limit(LIMIT),
    // Contagem em memória das unidades em estoque (teto alto e explícito).
    ctx.client.from("inventory_units")
      .select("product_id,status").eq("status", "em_estoque").limit(10000),
  ]);
  if (products.error) throw new Error(products.error.message);
  if (units.error) throw new Error(units.error.message);
  const available = countAvailableUnits(units.data ?? []);
  const out: EvaluatedCandidate[] = [];
  for (const product of products.data ?? []) {
    const candidate = estoqueBaixoCandidate(
      product, available.get(product.id) ?? 0, ctx.now);
    if (!candidate) continue;
    out.push({
      candidate,
      detail: {
        name: product.name, available: candidate.available,
        minStock: product.min_stock, missing: candidate.missing,
      },
      actions: [notifyAction(ctx, ctx.partnerProfileIds, {
        kind: "automacao_estoque_baixo",
        title: `Estoque baixo: ${product.name}`,
        body: `${candidate.available} unidade(s) em estoque, mínimo ${product.min_stock} (faltam ${candidate.missing}). Alerta interno da automação H.`,
        link: "/estoque",
        eventKey: candidate.dedupeKey,
      })],
    });
  }
  return out;
}

async function evaluateSiteIndisponivel(ctx: EngineContext): Promise<EvaluatedCandidate[]> {
  const { data, error } = await ctx.client.from("monitored_sites")
    .select("id,name,url,client_id,project_id,active,consecutive_failures,last_checked_at,deleted_at")
    .eq("active", true).is("deleted_at", null).limit(LIMIT);
  if (error) throw new Error(error.message);
  const out: EvaluatedCandidate[] = [];
  for (const site of data ?? []) {
    const candidate = siteIndisponivelCandidate(site, ctx.config);
    if (!candidate) continue;
    out.push({
      candidate,
      detail: { name: site.name, url: site.url, consecutiveFailures: site.consecutive_failures },
      actions: [
        taskAction(ctx, {
          title: `Incidente: site indisponível — ${site.name}`,
          description: `${site.url} falhou ${site.consecutive_failures} verificação(ões) seguida(s) no monitoramento. Incidente interno da automação I — verificar hospedagem/DNS manualmente.`,
          priority: "critica",
          sourceKey: taskSourceKey("I", site.id, candidate.window),
          clientId: site.client_id,
          projectId: site.project_id,
          dueAt: ctx.now.toISOString(),
        }),
        notifyAction(ctx, ctx.partnerProfileIds, {
          kind: "automacao_site_indisponivel",
          title: `Site indisponível: ${site.name}`,
          body: `${site.consecutive_failures} falha(s) seguida(s) no monitoramento de ${site.url}.`,
          link: "/automacoes",
          eventKey: candidate.dedupeKey,
        }),
      ],
    });
  }
  return out;
}

const EVALUATORS: Record<RuleKey, (ctx: EngineContext) => Promise<EvaluatedCandidate[]>> = {
  lead_sem_contato: evaluateLeadSemContato,
  proposta_pendente: evaluatePropostaPendente,
  proposta_aprovada: evaluatePropostaAprovada,
  contrato_vencendo: evaluateContratoVencendo,
  projeto_atrasado: evaluateProjetoAtrasado,
  chamado_critico: evaluateChamadoCritico,
  oportunidade_growth: evaluateOportunidadeGrowth,
  estoque_baixo: evaluateEstoqueBaixo,
  site_indisponivel: evaluateSiteIndisponivel,
};

/* ------------------------------------------------------------------- motor */

interface RuleRow { key: string; enabled: boolean; config: unknown }

async function loadPartnersAndPeople(client: SupabaseClient) {
  const [profiles, people] = await Promise.all([
    client.from("profiles").select("id")
      .eq("role", "admin_master").eq("status", "active"),
    client.from("people").select("id,profile_id").not("profile_id", "is", null),
  ]);
  if (profiles.error) throw new Error(profiles.error.message);
  const personProfile = new Map<string, string>();
  for (const person of people.data ?? []) {
    if (person.profile_id) personProfile.set(person.id, person.profile_id);
  }
  return {
    partnerProfileIds: (profiles.data ?? []).map((row) => row.id),
    personProfile,
  };
}

async function processCandidate(
  client: SupabaseClient,
  ruleKey: RuleKey,
  item: EvaluatedCandidate,
  options: { dryRun: boolean; actorProfileId: string | null; runStamp: string },
  summary: RuleSummary,
): Promise<void> {
  const planned = item.actions.map((action) => action.description);
  const detail = { ...item.detail, actions: planned };

  if (options.dryRun) {
    // Simulação não executa ação e usa chave própria: nunca bloqueia
    // a execução real da mesma janela.
    const { error } = await client.from("automation_runs").insert({
      rule_key: ruleKey,
      dedupe_key: simulationDedupeKey(
        ruleKey, item.candidate.entityId, item.candidate.window, options.runStamp),
      status: "simulacao",
      entity_type: item.candidate.entityType,
      entity_id: item.candidate.entityId,
      detail,
      attempts: 1,
      created_by: options.actorProfileId,
      finished_at: new Date().toISOString(),
    });
    if (error && !isUniqueViolation(error)) {
      summary.note = `Simulação avaliada, mas não registrada no histórico: ${error.message}`;
    }
    summary.simulated += 1;
    return;
  }

  // Claim idempotente: nasce "erro" (interrompida) e só vira
  // "concluido" depois das ações; queda no meio permite retry seguro.
  const claim = await client.from("automation_runs").insert({
    rule_key: ruleKey,
    dedupe_key: item.candidate.dedupeKey,
    status: "erro",
    entity_type: item.candidate.entityType,
    entity_id: item.candidate.entityId,
    detail,
    attempts: 1,
    error_message: "Execução em andamento ou interrompida antes de concluir.",
    created_by: options.actorProfileId,
  }).select("id,attempts").single();

  let runId: string;
  let attempts = 1;
  if (claim.error) {
    if (!isUniqueViolation(claim.error)) {
      summary.errors += 1;
      summary.note = claim.error.message;
      return;
    }
    const { data: existing, error: fetchError } = await client
      .from("automation_runs").select("id,status,attempts")
      .eq("dedupe_key", item.candidate.dedupeKey).maybeSingle();
    if (fetchError || !existing) {
      summary.errors += 1;
      summary.note = fetchError?.message ?? "Execução duplicada não localizada.";
      return;
    }
    if (existing.status === "concluido") {
      // Já materializado nesta janela: skip sem repetir ação. Não grava
      // linha nova porque a dedupe_key é única por desenho.
      summary.skipped += 1;
      return;
    }
    attempts = (existing.attempts ?? 1) + 1;
    const { error: retryError } = await client.from("automation_runs")
      .update({
        status: "erro", attempts, detail,
        error_message: "Execução em andamento ou interrompida antes de concluir.",
        finished_at: null,
      })
      .eq("id", existing.id);
    if (retryError) {
      summary.errors += 1;
      summary.note = retryError.message;
      return;
    }
    runId = existing.id;
  } else {
    runId = claim.data.id;
  }

  try {
    const results: string[] = [];
    for (const action of item.actions) {
      results.push(await action.execute());
    }
    await client.from("automation_runs").update({
      status: "concluido",
      attempts,
      detail: { ...detail, results },
      error_message: null,
      finished_at: new Date().toISOString(),
    }).eq("id", runId);
    summary.acted += 1;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Falha na ação da automação.";
    await client.from("automation_runs").update({
      status: "erro",
      attempts,
      error_message: message,
      finished_at: new Date().toISOString(),
    }).eq("id", runId);
    summary.errors += 1;
  }
}

export async function runAutomations(
  client: SupabaseClient,
  options: {
    dryRun: boolean;
    ruleKey?: RuleKey;
    actorProfileId?: string | null;
    now?: Date;
  },
): Promise<AutomationsRunResult> {
  const now = options.now ?? new Date();
  const startedAt = now.toISOString();
  const runStamp = `${startedAt}:${Math.random().toString(36).slice(2, 8)}`;
  const actorProfileId = options.actorProfileId ?? null;

  const { data: ruleRows, error: rulesError } = await client
    .from("automation_rules").select("key,enabled,config");
  if (rulesError) throw new Error(rulesError.message);
  const rules = new Map<RuleKey, RuleRow>();
  for (const row of (ruleRows ?? []) as RuleRow[]) {
    if (isRuleKey(row.key)) rules.set(row.key, row);
  }

  const selected = options.ruleKey
    ? [options.ruleKey]
    : [...rules.keys()];
  const { partnerProfileIds, personProfile } = await loadPartnersAndPeople(client);

  const summaries: RuleSummary[] = [];
  for (const ruleKey of selected) {
    const summary: RuleSummary = {
      ruleKey, evaluated: 0, acted: 0, skipped: 0, errors: 0, simulated: 0,
    };
    summaries.push(summary);
    const rule = rules.get(ruleKey);
    if (!rule) {
      summary.errors += 1;
      summary.note = `Regra ${ruleMeta(ruleKey).letter} não encontrada (migration 035 aplicada?).`;
      continue;
    }
    if (!options.dryRun && !rule.enabled) {
      summary.note = "Regra desligada: nada executado. Simule ou ligue a regra.";
      continue;
    }
    try {
      const ctx: EngineContext = {
        client,
        config: normalizeRuleConfig(ruleKey, rule.config),
        now,
        actorProfileId,
        partnerProfileIds,
        personProfile,
      };
      const candidates = await EVALUATORS[ruleKey](ctx);
      summary.evaluated = candidates.length;
      for (const item of candidates) {
        await processCandidate(
          client, ruleKey, item,
          { dryRun: options.dryRun, actorProfileId, runStamp }, summary);
      }
    } catch (err) {
      summary.errors += 1;
      summary.note = err instanceof Error ? err.message : "Falha ao avaliar a regra.";
    }
  }

  const totals = summaries.reduce(
    (acc, s) => ({
      evaluated: acc.evaluated + s.evaluated,
      acted: acc.acted + s.acted,
      skipped: acc.skipped + s.skipped,
      errors: acc.errors + s.errors,
      simulated: acc.simulated + s.simulated,
    }),
    { evaluated: 0, acted: 0, skipped: 0, errors: 0, simulated: 0 },
  );
  return {
    dryRun: options.dryRun,
    startedAt,
    finishedAt: new Date().toISOString(),
    summaries,
    totals,
  };
}
