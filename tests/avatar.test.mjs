import test from "node:test";
import assert from "node:assert/strict";
// Espelha src/lib/domain/avatar.ts (testes rodam sem compilar TS)
const googleAvatarUrl = (metadata) => {
  if (!metadata) return null;
  for (const key of ["avatar_url", "picture"]) {
    const value = metadata[key];
    if (typeof value === "string" && /^https:\/\//.test(value.trim())) return value.trim();
  }
  return null;
};
test("avatar: usa avatar_url do Google", () => {
  assert.equal(googleAvatarUrl({ avatar_url: "https://lh3.googleusercontent.com/a/x" }),
    "https://lh3.googleusercontent.com/a/x");
});
test("avatar: cai para picture e ignora inválido", () => {
  assert.equal(googleAvatarUrl({ picture: "https://lh3.googleusercontent.com/a/y" }),
    "https://lh3.googleusercontent.com/a/y");
  assert.equal(googleAvatarUrl({ avatar_url: "http://inseguro" }), null);
  assert.equal(googleAvatarUrl(null), null);
  assert.equal(googleAvatarUrl({}), null);
});
