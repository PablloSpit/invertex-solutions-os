import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { partnerFromAccount, personDisplayName } from "../src/lib/domain/partner.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Sócio aparece como Pablo ou Matheus pela conta logada", () => {
  assert.equal(partnerFromAccount("Pablo Victor"), "Pablo");
  assert.equal(partnerFromAccount("", "pabllo@exemplo.com"), "Pablo");
  assert.equal(partnerFromAccount("Matheus Silva"), "Matheus");
  assert.equal(partnerFromAccount("Ana", null), null);
});

test("Nome genérico some quando a conta tem nome", () => {
  assert.equal(personDisplayName("Equipe", "Pablo Victor"), "Pablo");
  assert.equal(personDisplayName("Ana Lima", "ana@exemplo.com"), "Ana Lima");
  assert.equal(personDisplayName("Equipe", "", "ana@exemplo.com"), "ana");
  assert.equal(personDisplayName("Equipe"), "Equipe");
});

test("Nenhuma tela usa a confirmação do navegador", () => {
  const dir = new URL("../src/components/modules/", import.meta.url);
  for (const name of readdirSync(dir)) {
    const code = readFileSync(new URL(name, dir), "utf8");
    assert.doesNotMatch(code, /window\.confirm\(/, name);
  }
  assert.match(read("src/components/AppShell.tsx"), /<ConfirmHost \/>/);
});

test("Excluir produto arquiva e não apaga histórico", () => {
  const code = read("src/components/modules/InventoryModule.tsx");
  assert.match(code, /updateProduct\(target\.id, \{ status: "archived" \}\)/);
  assert.match(code, /p\.status !== "archived"/);
  assert.doesNotMatch(read("src/lib/data/modules.ts"), /from\("inventory_products"\)\s*\.delete\(/);
});

test("Rota descartada sai da lista do Próximo Lead", () => {
  const code = read("src/components/modules/ProximoLeadModule.tsx");
  assert.match(code, /\["em_execucao", "aguardando_aprovacao"\]\.includes\(b\.status\)/);
  assert.match(code, /setRouteNotice\(\{ ok: false/);
});
