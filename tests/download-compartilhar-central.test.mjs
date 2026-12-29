import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Central mostra nome ou e-mail, nunca Usuário igual para todos", () => {
  const api = read("src/app/api/notifications/fcm/route.ts");
  assert.match(api, /select\("id,full_name,email,role"\)/);
  assert.match(api, /\(u\.full_name \?\? ""\)\.trim\(\) \|\| u\.email/);
  const card = read("src/components/FirebaseCard.tsx");
  assert.match(card, /user\.email/);
});

test("todo download/compartilhar passa pela ponte nativa no APK", () => {
  const helper = read("src/lib/client/fileDownload.ts");
  assert.match(helper, /saveFileBase64/);
  assert.match(helper, /shareFileBase64/);
  for (const file of [
    "src/components/modules/shared.tsx",
    "src/lib/client/downloadCsv.ts",
    "src/components/modules/ContractView.tsx",
  ]) {
    assert.match(read(file), /fileDownload/, file);
  }
  // Nenhum modulo baixa blob por conta propria fora do helper.
  const modules = readdirSync(new URL("../src/components/modules", import.meta.url));
  for (const name of modules.filter((n) => n.endsWith(".tsx"))) {
    const source = read(`src/components/modules/${name}`);
    assert.doesNotMatch(source, /\.download\s*=/, name);
  }
  assert.doesNotMatch(read("src/components/modules/CheckupModule.tsx"),
    /<a\s[^>]*href=\{`\/api\/checkup\/export/);
});

test("APK salva em Downloads e compartilha com anexo", () => {
  const panel = read("android/src/br/com/invertex/whatsapp/PanelActivity.java");
  assert.match(panel, /saveFileBase64/);
  assert.match(panel, /shareFileBase64/);
  assert.match(panel, /MediaStore\.Downloads/);
  assert.match(panel, /Intent\.ACTION_SEND/);
  assert.match(panel, /setDownloadListener/);
});
