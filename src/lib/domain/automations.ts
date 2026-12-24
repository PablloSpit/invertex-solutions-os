/**
 * Automações A–I + monitoramento + marketing/conhecimento (Fase 3).
 * Domínio puro e testável: decisão de janela, chaves de deduplicação
 * determinísticas, validação de configuração e guarda SSRF. Nenhuma
 * função aqui acessa banco ou rede; o motor fica em
 * src/lib/server/automations.ts e a verificação real de site em
 * src/lib/server/siteMonitor.ts.
 *
 * Regra permanente: nenhuma ação externa automática. As automações só
 * criam tarefa interna, notificação interna ou oportunidade para
 * revisão humana — nunca mensagem, cobrança ou publicação.
 */

export const RULE_KEYS = [
  "lead_sem_contato",
  "proposta_pendente",
  "proposta_aprovada",
  "contrato_vencendo",
  "projeto_atrasado",
  "chamado_critico",
  "oportunidade_growth",
  "estoque_baixo",
  "site_indisponivel",
] as const;
export type RuleKey = (typeof RULE_KEYS)[number];

export function isRuleKey(value: unknown): value is RuleKey {
  return typeof value === "string"
    && (RULE_KEYS as readonly string[]).includes(value);
}

export interface RuleConfigField {
  field: string;
  label: string;
  defaultValue: number;
  min: number;
  max: number;
}

export interface RuleMeta {
  key: RuleKey;
  letter: string;
  name: string;
  description: string;
  configFields: RuleConfigField[];
}

/** Espelha o seed da migration 035 (nome/descrição/config padrão). */
export const RULE_META: RuleMeta[] = [
  {
    key: "lead_sem_contato", letter: "A", name: "Lead sem contato",
    description: "Lead sem interação pelo período configurado gera lembrete interno. Nunca envia mensagem.",
    configFields: [{ field: "dias_sem_contato", label: "Dias sem contato", defaultValue: 3, min: 1, max: 365 }],
  },
  {
    key: "proposta_pendente", letter: "B", name: "Proposta pendente",
    description: "Proposta enviada sem atualização após o prazo gera tarefa de follow-up.",
    configFields: [{ field: "dias_sem_atualizacao", label: "Dias sem atualização", defaultValue: 3, min: 1, max: 365 }],
  },
  {
    key: "proposta_aprovada", letter: "C", name: "Proposta aprovada",
    description: "Proposta aprovada sem contrato gera tarefa para oferecer contrato e onboarding, com revisão humana. Não cria contrato.",
    configFields: [],
  },
  {
    key: "contrato_vencendo", letter: "D", name: "Contrato vencendo",
    description: "Contrato dentro da janela de vencimento notifica os sócios e cria tarefa de renovação.",
    configFields: [{ field: "dias_antes", label: "Dias antes do vencimento", defaultValue: 30, min: 1, max: 365 }],
  },
  {
    key: "projeto_atrasado", letter: "E", name: "Projeto/tarefa atrasado",
    description: "Projeto ou tarefa vencido sem conclusão notifica responsável e sócios (uma vez por dia).",
    configFields: [],
  },
  {
    key: "chamado_critico", letter: "F", name: "Chamado crítico",
    description: "Chamado crítico aberto notifica responsáveis e sócios.",
    configFields: [],
  },
  {
    key: "oportunidade_growth", letter: "G", name: "Oportunidade Growth",
    description: "Cliente ativo sem contato recente e sem oportunidade aberta gera oportunidade para revisão humana.",
    configFields: [{ field: "dias_sem_contato", label: "Dias sem contato", defaultValue: 60, min: 1, max: 730 }],
  },
  {
    key: "estoque_baixo", letter: "H", name: "Estoque baixo",
    description: "Produto abaixo do estoque mínimo gera alerta interno de reposição.",
    configFields: [],
  },
  {
    key: "site_indisponivel", letter: "I", name: "Site indisponível",
    description: "Falhas repetidas confirmadas no monitoramento criam incidente interno e notificam.",
    configFields: [{ field: "falhas_para_incidente", label: "Falhas seguidas para incidente", defaultValue: 3, min: 1, max: 50 }],
  },
];

