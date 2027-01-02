/** Saúde do sistema: cópia de segurança, retenção e avisos agrupados. */
export interface BackupRun {
  at: string; ok: boolean; file: string; bytes: number;
  tables: number; rows: number; note: string;
}
export interface Incident {
  key: string; title: string; detail: string; href: string;
  since: string; lastAt: string; count: number; resolvedAt: string;
}
export interface HealthDoc { backups: BackupRun[]; incidents: Incident[]; checkedAt: string }
export const emptyHealth = (): HealthDoc => ({ backups: [], incidents: [], checkedAt: "" });

export const BACKUP_MAX_AGE_HOURS = 36;
const DAILY_KEEP = 7;
const WEEKLY_KEEP = 4;

/** Tabelas sem as quais a cópia não serve para reerguer o sistema. */
export const ESSENTIAL_TABLES =
  ["profiles", "people", "clients", "leads", "contracts", "payments", "projects", "tasks", "settings"];

export type BackupData = {
  version: 1; at: string; tables: Record<string, unknown[]>;
};

/**
 * Cópia que vai para o aparelho do sócio: chaves e acessos saem vazios.
 * A cópia guardada no servidor continua inteira e cifrada.
 */
const PRIVATE_COLUMN =
  /(token|secret|password|senha|ciphertext|auth_tag|^iv$|key_hash|pin_hash|p256dh|^auth$|encrypted)/i;
export function withoutSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSecrets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) =>
    [key, PRIVATE_COLUMN.test(key) && entry ? "[protegido]" : withoutSecrets(entry)]));
}

/** Confere a cópia relida do armazenamento contra o que foi copiado. */
export function backupIssue(data: unknown, expected: Record<string, number>): string | null {
  const copy = data as BackupData | null;
  if (!copy || copy.version !== 1 || !copy.tables) return "A cópia não abriu.";
  const missing = ESSENTIAL_TABLES.filter((table) => !Array.isArray(copy.tables[table]));
  if (missing.length) return "Faltam partes essenciais na cópia.";
  const wrong = Object.entries(expected)
    .some(([table, rows]) => copy.tables[table]?.length !== rows);
  return wrong ? "A cópia ficou incompleta." : null;
}

/**
 * O que pode sair: fica 1 por dia nos últimos 7 e 1 por semana nas
 * últimas 4. Sem cópia nova boa, nada é apagado.
 */
export function backupsToDelete(runs: BackupRun[]): string[] {
  const good = runs.filter((run) => run.ok && run.file)
    .sort((a, b) => b.at.localeCompare(a.at));
  if (!runs[0]?.ok || good.length <= 1) return [];
  const keep = new Set(good.slice(0, DAILY_KEEP).map((run) => run.file));
  const weeks = new Set<number>();
  for (const run of good) {
    const week = Math.floor(Date.parse(run.at) / (7 * 86_400_000));
    if (weeks.size < WEEKLY_KEEP && !weeks.has(week)) keep.add(run.file);
    weeks.add(week);
  }
  return [...new Set(good.map((run) => run.file))].filter((file) => !keep.has(file));
}

export const lastGoodBackup = (doc: HealthDoc): BackupRun | undefined =>
  doc.backups.find((run) => run.ok);

export interface Finding { key: string; title: string; detail: string; href: string }

/**
 * Junta o que foi achado com o que já era conhecido. Repetido só conta;
 * o que sumiu fica resolvido. Devolve apenas o que merece aviso: novo
 * ou de volta depois de resolvido.
 */
export function applyFindings(
  doc: HealthDoc, findings: Finding[], now = new Date().toISOString(),
  scope: (key: string) => boolean = () => true,
): Incident[] {
  const alerts: Incident[] = [];
  for (const finding of findings) {
    const known = doc.incidents.find((incident) => incident.key === finding.key);
    if (known && !known.resolvedAt) {
      Object.assign(known, finding, { lastAt: now, count: known.count + 1 });
      continue;
    }
    const incident: Incident = { ...finding, since: now, lastAt: now, count: 1, resolvedAt: "" };
    doc.incidents = [incident, ...doc.incidents.filter((entry) => entry !== known)];
    alerts.push(incident);
  }
  const active = new Set(findings.map((finding) => finding.key));
  for (const incident of doc.incidents) {
    if (!incident.resolvedAt && scope(incident.key) && !active.has(incident.key)) {
      incident.resolvedAt = now;
    }
  }
  doc.incidents = doc.incidents.slice(0, 60);
  return alerts;
}

/** Nome curto e seguro da tela com erro, sem endereço completo nem id. */
export function errorArea(path: string): string {
  const part = path.split("?")[0].split("/").filter(Boolean)
    .filter((entry) => entry !== "api")[0] ?? "inicio";
  return /^[a-z][a-z0-9-]{1,40}$/.test(part) ? part : "sistema";
}
