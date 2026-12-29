import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

// Trava anti-loop de atualização (padrão Pabllo 28/12/2026):
// versão anunciada == versão do binário servido, ou o teste falha.
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("fonte única bate com manifesto e hash do APK servido", () => {
  const src = read("src/lib/appVersion.ts");
  const code = Number(src.match(/versionCode:\s*(\d+)/)[1]);
  const name = src.match(/apkVersionName:\s*"([^"]+)"/)[1];
  assert.equal(src.match(/officialVersionName:\s*"([^"]+)"/)[1], "2.18");
  const sha = src.match(/apkSha256:\s*"([0-9a-f]{64})"/)[1];

  const manifest = read("android/AndroidManifest.xml");
  assert.match(manifest, new RegExp(`android:versionCode="${code}"`));
  assert.match(manifest, new RegExp(`android:versionName="${name.replace(".", "\\.")}"`));

  const dir = new URL("../src/lib/downloads/", import.meta.url);
  const parts = readdirSync(dir).filter((f) => f.includes(".part")).sort();
  assert.ok(parts.length > 0, "partes do APK presentes");
  const b64 = parts.map((f) => readFileSync(new URL(f, dir), "utf8")).join("");
  const apk = Buffer.from(b64, "base64");
  assert.equal(createHash("sha256").update(apk).digest("hex"), sha,
    "binário do download diverge da fonte única: atualize src/lib/appVersion.ts junto");
});

test("rota app-version lê da fonte única, sem versão hardcoded", () => {
  const route = read("src/app/api/app-version/route.ts");
  assert.match(route, /ANDROID_APP_VERSION/);
  assert.doesNotMatch(route, /versionCode:\s*\d+/);
  assert.doesNotMatch(route, /versionName:\s*"/);
  assert.match(route, /officialVersionName/);
});
