import { gunzipSync, gzipSync } from "node:zlib";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  applyFindings, BACKUP_MAX_AGE_HOURS, backupIssue, backupsToDelete, emptyHealth,
  errorArea, lastGoodBackup, type BackupData, type BackupRun, type Finding,
  type HealthDoc, type Incident,
} from "@/lib/domain/health";
import { loadHub } from "@/lib/server/aiHub";
import { deskKey } from "@/lib/server/director";
import { appBaseUrl, decryptBytes, encryptBytes, vaultConfigured } from "@/lib/server/products";
import { notifyAdminMasters } from "@/lib/server/pushNotifications";
import { changeSecureDoc, loadSecureDoc } from "@/lib/server/secureDoc";
import type { WorkDesk } from "@/lib/domain/director";

const KEY = "system_health";
const BUCKET = "system-backups";
const PAGE = 1000;

export const loadHealth = async (db: SupabaseClient): Promise<HealthDoc> =>
  (await loadSecureDoc<HealthDoc>(db, KEY)).value ?? emptyHealth();
const changeHealth = <R>(db: SupabaseClient, change: (doc: HealthDoc) => R) =>
  changeSecureDoc<HealthDoc, R>(db, KEY, emptyHealth(), null, change);

/** Aviso único por ocorrência; o agrupamento já aconteceu antes. */
async function alertPartners(incidents: Incident[]) {
  for (const incident of incidents) {
    await notifyAdminMasters({
      type: "tarefa", title: incident.title, body: incident.detail,
      url: incident.href, tag: `saude:${incident.key}`,
    }, `saude:${incident.key}:${incident.since}`);
  }
}

/* ---------------------------------------------------------------- cópia */
interface TableInfo { name: string; key: string[] }

/** Lista real das tabelas do banco, com a chave de cada uma. */
async function listTables(): Promise<TableInfo[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  const response = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(15_000), cache: "no-store",
  });
  if (!response.ok) throw new Error("O banco não informou o que copiar.");
  const spec = await response.json() as {
    paths?: Record<string, { post?: unknown }>;
    definitions?: Record<string, { properties?: Record<string, { description?: string }> }>;
  };
  return Object.entries(spec.definitions ?? {})
    .filter(([name]) => spec.paths?.[`/${name}`]?.post)
    .map(([name, definition]) => ({ name,
      key: Object.entries(definition.properties ?? {})
        .filter(([, property]) => property.description?.includes("<pk/>"))
        .map(([column]) => column) }));
}

async function readTable(db: SupabaseClient, table: TableInfo): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = db.from(table.name).select("*");
    for (const column of table.key) query = query.order(column);
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) throw new Error("Uma parte do banco não pôde ser lida.");
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Relação dos arquivos guardados fora do banco: nome, tamanho e data. */
async function listFiles(db: SupabaseClient): Promise<unknown[]> {
  const files: unknown[] = [];
  const { data: buckets, error } = await db.storage.listBuckets();
  if (error) throw new Error("A relação de arquivos não pôde ser lida.");
  for (const bucket of buckets.filter((entry) => entry.name !== BUCKET)) {
    const folders = [""];
    for (let index = 0; index < folders.length && folders.length < 500; index += 1) {
      const folder = folders[index];
      for (let offset = 0; ; offset += PAGE) {
        const { data, error: listError } = await db.storage.from(bucket.name)
          .list(folder, { limit: PAGE, offset });
        if (listError) throw new Error("A relação de arquivos não pôde ser lida.");
        for (const item of data ?? []) {
          const path = folder ? `${folder}/${item.name}` : item.name;
          if (!item.id) folders.push(path);
          else files.push({ bucket: bucket.name, path, size: item.metadata?.size ?? null,
            updated_at: item.updated_at });
        }
        if (!data || data.length < PAGE) break;
      }
    }
  }
  return files;
}

export async function openBackup(db: SupabaseClient, file: string): Promise<Buffer> {
  const { data, error } = await db.storage.from(BUCKET).download(file);
  if (error || !data) throw new Error("A cópia não foi encontrada.");
  return gunzipSync(decryptBytes(Buffer.from(await data.arrayBuffer())));
}

/**
 * Copia o banco, cifra, guarda em pasta privada e relê a cópia inteira
 * antes de dar como boa. Só depois disso as antigas saem.
 */