export function ruleMeta(key: RuleKey): RuleMeta {
  return RULE_META.find((rule) => rule.key === key) as RuleMeta;
}

export type RuleConfig = Record<string, number>;

export function defaultRuleConfig(key: RuleKey): RuleConfig {
  const config: RuleConfig = {};
  for (const field of ruleMeta(key).configFields) {
    config[field.field] = field.defaultValue;
  }
  return config;
}

/**
 * Valida a configuração enviada pela tela/API: só campos conhecidos da
 * regra, números inteiros dentro da faixa. Campo ausente volta ao
 * padrão; qualquer valor inválido rejeita a configuração inteira.
 */
export function validateRuleConfig(
  key: RuleKey, input: unknown,
): { ok: true; config: RuleConfig } | { ok: false; error: string } {
  if (input === undefined || input === null) {
    return { ok: true, config: defaultRuleConfig(key) };
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Configuração inválida: esperado um objeto." };
  }
  const meta = ruleMeta(key);
  const known = new Map(meta.configFields.map((f) => [f.field, f]));
  const config = defaultRuleConfig(key);
  for (const [field, value] of Object.entries(input as Record<string, unknown>)) {
    const spec = known.get(field);
    if (!spec) {
      return { ok: false, error: `Configuração desconhecida para esta regra: ${field}.` };
    }
    if (typeof value !== "number" || !Number.isInteger(value)
      || value < spec.min || value > spec.max) {
      return {
        ok: false,
        error: `${spec.label} deve ser um número inteiro entre ${spec.min} e ${spec.max}.`,
      };
    }
    config[field] = value;
  }
  return { ok: true, config };
}

/** Config gravada no banco: inválida/ausente cai para o padrão, sem quebrar o motor. */
export function normalizeRuleConfig(key: RuleKey, stored: unknown): RuleConfig {
  const result = validateRuleConfig(key, stored ?? {});
  return result.ok ? result.config : defaultRuleConfig(key);
}

/* ------------------------------------------------------------------ datas
 * Janelas usam o dia civil de America/Sao_Paulo (fuso da operação),
 * não o dia UTC: dedupe por dia/mês acompanha o calendário da equipe. */

const DAY_MS = 24 * 60 * 60 * 1000;

export function dayKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function monthKey(date: Date): string {
  return dayKey(date).slice(0, 7);
}

/** Data (YYYY-MM-DD) de um timestamp ISO no fuso da operação. */
export function isoDayKey(iso: string): string {
  return dayKey(new Date(iso));
}

/** Dia civil em que a janela abre: referência + dias. */
export function windowDayKey(referenceIso: string, days: number): string {
  return dayKey(new Date(new Date(referenceIso).getTime() + days * DAY_MS));
}

export function daysSince(referenceIso: string, now: Date): number {
  return Math.floor((now.getTime() - new Date(referenceIso).getTime()) / DAY_MS);
}

/* ------------------------------------------------------- chaves idempotentes
 * dedupe_key (automation_runs) e source_key (tasks/opportunities) são
 * determinísticas por regra+entidade+janela: rodar de novo na mesma
 * janela não duplica ação. Simulação usa prefixo próprio com carimbo
 * da simulação e nunca ocupa a chave da execução real. */

export function dedupeKey(rule: RuleKey, entityId: string, window: string): string {
  return `auto:${rule}:${entityId}:${window}`;
}

export function simulationDedupeKey(
  rule: RuleKey, entityId: string, window: string, runStamp: string,
): string {
  return `sim:${rule}:${entityId}:${window}:${runStamp}`;
}

export function taskSourceKey(letter: string, entityId: string, window?: string): string {
  return window ? `auto:${letter}:${entityId}:${window}` : `auto:${letter}:${entityId}`;
}

