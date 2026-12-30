import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  AI_HUB_AGENTS,
  applyRecommendations,
  bestFreeModels,
  parseAiHub,
  recommendedPurposeModels,
} from "../src/lib/domain/aiHub.ts";

const free = (provider, id, name = id) => ({
  id,
  provider,
  name,
  free: true,
  promptPrice: 0,
  completionPrice: 0,
  enabled: true,
  purpose: "",
});

test("AI Hub sem OpenCode, provedores e fallback", () => {
  const d = fs.readFileSync("src/lib/domain/aiHub.ts", "utf8");
  for (const id of ["openrouter", "requesty", "groq", "gemini", "cloudflare", "vercel"]) {
    assert.ok(d.includes(id));
  }
  assert.ok(!d.toLowerCase().includes("opencode"));
  const s = fs.readFileSync("src/lib/server/aiHub.ts", "utf8");
  assert.match(s, /chatWithFallback/);
  assert.match(s, /encryptSecret/);
  assert.match(s, /applyRecommendations\(parseAiHub/);
  const n = fs.readFileSync("src/lib/navigation.ts", "utf8");
  assert.match(n, /InVertex AI Hub/);
});

test("só modelos grátis sobrevivem à leitura da config", () => {
  const cfg = parseAiHub({
    models: [
      free("openrouter", "z-ai/glm-5.3:free"),
      { ...free("openrouter", "anthropic/claude-opus-5.6"), free: false, promptPrice: 0.000004 },
      { ...free("openrouter", "sem/preco"), free: null, promptPrice: null, completionPrice: null },
      // Cota gratuita conhecida entra mesmo sem preço zero na API.
      { ...free("groq", "openai/gpt-oss-120b"), free: null, promptPrice: null, completionPrice: null },
      { ...free("gemini", "models/gemini-3.5-flash-lite"), free: null, promptPrice: null, completionPrice: null },
      { ...free("gemini", "gemini-4-neon"), free: null, promptPrice: null, completionPrice: null },
    ],
    defaultModel: "openrouter:anthropic/claude-opus-5.6",
    purposeModels: {
      whatsapp: "openrouter:z-ai/glm-5.3:free",
      codigo: ["agent:claude_code", "openrouter:anthropic/claude-opus-5.6", "agent:codex"],
    },
  });
  assert.deepEqual(
    cfg.models.map((m) => `${m.provider}:${m.id}`),
    [
      "openrouter:z-ai/glm-5.3:free",
      "groq:openai/gpt-oss-120b",
      "gemini:gemini-3.5-flash-lite",
    ],
  );
  assert.deepEqual(cfg.defaultModels, []);
  assert.deepEqual(cfg.purposeModels.whatsapp, ["openrouter:z-ai/glm-5.3:free"]);
  assert.deepEqual(cfg.purposeModels.codigo, ["agent:claude_code", "agent:codex"]);
});

test("vários por finalidade, melhores grátis e agentes nas opções", () => {
  const models = [
    free("openrouter", "nvidia/nemotron-3-ultra-550b-a55b:free", "Nemotron 3 Ultra"),
    free("openrouter", "z-ai/glm-5.3:free", "GLM 5.3"),
    { ...free("groq", "openai/gpt-oss-20b"), free: null, freeTier: true },
    { ...free("gemini", "gemini-3.5-flash-lite"), free: null, freeTier: true },
    { ...free("cloudflare", "@cf/qwen/qwen2.5-coder-32b-instruct"), free: null, freeTier: true },
  ];
  assert.deepEqual(
    AI_HUB_AGENTS.map((a) => a.name),
    ["Muse", "Claude Code", "Codex"],
  );
  const rec = recommendedPurposeModels(models);
  assert.ok(rec.whatsapp.length > 1);
  assert.ok(!rec.whatsapp.includes("agent:codex"));
  assert.equal(rec.conteudo[0], "agent:claude_code");
  assert.deepEqual(rec.codigo.slice(0, 3), ["agent:claude_code", "agent:codex", "agent:muse"]);
  assert.ok(rec.codigo.includes("cloudflare:@cf/qwen/qwen2.5-coder-32b-instruct"));
  assert.ok(bestFreeModels(models, "whatsapp", 2).includes("groq:openai/gpt-oss-20b"));

  const cfg = applyRecommendations(parseAiHub({ models, purposeModels: { whatsapp: ["agent:muse"] } }));
  assert.deepEqual(cfg.purposeModels.whatsapp, ["agent:muse"]); // manual preservado
  assert.ok(cfg.purposeModels.atendimento.length > 1);
  assert.ok(cfg.defaultModels.length > 1);
});

test("importação descarta pago e modelo que não é texto", () => {
  const s = fs.readFileSync("src/lib/server/aiHub.ts", "utf8");
  assert.match(s, /zeroPrice && !freeTier/);
  assert.match(s, /input_price/);
  assert.match(s, /output_modalities/);
  const ui = fs.readFileSync("src/components/modules/AiHubModule.tsx", "utf8");
  assert.match(ui, /Modelos grátis/);
  assert.match(ui, /Selecionar melhores grátis/);
  assert.doesNotMatch(ui, /Adicionar modelo manual/);
  assert.doesNotMatch(ui, /\(pago\)|preço não informado/);
});