export async function runBackup(db: SupabaseClient): Promise<BackupRun> {
  const at = new Date().toISOString();
  const run: BackupRun = { at, ok: false, file: "", bytes: 0, tables: 0, rows: 0, note: "" };
  try {
    if (!vaultConfigured()) throw new Error("Falta uma configuração do servidor para guardar a cópia.");
    const tables = await listTables();
    const copy: BackupData = { version: 1, at, tables: {} };
    for (let index = 0; index < tables.length; index += 6) {
      await Promise.all(tables.slice(index, index + 6).map(async (table) => {
        copy.tables[table.name] = await readTable(db, table);
      }));
    }
    const { data: users, error: usersError } = await db.auth.admin.listUsers({ perPage: 1000 });
    if (usersError) throw new Error("Os acessos não puderam ser copiados.");
    copy.tables.auth_users = users.users.map(({ id, email, phone, created_at }) =>
      ({ id, email, phone, created_at }));

    copy.tables.storage_files = await listFiles(db);

    const sealed = encryptBytes(gzipSync(Buffer.from(JSON.stringify(copy))));
    const file = `banco/${at.slice(0, 19).replace(/[:T]/g, "-")}.copia`;
    const { error: bucketError } = await db.storage.createBucket(BUCKET, { public: false });
    if (bucketError && !/exist/i.test(bucketError.message)) {
      throw new Error("O lugar da cópia não pôde ser preparado.");
    }
    const { error: uploadError } = await db.storage.from(BUCKET)
      .upload(file, sealed, { contentType: "application/octet-stream" });
    if (uploadError) throw new Error("A cópia não pôde ser guardada.");

    const expected = Object.fromEntries(Object.entries(copy.tables)
      .map(([name, rows]) => [name, rows.length]));
    const reread = JSON.parse((await openBackup(db, file)).toString("utf8")) as unknown;
    const issue = backupIssue(reread, expected);
    if (issue) {
      await db.storage.from(BUCKET).remove([file]);
      throw new Error(issue);
    }
    Object.assign(run, { ok: true, file, bytes: sealed.length,
      tables: Object.keys(expected).length,
      rows: Object.values(expected).reduce((sum, rows) => sum + rows, 0) });
  } catch (error) {
    run.note = error instanceof Error && /[áàâãéêíóôõúç]|cópia|banco/i.test(error.message)
      ? error.message : "A cópia não terminou.";
  }
  const { result: old } = await changeHealth(db, (doc) => {
    doc.backups = [run, ...doc.backups].slice(0, 60);
    return backupsToDelete(doc.backups);
  });
  if (old.length) {
    const { error } = await db.storage.from(BUCKET).remove(old);
    if (!error) {
      await changeHealth(db, (doc) => {
        for (const entry of doc.backups) if (old.includes(entry.file)) entry.file = "";
      });
    }
  }
  return run;
}

/* ---------------------------------------------------------------- vigia */
async function responds(path: string): Promise<boolean> {
  try {
    const response = await fetch(`${appBaseUrl()}${path}`,
      { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    return response.ok;
  } catch { return false; }
}

export interface Connection { name: string; ready: boolean; href: string }

export async function connections(db: SupabaseClient): Promise<Connection[]> {
  const [hub, sessions] = await Promise.all([
    loadHub(db), db.from("whatsapp_sessions").select("status"),
  ]);
  const has = (...names: string[]) => names.every((name) => Boolean(process.env[name]?.trim()));
  return [
    { name: "IA grátis", href: "/invertex-ai-hub",
      ready: hub.providers.some((provider) => provider.enabled && provider.hasKey) },
    { name: "WhatsApp", href: "/whatsapp-auto",
      ready: (sessions.data ?? []).some((session) => session.status === "conectado") },
    { name: "Meta (Instagram e Facebook)", href: "/social-media-hub",
      ready: has("META_APP_ID", "META_APP_SECRET") },
    { name: "Google Connect", href: "/google-connect",
      ready: has("GOOGLE_CONNECT_CLIENT_ID", "GOOGLE_CONNECT_CLIENT_SECRET") },
  ];
}

/** Erros de tela entram por outro caminho e não se resolvem aqui. */
const isCheck = (key: string) => !key.startsWith("erro:");

export async function checkHealth(db: SupabaseClient): Promise<HealthDoc> {
  const [login, version, health, hub, owners] = await Promise.all([
    responds("/login"), responds("/api/app-version"), loadHealth(db), loadHub(db),
    db.from("profiles").select("id").eq("role", "admin_master").eq("status", "active"),
  ]);
  const findings: Finding[] = [];
  const add = (key: string, title: string, detail: string, href = "/monitor") =>
    findings.push({ key, title, detail, href });
  if (!login || !version) add("no-ar", "O sistema não respondeu", "A abertura falhou na última verificação.");
  const good = lastGoodBackup(health);
  const last = health.backups[0];
  if (last && !last.ok) add("copia", "A cópia de segurança falhou", `${last.note} A última cópia boa foi mantida.`);
  else if (good && Date.now() - Date.parse(good.at) > BACKUP_MAX_AGE_HOURS * 3_600_000) {
    add("copia", "Cópia de segurança atrasada", "Abra o Monitor e faça uma cópia agora.");
  }
  const recent = hub.usage.slice(0, 5);
  if (recent.length === 5 && recent.every((usage) => !usage.ok)) {
    add("ia", "As IAs grátis não estão respondendo", "Confira cota e chave no InVertex AI Hub.", "/invertex-ai-hub");
  }
  for (const owner of owners.data ?? []) {
    const desk = (await loadSecureDoc<WorkDesk>(db, deskKey(owner.id))).value;
    if (desk?.routines.some((routine) => routine.pausedReason)) {
      add(`rotina:${owner.id}`, "Uma rotina parou", "Veja o motivo em Rotinas.", "/tarefas?aba=rotinas");
    }
  }
  const { value, result: alerts } = await changeHealth(db, (doc) => {
    doc.checkedAt = new Date().toISOString();
    return applyFindings(doc, findings, doc.checkedAt, isCheck);
  });
  await alertPartners(alerts);
  return value;
}

/** Erro de tela ou servidor: guarda só a área, e agrupa por dia. */
const seen = new Map<string, number>();
export async function recordError(db: SupabaseClient, path: string) {
  const area = errorArea(path);
  const now = Date.now();
  if (now - (seen.get(area) ?? 0) < 60_000) return;
  seen.set(area, now);
  const at = new Date(now).toISOString();
  const { result: alerts } = await changeHealth(db, (doc) => {
    for (const incident of doc.incidents) {
      if (incident.key.startsWith("erro:") && !incident.resolvedAt
        && now - Date.parse(incident.lastAt) > 86_400_000) incident.resolvedAt = at;
    }
    return applyFindings(doc, [{ key: `erro:${area}`, title: "Uma tela teve erro",
      detail: `Aconteceu em ${area.replace(/-/g, " ")}.`, href: "/monitor" }], at, () => false);
  });
  await alertPartners(alerts);
}