/** Violação de unicidade do Postgres (chave já materializada). */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null
    && (error as { code?: unknown }).code === "23505";
}

/* ------------------------------------------------------------ decisões A–I
 * Cada função recebe a linha real + config + agora e devolve o
 * candidato (janela e chaves) ou null quando a regra não dispara. */

export interface Candidate {
  entityType: string;
  entityId: string;
  window: string;
  dedupeKey: string;
}

const LEAD_OPEN_STATUSES = ["frio", "morno", "quente", "interessado", "em_negociacao"];

export function leadSemContatoCandidate(
  lead: { id: string; status: string; last_contact_at: string | null; created_at: string },
  config: RuleConfig, now: Date,
): (Candidate & { referenceIso: string; daysWithoutContact: number }) | null {
  if (!LEAD_OPEN_STATUSES.includes(lead.status)) return null;
  const dias = config.dias_sem_contato;
  const referenceIso = lead.last_contact_at ?? lead.created_at;
  const elapsed = daysSince(referenceIso, now);
  if (elapsed < dias) return null;
  // Janela = dia em que o prazo venceu; novo contato muda a referência
  // e abre janela nova, sem lembrete diário repetido para o mesmo fato.
  const window = windowDayKey(referenceIso, dias);
  return {
    entityType: "lead", entityId: lead.id, window,
    dedupeKey: dedupeKey("lead_sem_contato", lead.id, window),
    referenceIso, daysWithoutContact: elapsed,
  };
}

export function propostaPendenteCandidate(
  proposal: { id: string; status: string; updated_at: string; deleted_at?: string | null },
  config: RuleConfig, now: Date,
): (Candidate & { daysWithoutUpdate: number }) | null {
  if (proposal.status !== "enviada" || proposal.deleted_at) return null;
  const elapsed = daysSince(proposal.updated_at, now);
  if (elapsed < config.dias_sem_atualizacao) return null;
  const window = isoDayKey(proposal.updated_at);
  return {
    entityType: "proposal", entityId: proposal.id, window,
    dedupeKey: dedupeKey("proposta_pendente", proposal.id, window),
    daysWithoutUpdate: elapsed,
  };
}

export function propostaAprovadaCandidate(
  proposal: { id: string; status: string; converted_contract_id: string | null; deleted_at?: string | null },
): Candidate | null {
  if (proposal.status !== "aprovada" || proposal.converted_contract_id
    || proposal.deleted_at) return null;
  return {
    entityType: "proposal", entityId: proposal.id, window: "sem-contrato",
    dedupeKey: dedupeKey("proposta_aprovada", proposal.id, "sem-contrato"),
  };
}

export function contratoVencendoCandidate(
  contract: {
    id: string; status: string; ends_on: string | null;
    renewal_alert_days?: number | null;
  },
  config: RuleConfig, now: Date,
): (Candidate & { daysUntilEnd: number; alertDays: number }) | null {
  if (!["gerado", "fechado"].includes(contract.status) || !contract.ends_on) {
    return null;
  }
  // Respeita o menor entre a janela da regra e o alerta do contrato.
  const alertDays = Math.min(
    config.dias_antes,
    contract.renewal_alert_days ?? config.dias_antes,
  );
  const today = dayKey(now);
  const daysUntilEnd = Math.round(
    (Date.parse(`${contract.ends_on}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS,
  );
  // Vencido e ainda gerado/fechado também precisa de renovação; a
  // janela é o próprio ends_on, então o fato gera ação uma única vez.
  if (daysUntilEnd > alertDays) return null;
  return {
    entityType: "contract", entityId: contract.id, window: contract.ends_on,
    dedupeKey: dedupeKey("contrato_vencendo", contract.id, contract.ends_on),
    daysUntilEnd, alertDays,
  };
}

export function projetoAtrasadoCandidate(
  project: { id: string; status: string; due_on: string | null },
  now: Date,
): (Candidate & { daysLate: number }) | null {
  if (!project.due_on || ["entregue", "arquivado"].includes(project.status)) {
    return null;
  }
  const today = dayKey(now);
  if (project.due_on >= today) return null;
  const daysLate = Math.round(
    (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${project.due_on}T12:00:00Z`)) / DAY_MS,
  );
  const window = today;
  return {
    entityType: "project", entityId: project.id, window,
    dedupeKey: dedupeKey("projeto_atrasado", `project:${project.id}`, window),
    daysLate,
  };
}

