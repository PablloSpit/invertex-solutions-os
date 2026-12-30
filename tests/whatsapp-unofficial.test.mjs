import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";
test("WhatsApp não oficial Evolution/WAHA/WPPConnect/Baileys com teste real",()=>{
 const d=fs.readFileSync("src/lib/domain/whatsapp-unofficial.ts","utf8");
 for(const id of ["evolution","waha","wppconnect","baileys"])assert.ok(d.includes(id));
 assert.match(d,/validWhatsappBaseUrl/);
 const s=fs.readFileSync("src/lib/server/whatsappUnofficial.ts","utf8");
 assert.match(s,/encryptSecret/);assert.match(s,/fetchInstances/);assert.match(s,/sendText/);assert.match(s,/generate-token/);
 const ui=fs.readFileSync("src/components/WhatsappUnofficialConnect.tsx","utf8");
 assert.match(ui,/Testar servidor/);assert.match(ui,/gerar QR/);assert.match(ui,/Enviar teste/);
 const mod=fs.readFileSync("src/components/modules/WhatsappAutoModule.tsx","utf8");
 assert.match(mod,/WhatsappUnofficialConnect/);assert.ok(!mod.includes("candidatos GitHub"));
});
