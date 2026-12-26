#!/usr/bin/env node
/**
 * Gera a VAULT_ENCRYPTION_KEY (32 bytes em base64) SEM imprimir o valor.
 * Uso: node scripts/generate-vault-key.mjs /caminho/privado/vault-key.txt
 * O arquivo nasce com permissão 600. Quem cadastra na Vercel lê o
 * arquivo direto (pipe/clipboard), nunca cola o valor em chat/repo.
 * Guardar cópia fora do sistema: perder a chave torna o cofre ilegível.
 */
import { randomBytes, createHash } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";

const target = process.argv[2];
if (!target) {
  console.error("Uso: node scripts/generate-vault-key.mjs <arquivo-privado>");
  process.exit(1);
}
if (existsSync(target)) {
  console.error("Arquivo já existe: não sobrescrevo chave do cofre.");
  process.exit(1);
}
const key = randomBytes(32).toString("base64");
writeFileSync(target, key + "\n", { mode: 0o600, flag: "wx" });
const fingerprint = createHash("sha256").update(key).digest("hex").slice(0, 12);
console.log(`Chave do cofre gerada em arquivo privado (600). Impressão digital: ${fingerprint}`);
console.log("Cadastre o conteúdo como VAULT_ENCRYPTION_KEY na Vercel (Production e Preview) e guarde cópia segura fora do sistema.");