export function tarefaAtrasadaCandidate(
  task: { id: string; status: string; due_at: string | null; deleted_at?: string | null },
  now: Date,
): Candidate | null {
  if (!task.due_at || task.deleted_at) return null;
  if (!["pendente", "em_andamento", "aguardando"].includes(task.status)) return null;
  if (new Date(task.due_at).getTime() >= now.getTime()) return null;
  const window = dayKey(now);
  return {
    entityType: "task", entityId: task.id, window,
    dedupeKey: dedupeKey("projeto_atrasado", `task:${task.id}`, window),
  };
}

export function chamadoCriticoCandidate(
  ticket: { id: string; priority: string; status: string; deleted_at?: string | null },
): Candidate | null {
  if (ticket.priority !== "critica" || ticket.deleted_at) return null;
  if (!["aberto", "em_atendimento"].includes(ticket.status)) return null;
  return {
    entityType: "support_ticket", entityId: ticket.id, window: ticket.status,
    dedupeKey: dedupeKey("chamado_critico", ticket.id, ticket.status),
  };
}

export function oportunidadeGrowthCandidate(
  client: {
    id: string; status: string; last_contact_at: string | null;
    deleted_at?: string | null;
  },
  hasOpenOpportunity: boolean, config: RuleConfig, now: Date,
): (Candidate & { daysWithoutContact: number | null }) | null {
  if (client.status !== "active" || client.deleted_at) return null;
  // Sem contato recente E sem oportunidade aberta: com oportunidade já
  // aberta, gerar outra duplicaria o trabalho de revisão humana.
  if (hasOpenOpportunity) return null;
  const daysWithoutContact = client.last_contact_at
    ? daysSince(client.last_contact_at, now) : null;
  if (daysWithoutContact !== null && daysWithoutContact < config.dias_sem_contato) {
    return null;
  }
  const window = monthKey(now);
  return {
    entityType: "client", entityId: client.id, window,
    dedupeKey: dedupeKey("oportunidade_growth", client.id, window),
    daysWithoutContact,
  };
}

export function estoqueBaixoCandidate(
  product: { id: string; min_stock: number; status?: string },
  available: number, now: Date,
): (Candidate & { available: number; missing: number }) | null {
  if (product.status && product.status !== "active") return null;
  if (product.min_stock <= 0 || available >= product.min_stock) return null;
  const window = `${available}:${dayKey(now)}`;
  return {
    entityType: "inventory_product", entityId: product.id, window,
    dedupeKey: dedupeKey("estoque_baixo", product.id, window),
    available, missing: product.min_stock - available,
  };
}

/** Saldo em estoque a partir das unidades reais (status em_estoque). */
export function countAvailableUnits(
  units: { product_id: string; status: string }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const unit of units) {
    if (unit.status !== "em_estoque") continue;
    counts.set(unit.product_id, (counts.get(unit.product_id) ?? 0) + 1);
  }
  return counts;
}

export function siteIndisponivelCandidate(
  site: {
    id: string; active: boolean; consecutive_failures: number;
    last_checked_at: string | null; deleted_at?: string | null;
  },
  config: RuleConfig,
): Candidate | null {
  if (!site.active || site.deleted_at) return null;
  if (site.consecutive_failures < config.falhas_para_incidente) return null;
  const window = site.last_checked_at ? isoDayKey(site.last_checked_at) : "sem-verificacao";
  return {
    entityType: "monitored_site", entityId: site.id, window,
    dedupeKey: dedupeKey("site_indisponivel", site.id, window),
  };
}

/* ------------------------------------------------------------- monitoramento */

