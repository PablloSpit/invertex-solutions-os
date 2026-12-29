import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("erro de versão antiga: tela pt-BR com recuperação automática", () => {
  const errorPage = read("src/app/error.tsx");
  assert.match(errorPage, /A página não carregou/);
  assert.match(errorPage, /recoverOnce/);
  assert.match(read("src/app/global-error.tsx"), /Recarregar/);
  const recover = read("src/components/RecoverFromStaleVersion.tsx");
  assert.match(recover, /isStaleVersionError/);
  assert.match(recover, /caches\.delete/);
  assert.match(recover, /GUARD_MS/); // trava anti-loop
  assert.match(read("src/app/layout.tsx"), /RecoverFromStaleVersion/);
});

test("service worker novo limpa cache da versão anterior", () => {
  const sw = read("public/sw.js");
  assert.match(sw, /invertex-shell-v11/);
  assert.match(sw, /status: 504/);
});
