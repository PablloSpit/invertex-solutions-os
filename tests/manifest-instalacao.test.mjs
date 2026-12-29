import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const read=(p)=>readFileSync(new URL(`../${p}`,import.meta.url),"utf8");
// Padrão permanente (Pabllo, 29/12/2026): conferir o arquivo de
// instalação (manifest) em toda publicação/app.
test("manifest de instalação válido, público e ligado",()=>{
  const m=JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(m.name,"InVertex Solutions"); assert.equal(m.short_name,"InVertex");
  assert.equal(m.start_url,"/dashboard"); assert.equal(m.display,"standalone");
  assert.ok(m.icons.some(i=>i.sizes==="192x192")); assert.ok(m.icons.some(i=>i.sizes==="512x512"));
  for(const i of m.icons) assert.ok(existsSync(new URL(`../public${i.src.split("?")[0]}`,import.meta.url)),i.src);
  assert.match(read("src/proxy.ts"),/"\/manifest\.webmanifest"/);
  // Manifest existe e é conferido, mas NÃO é ligado no layout: o
  // Chrome Android travava em "Instalando..." gerando o WebAPK mesmo
  // com tudo válido (29/12/2026). Android = APK oficial; iOS = Safari.
  assert.doesNotMatch(read("src/app/layout.tsx"),/manifest:\s*"\/manifest\.webmanifest"/);
  assert.match(read("src/app/layout.tsx"),/appleWebApp:/);
  const sw=read("public/sw.js");
  assert.match(sw,/Promise\.allSettled/); assert.doesNotMatch(sw,/cache\.addAll/);
});
test("service worker nunca fica waiting segurando instalação",()=>{
  const sw=read("public/sw.js");
  assert.match(sw,/skipWaiting\(\)/);
  assert.match(read("src/components/ServiceWorkerRegister.tsx"),/updateViaCache:\s*"none"/);
});