export function siteCheckDue(
  site: { active: boolean; check_interval_minutes: number; last_checked_at: string | null },
  now: Date,
): boolean {
  if (!site.active) return false;
  if (!site.last_checked_at) return true;
  const elapsedMs = now.getTime() - new Date(site.last_checked_at).getTime();
  return elapsedMs >= site.check_interval_minutes * 60 * 1000;
}

export function nextConsecutiveFailures(current: number, ok: boolean): number {
  return ok ? 0 : current + 1;
}

/* ------------------------------------------------------------------- SSRF
 * Guarda pura de URL/IP. O servidor ainda resolve o DNS e revalida
 * cada redirect (siteMonitor.ts); aqui ficam as regras testáveis. */

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (nums.some((n) => Number.isNaN(n) || n > 255)) return null;
  return nums;
}

export function isPrivateIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const v4 = parseIpv4(clean);
  if (v4) {
    const [a, b] = v4;
    if (a === 0 || a === 10 || a === 127) return true; // rede local/loopback
    if (a === 169 && b === 254) return true; // link-local + metadata cloud
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0) return true; // 192.0.0.0/24 + 192.0.2.0/24 abaixo
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a === 198 && b === 51) return true; // TEST-NET-2
    if (a === 203 && b === 0) return true; // TEST-NET-3
    if (a >= 224) return true; // multicast/reservado
    return false;
  }
  if (clean.includes(":")) {
    if (clean === "::" || clean === "::1") return true;
    const mapped = clean.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const first = clean.split(":")[0];
    const head = first === "" ? 0 : Number.parseInt(first, 16);
    if (Number.isNaN(head)) return true; // não parseou: bloqueia
    if ((head & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((head & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((head & 0xff00) === 0xff00) return true; // multicast
    return false;
  }
  return true; // não é IP reconhecível: bloqueia por segurança
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost", "metadata.google.internal", "metadata.goog",
]);

export function validateMonitorUrl(
  raw: string,
): { ok: true; url: URL } | { ok: false; error: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, error: "URL inválida." };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "Só são aceitas URLs http ou https." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "URL com usuário/senha não é aceita no monitoramento." };
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return { ok: false, error: "URL sem endereço." };
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost")
    || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, error: "Endereço interno/local não pode ser monitorado." };
  }
  const bareHost = host.replace(/^\[|\]$/g, "");
  if (parseIpv4(bareHost) || bareHost.includes(":")) {
    if (isPrivateIp(bareHost)) {
      return { ok: false, error: "IP privado/local não pode ser monitorado." };
    }
  }
  return { ok: true, url };
}

/* ------------------------------------------- marketing / conhecimento (puros) */

/** Slug de artigo a partir do título (sem acento, minúsculo, hífens). */
export function slugify(title: string): string {
  const slug = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 80).replace(/-+$/g, "");
  return slug || "artigo";
}

/**
 * Métricas manuais de campanha: uma por linha, formato chave=valor.
 * Valor numérico vira número; o resto fica texto. Linha sem "=" é erro
 * explícito — métrica manual nunca é inventada nem interpretada solta.
 */
export function parseManualMetrics(
  text: string,
): { ok: true; metrics: Record<string, string | number> }
  | { ok: false; error: string } {
  const metrics: Record<string, string | number> = {};
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) {
      return { ok: false, error: `Linha de métrica sem "=": "${line}". Use chave=valor.` };
    }
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!key || !value) {
      return { ok: false, error: `Métrica incompleta: "${line}". Use chave=valor.` };
    }
    const numeric = Number(value.replace(/\./g, "").replace(",", "."));
    metrics[key] = /^-?[\d.,]+$/.test(value) && Number.isFinite(numeric)
      ? numeric : value;
  }
  return { ok: true, metrics };
}

export function manualMetricsToText(
  metrics: Record<string, unknown> | null | undefined,
): string {
  if (!metrics) return "";
  return Object.entries(metrics)
    .map(([key, value]) => `${key}=${String(value)}`).join("\n");
}
