#!/usr/bin/env node
/**
 * Backup manual do banco (decisão 26/12/2026: sem plano pago agora).
 * Uso no computador de um sócio, com pg_dump instalado:
 *   DATABASE_URL='postgresql://...' node scripts/backup-manual.mjs <pasta-privada>
 * A URL/senha nunca é impressa nem gravada. Gera dump datado +
 * manifesto com tamanho e SHA-256, e mantém as 4 últimas exportações
 * na pasta (apaga só dumps antigos deste padrão, nada mais).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, readFileSync, readdirSync, statSync,
  unlinkSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const url = process.env.DATABASE_URL?.trim();
if (!dir || !url) {
  console.error("Uso: DATABASE_URL='postgresql://...' node scripts/backup-manual.mjs <pasta-privada>");
  process.exit(1);
}
mkdirSync(dir, { recursive: true, mode: 0o700 });
const stamp = new Date().toLocaleDateString("sv-SE", {
  timeZone: "America/Sao_Paulo",
});
const file = join(dir, `invertex-backup-${stamp}.dump`);
execFileSync("pg_dump", [url, "--no-owner", "--no-privileges", "-Fc", "-f", file],
  { stdio: ["ignore", "ignore", "inherit"] });
const bytes = readFileSync(file);
if (!bytes.length) { console.error("Dump vazio: backup NÃO vale."); process.exit(1); }
const sha256 = createHash("sha256").update(bytes).digest("hex");
writeFileSync(join(dir, `invertex-backup-${stamp}.json`), JSON.stringify({
  data: stamp, arquivo: `invertex-backup-${stamp}.dump`,
  bytes: bytes.length, sha256,
  lembrete: "Buckets de arquivos e VAULT_ENCRYPTION_KEY ficam fora do dump: guardar separados.",
}, null, 2) + "\n", { mode: 0o600 });
const dumps = readdirSync(dir)
  .filter((n) => /^invertex-backup-\d{4}-\d{2}-\d{2}\.dump$/.test(n))
  .sort();
for (const old of dumps.slice(0, Math.max(0, dumps.length - 4))) {
  unlinkSync(join(dir, old));
  const manifest = join(dir, old.replace(/\.dump$/, ".json"));
  if (existsSync(manifest)) unlinkSync(manifest);
}
console.log(`Backup pronto: ${file} (${statSync(file).size} bytes, sha256 ${sha256.slice(0, 12)}…).`);
console.log("Guarde fora do GitHub e teste a restauração em projeto separado antes de precisar.");
