import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fichaSlug, saleFichas } from "../src/lib/domain/sale-fichas.ts";
import {
  mediaUploadIssue, mediaUploadPath, parseUploadRequest, uploadErrorMessage,
} from "../src/lib/domain/upload-direct.ts";
import { caktoEventResumable, postgrestQuoted } from "../src/lib/domain/expansion.ts";
import { skipsWholeProvider } from "../src/lib/domain/aiHub.ts";
import { elapsedLabel } from "../src/lib/domain/whatsapp-hub.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("abertura: nenhuma barra invertida se perde no script da página", () => {
  const source = read("src/components/AppOpening.tsx");
  // No texto entre crases, \/ e \d simples perdem a barra e o script quebra.
  assert.ok(source.includes(String.raw`/InVertexApp\\/(\\d+)\\.(\\d+)/`));
  assert.match("InVertexApp/2.22", /InVertexApp\/(\d+)\.(\d+)/);
});

test("prévia do site roda isolada, sem acesso à sessão do sistema", () => {
  const route = read("src/app/preview/[slug]/route.ts");
  assert.match(route, /"content-security-policy": PREVIEW_SANDBOX/);
  const policy = route.match(/const PREVIEW_SANDBOX = ([\s\S]*?);/)[1];
  assert.match(policy, /sandbox allow-scripts/);
  assert.doesNotMatch(policy, /allow-same-origin/);
  assert.match(read("src/components/modules/StudioGeneration.tsx"),
    /event\.origin !== "null"/);
});

test("venda abre ficha só nas áreas do serviço contratado", () => {
  assert.deepEqual(saleFichas(["Site premium", "Otimização Google"]),
    { fideliza: false, miniApp: false, smartLink: false, makers: null });
  assert.deepEqual(saleFichas(["Fideliza", "Mini app", "Link inteligente"]),
    { fideliza: true, miniApp: true, smartLink: true, makers: null });
  assert.equal(saleFichas(["InVertex Makers Completo"]).makers, "makers-completo");
});

test("ficha: endereço aceito pelo cadastro do comércio", () => {
  for (const name of ["Padaria São José & Filhos", "  ", "a".repeat(90), "-Ação-"]) {
    const slug = fichaSlug(name, "1a2b3c4d");
    assert.match(slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(slug.length <= 60);
  }
});

test("contrato e orçamento ligam o comércio ao cliente", () => {
  assert.match(read("src/lib/server/contractFichas.ts"), /client_id: clientId,/);
  assert.match(read("src/lib/server/quoteflow.ts"), /client_id: input\.clientId,/);
  assert.match(read("src/lib/data/modules.ts"), /\/api\/contracts\/\$\{contract\.id\}\/fichas/);
});

test("arquivo grande vai direto ao armazenamento, com recusa em português", () => {
  const video = parseUploadRequest({ name: "vídeo.mp4", mime: "video/mp4", size: 20e6 });
  const accepted = /^(image\/|video\/)/;
  assert.equal(mediaUploadIssue(video, accepted, "imagem ou vídeo"), null);
  assert.match(mediaUploadIssue({ ...video, mime: "text/html" }, accepted, "imagem ou vídeo"), /Formato/);
  assert.match(mediaUploadIssue({ ...video, size: 300e6 }, accepted, "imagem ou vídeo"), /200 MB/);
  assert.match(mediaUploadIssue({ ...video, size: 0 }, accepted, "imagem ou vídeo"), /Escolha/);
  const path = mediaUploadPath("social-makers", "dono", "../../a b.mp4", 1);
  assert.match(path, /^social-makers\/dono\/1-[a-zA-Z0-9._-]+$/);
  assert.doesNotMatch(path, /\.\./);
  assert.match(uploadErrorMessage("The object exceeded the maximum allowed size", "a.mp4"), /grande demais/);
  for (const route of ["referencias-cliente", "social-media-hub", "diagnosticos/[id]/anexos"]) {
    const source = read(`src/app/api/${route}/route.ts`);
    assert.match(source, /createSignedUploadUrl/);
    assert.doesNotMatch(source, /\.formData\(\)/);
  }
});

test("Cakto: evento que parou no meio é retomado; processado é duplicado", () => {
  for (const state of ["recebido", "processando", "falhou"]) assert.ok(caktoEventResumable(state));
  for (const state of ["processado", "rejeitado", "ignorado_duplicado"]) assert.ok(!caktoEventResumable(state));
  const route = read("src/app/api/webhooks/cakto/route.ts");
  assert.ok(route.indexOf('state: "processado", processed_at')
    > route.indexOf("provisionPortalAccess(supabase"));
});

test("Cakto: nome com vírgula, aspas ou parêntese não muda a consulta", () => {
  assert.equal(postgrestQuoted("Silva, Ana (loja)"), '"Silva, Ana (loja)"');
  assert.equal(postgrestQuoted('A "B" \\'), '"A \\"B\\" \\\\"');
});

test("AI Hub: chave recusada pula o provedor, não a reserva inteira", () => {
  for (const status of [401, 402, 403]) assert.ok(skipsWholeProvider(status));
  for (const status of [400, 404, 422, 429, 500]) assert.ok(!skipsWholeProvider(status));
});

test("erro técnico não chega cru à tela pelas rotas do sistema", () => {
  const base = new URL("../src/app/api/", import.meta.url);
  const raw = readdirSync(base, { recursive: true })
    .map((file) => String(file).replaceAll("\\", "/"))
    .filter((file) => file.endsWith("route.ts")
      && !/^(agent|cron)\//.test(file) && file !== "sync/process/route.ts")
    .filter((file) => /\berror: (\w+\.)?(error|err)\.message/
      .test(readFileSync(new URL(file, base), "utf8")));
  assert.deepEqual(raw, []);
});

test("tempo sem sinal em leitura humana", () => {
  assert.equal(elapsedLabel(45), "45 min");
  assert.equal(elapsedLabel(180), "3 h");
  assert.equal(elapsedLabel(8014), "5 dias");
});
