import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read=(p)=>readFileSync(new URL(p,import.meta.url),"utf8");
const nav=read("../src/lib/navigation.ts"), shell=read("../src/components/AppShell.tsx");
const users=read("../src/components/modules/UsersModule.tsx"), wa=read("../src/components/modules/WhatsappAutoModule.tsx");
const integrations=read("../src/lib/domain/integrations.ts"), video=read("../src/lib/domain/videoIntegrations.ts");
test("sem aba Integrações IA; AI City visível, Visão geral aberta",()=>{
  assert.match(nav,/href: "\/ai-city"[^}]*group: "Visão geral"[^}]*badge: "Novo"/);
  assert.doesNotMatch(nav,/integracoes-ia/);
  assert.match(shell,/label !== "Visão geral"/);
});
test("cada integração no seu lugar, referências fora da tela",()=>{
  assert.match(users,/OpenCode \(IAs free\)/); assert.match(users,/Codex revisando o Claude Code/);
  assert.match(wa,/WhatsApp API \(candidatos GitHub\)/);
  assert.match(integrations,/id: "paperclip"/); assert.doesNotMatch(integrations,/id: "opencode"|whatsapp-api-candidatos/);
  assert.doesNotMatch(video,/superpowers|last30days|hyperframes|paletas|tijolos/);
});
