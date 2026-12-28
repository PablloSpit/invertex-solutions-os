// Varredura simples de segredos para CI e uso local.
// Não substitui ferramentas dedicadas; bloqueia padrões óbvios em repo público.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const skipDirs = new Set(["node_modules", ".next", ".git", "out", "coverage"]);
// google-services.json/xml: identificador público do app Android (vai
// dentro do APK); a credencial privada do Firebase nunca entra no repo.
const publicClientFiles = new Set([
  "android/google-services.json",
  "android/res/values/google-services.xml",
]);
const patterns = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, "chave secreta do Supabase"],
  [/service_role["'\s:=]+eyJ[A-Za-z0-9_-]{20,}/i, "service_role JWT"],
  [/eyJ[A-Za-z0-9_-]{30,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, "JWT embutido"],
  [/-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, "chave privada"],
  [/ghp_[A-Za-z0-9]{30,}/, "token GitHub"],
  [/github_pat_[A-Za-z0-9_]{30,}/, "token GitHub"],
  [/AIza[0-9A-Za-z_-]{30,}/, "chave Google"],
  [/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/, "link de planilha Google"],
];
let failures = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skipDirs.has(name)) continue;
    const path = join(dir, name);
    let st; try { st = statSync(path); } catch { continue; }
    if (st.isDirectory()) walk(path);
    else if (!publicClientFiles.has(relative(root, path)) && st.size < 2_000_000 && /\.(ts|tsx|js|mjs|json|md|sql|yml|yaml|toml|txt|example|css|html)$/.test(name)) {
      const text = readFileSync(path, "utf8");
      for (const [re, label] of patterns) {
        if (re.test(text)) {
          console.error(`SEGREDO SUSPEITO (${label}): ${relative(root, path)}`);
          failures++;
        }
      }
    }
  }
}
walk(root);
if (failures) { console.error(`check-secrets: ${failures} ocorrência(s).`); process.exit(1); }
console.log("check-secrets: nenhum padrão de segredo encontrado.");
