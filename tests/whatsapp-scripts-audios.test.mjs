import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  DEFAULT_WHATSAPP_SCRIPTS, WHATSAPP_AI_GUIDE_RULES,
  isWhatsappDemoAudio, normalizeWhatsappScripts,
  whatsappAudioNaturalDelaySeconds,
} from "../src/lib/domain/whatsapp-auto.ts";
const read=(p)=>readFileSync(new URL(`../${p}`,import.meta.url),"utf8");

test("scripts vazios p/ preencher manual, legado preservado",()=>{
  for(const k of ["sites","otimizacao","placa_nfc","fideliza","link_inteligente","mini_apps"])
    assert.equal(DEFAULT_WHATSAPP_SCRIPTS[k].abertura,"",k);
  const n=normalizeWhatsappScripts({nfc_fideliza:{oferta:"legado"},link_inteligente:{oferta:"link legado"}});
  assert.equal(n.placa_nfc.oferta,"legado"); assert.equal(n.fideliza.oferta,"legado");
  assert.equal(n.mini_apps.oferta,"link legado");
  assert.match(WHATSAPP_AI_GUIDE_RULES.join(" "),/nunca copie o script/);
  assert.match(WHATSAPP_AI_GUIDE_RULES.join(" "),/gravado na hora/);
});
test("áudio demo sai, real fica; espera natural",()=>{
  assert.equal(isWhatsappDemoAudio("Áudio de demonstração 1"),true);
  assert.equal(isWhatsappDemoAudio("Explicando prazo do site"),false);
  assert.equal(whatsappAudioNaturalDelaySeconds(20),22);
  assert.equal(whatsappAudioNaturalDelaySeconds(null),8);
});
test("conversa @lid/nova não some; selo Novo fora",()=>{
  const data=read("src/lib/data/whatsappAuto.ts");
  assert.match(data,/@g\.us/); assert.doesNotMatch(data,/endsWith\("@s\.whatsapp\.net"\)/);
  assert.match(data,/Mensagem nova/); assert.match(data,/slot\.is\.null/);
  assert.doesNotMatch(read("src/lib/navigation.ts"),/badge: "Novo"/);
});
test("gravação no banco de áudios",()=>{
  const m=read("src/components/modules/WhatsappAutoModule.tsx");
  assert.match(m,/useVoiceRecorder/); assert.match(m,/Gravar áudio/);
  assert.doesNotMatch(m,/Roteiros para gravar hoje/); assert.match(m,/deleteAudio/);
});
test("card de áudio centrado equilibrado, rola, ouve e salva sem travar",()=>{
  const m=read("src/components/modules/WhatsappAutoModule.tsx");
  const css=read("src/app/visual.css");
  assert.match(m,/className="modal-audio"/);
  assert.match(m,/Ouvir antes de salvar/);
  assert.match(m,/audioPreviewRef\.current\?\.scrollIntoView/);
  assert.doesNotMatch(m,/src=\{URL\.createObjectURL\(audioFile\)\}/);
  // Teleprompter não captura o dedo: a rolagem é do card.
  assert.match(m,/overflowY: "hidden",\s+touchAction: "pan-y"/);
  assert.match(css,/\.modal-overlay:has\(\.modal-audio\)\{place-items:center/);
  assert.match(css,/\.modal-audio\{[^}]*max-height:min\(86svh,720px\)/);
  assert.match(css,/\.modal-audio \.modal-body\{[^}]*overflow-y:auto[^}]*overscroll-behavior:contain/);
  assert.match(css,/\.modal-audio \.modal-head,\.modal-audio \.modal-foot\{flex:none\}/);
  assert.match(css,/\.audio-preview audio\{display:block;width:100%\}/);
});
