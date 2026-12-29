import assert from "node:assert/strict";
import test from "node:test";
import {
  createDecipheriv, createECDH, createHmac, createPublicKey, createVerify,
  randomBytes,
} from "node:crypto";
import {
  deviceLabelFromUserAgent, isSaleOrPayment, pushGroupFor, pushIconFor, leadStatusPayload, pushSilenced, offerPriceChangedPayload, pushEventKey, salePayload,
  notificationPromptSnoozeUntil, saleSoundEnabled, searchReadyPayload,
  shouldShowNotificationPrompt, validatePushSubscription,
} from "../src/lib/domain/notifications.ts";
import {
  buildVapidAuthorization, encryptPushPayload, generateVapidKeys,
  sendWebPush, vapidConfigFromEnv,
} from "../src/lib/server/webPush.ts";

test("payloads: busca pronta, venda diz quem vendeu, lead respondeu/interessado", () => {
  const busca = searchReadyPayload({ batchId: "b1", leadCount: 12, niche: "barbearia", city: "Jacareí" });
  assert.equal(busca.type, "busca_pronta");
  assert.match(busca.body, /12 lead\(s\) aguardando sua aprovação — barbearia · Jacareí/);
  assert.equal(busca.url, "/buscar");

  const venda = salePayload({
    contractId: "c1", sellerName: "Matheus", companyName: "Barbearia do Zé", totalAmount: 1500,
  });
  assert.equal(venda.title, "Venda fechada — Matheus vendeu");
  assert.match(venda.body, /Barbearia do Zé · R\$\s?1\.500,00/);
  assert.equal(pushEventKey(venda), "venda:c1");

  const respondeu = leadStatusPayload({ leadId: "l1", companyName: "Loja X", status: "respondeu" });
  assert.equal(respondeu.title, "Lead respondeu");
  const interessado = leadStatusPayload({ leadId: "l1", status: "interessado" });
  assert.equal(interessado.type, "lead_interessado");
  assert.equal(pushEventKey(interessado, "v3"), "lead:l1:interessado:v3");
});

test("validação da assinatura do aparelho", () => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const valid = validatePushSubscription({
    endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    keys: {
      p256dh: ecdh.getPublicKey(null, "uncompressed").toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)",
  });
  assert.equal(valid.ok, true);
  assert.equal(validatePushSubscription({ endpoint: "http://inseguro", keys: {} }).ok, false);
  assert.equal(validatePushSubscription({
    endpoint: "https://push.example/x", keys: { p256dh: "curta", auth: "curta" },
  }).ok, false);
  assert.equal(validatePushSubscription(null).ok, false);
});

test("rótulo do aparelho e preferência do som de venda", () => {
  assert.equal(deviceLabelFromUserAgent("Mozilla/5.0 (iPhone)"), "iPhone");
  assert.equal(deviceLabelFromUserAgent("Mozilla/5.0 (Linux; Android 14)"), "Celular Android");
  assert.equal(deviceLabelFromUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X)"), "Mac (desktop/notebook)");
  assert.equal(deviceLabelFromUserAgent("Mozilla/5.0 (Windows NT 10.0)"), "Windows (desktop/notebook)");
  assert.equal(saleSoundEnabled(null), true);
  assert.equal(saleSoundEnabled("on"), true);
  assert.equal(saleSoundEnabled("off"), false);
});

function hkdf(ikm, salt, info, length) {
  const prk = createHmac("sha256", salt).update(ikm).digest();
  const blocks = [];
  let previous = Buffer.alloc(0);
  while (Buffer.concat(blocks).length < length) {
    previous = createHmac("sha256", prk)
      .update(Buffer.concat([previous, info, Buffer.from([blocks.length + 1])]))
      .digest();
    blocks.push(previous);
  }
  return Buffer.concat(blocks).subarray(0, length);
}

/** Descriptografa como o navegador faria (RFC 8291, aes128gcm). */
function decryptPush(body, uaPrivate, uaPublic, authSecret) {
  const salt = body.subarray(0, 16);
  const idLength = body[20];
  const asPublic = body.subarray(21, 21 + idLength);
  const ciphertext = body.subarray(21 + idLength);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(uaPrivate);
  const shared = ecdh.computeSecret(asPublic);
  const ikm = hkdf(shared, authSecret,
    Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32);
  const cek = hkdf(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12);
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ]);
  assert.equal(plain[plain.length - 1], 0x02); // delimitador do último registro
  return plain.subarray(0, plain.length - 1).toString("utf8");
}

test("criptografia aes128gcm: ida e volta igual ao navegador", () => {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const uaPublic = ua.getPublicKey(null, "uncompressed");
  const auth = randomBytes(16);
  const payload = JSON.stringify(salePayload({
    contractId: "c9", sellerName: "Pabllo", companyName: "Loja Y", totalAmount: 900,
  }));
  const body = encryptPushPayload(
    Buffer.from(payload), uaPublic.toString("base64url"), auth.toString("base64url"),
  );
  assert.equal(decryptPush(body, ua.getPrivateKey(), uaPublic, auth), payload);
});

test("VAPID: par gerado, JWT ES256 verificável e env validada", () => {
  const keys = generateVapidKeys();
  assert.equal(Buffer.from(keys.publicKey, "base64url").length, 65);
  assert.equal(Buffer.from(keys.privateKey, "base64url").length, 32);

  const config = { ...keys, subject: "mailto:dono@exemplo.com" };
  const authorization = buildVapidAuthorization(
    "https://fcm.googleapis.com/fcm/send/abc", config, 1_700_000_000,
  );
  const match = authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.ok(match);
  assert.equal(match[2], keys.publicKey);
  const [header, payload, signature] = match[1].split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header, "base64url")), { typ: "JWT", alg: "ES256" });
  const claims = JSON.parse(Buffer.from(payload, "base64url"));
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.equal(claims.sub, "mailto:dono@exemplo.com");
  assert.equal(claims.exp, 1_700_000_000 + 12 * 3600);

  const publicRaw = Buffer.from(keys.publicKey, "base64url");
  const publicKey = createPublicKey({
    format: "jwk",
    key: {
      kty: "EC", crv: "P-256",
      x: publicRaw.subarray(1, 33).toString("base64url"),
      y: publicRaw.subarray(33, 65).toString("base64url"),
    },
  });
  const verified = createVerify("SHA256").update(`${header}.${payload}`)
    .verify({ key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"));
  assert.equal(verified, true);

  assert.equal(vapidConfigFromEnv({}), null);
  assert.equal(vapidConfigFromEnv({
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_SUBJECT: "sem-formato",
  }), null);
  assert.ok(vapidConfigFromEnv({
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_SUBJECT: "mailto:dono@exemplo.com",
  }));
});

test("envio: POST cifrado com VAPID; 410 marca assinatura morta", async () => {
  const keys = generateVapidKeys();
  const config = { ...keys, subject: "mailto:dono@exemplo.com" };
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const target = {
    endpoint: "https://push.example.com/send/1",
    p256dh: ua.getPublicKey(null, "uncompressed").toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
  const payload = searchReadyPayload({ batchId: "b2", leadCount: 3 });

  let captured;
  const ok = await sendWebPush(target, payload, config, async (url, init) => {
    captured = { url, init };
    return new Response(null, { status: 201 });
  });
  assert.equal(ok.ok, true);
  assert.equal(captured.init.method, "POST");
  assert.equal(captured.init.headers["Content-Encoding"], "aes128gcm");
  assert.match(captured.init.headers.Authorization, /^vapid t=/);
  assert.ok(Buffer.from(captured.init.body).length > 21 + 65);

  const gone = await sendWebPush(target, payload, config,
    async () => new Response(null, { status: 410 }));
  assert.equal(gone.ok, false);
  assert.equal(gone.gone, true);

  const offline = await sendWebPush(target, payload, config,
    async () => { throw new Error("rede caiu"); });
  assert.equal(offline.ok, false);
  assert.equal(offline.gone, false);
});

test("payload: oferta favorita mudou de preço (de/para em R$)", () => {
  const payload = offerPriceChangedPayload({
    offerId: "o1", offerName: "E-book X", previousPrice: 47, price: 37,
  });
  assert.equal(payload.type, "oferta_preco");
  assert.equal(payload.title, "Preço de oferta favorita mudou");
  assert.match(payload.body, /E-book X mudou de preço: de R\$\s?47,00 para R\$\s?37,00\./);
  assert.equal(payload.url, "/espiao-ticket");
  assert.equal(pushEventKey(payload, "47->37"), "oferta-preco:o1:47->37");
});

test("pop-up pós-login: uma vez por aparelho, Depois lembra em 3 dias", () => {
  const now = Date.UTC(2026, 11, 17, 12, 0, 0);
  const base = { deviceRegistered: false, activatedStored: null, snoozedUntilStored: null, nowMs: now };
  assert.equal(shouldShowNotificationPrompt(base), true);
  // Já ativado neste aparelho: nunca repete.
  assert.equal(shouldShowNotificationPrompt({ ...base, deviceRegistered: true }), false);
  assert.equal(shouldShowNotificationPrompt({ ...base, activatedStored: String(now) }), false);
  // Depois: some por 3 dias e volta quando o prazo passa.
  const until = notificationPromptSnoozeUntil(now);
  assert.equal(until - now, 3 * 24 * 60 * 60 * 1000);
  assert.equal(shouldShowNotificationPrompt({ ...base, snoozedUntilStored: String(until) }), false);
  assert.equal(shouldShowNotificationPrompt({
    ...base, snoozedUntilStored: String(until), nowMs: until + 1,
  }), true);
  // Valor inválido no storage não trava o pop-up.
  assert.equal(shouldShowNotificationPrompt({ ...base, snoozedUntilStored: "lixo" }), true);
});

test("configuração 28/12: silêncio 22h–7h, venda/pagamento sempre toca", () => {
  const at = (utcHour) => new Date(Date.UTC(2026, 11, 28, utcHour, 0));
  // America/Sao_Paulo = UTC-3: 01h UTC = 22h SP; 09h UTC = 06h SP; 15h UTC = 12h SP.
  assert.equal(pushSilenced("lead_respondeu", at(1)), true);
  assert.equal(pushSilenced("whatsapp_ia", at(9)), true);
  assert.equal(pushSilenced("lead_respondeu", at(15)), false);
  assert.equal(pushSilenced("venda", at(1)), false);
  assert.equal(pushSilenced("pagamento_cakto", at(9)), false);
  assert.equal(pushSilenced("aviso", at(1)), false);
  assert.equal(isSaleOrPayment("venda"), true);
  assert.equal(isSaleOrPayment("pagamento_cakto"), true);
  assert.equal(isSaleOrPayment("lead_respondeu"), false);
});

test("ícone: só WhatsApp IA leva logo do WhatsApp, resto InVertex", () => {
  assert.equal(pushIconFor("whatsapp_ia"), "whatsapp");
  for (const type of ["venda", "contrato", "lead_interessado", "lead_respondeu",
    "cobranca_mensalidade", "tarefa", "aviso", "pagamento_cakto",
    "busca_pronta", "lead_followup", "whatsapp_autorizacao", "desconhecido", ""]) {
    assert.equal(pushIconFor(type), "invertex", type);
  }
  // Aviso manual da Central sempre toca, mesmo no silêncio.
  const at = (utcHour) => new Date(Date.UTC(2026, 11, 28, utcHour, 0));
  assert.equal(pushSilenced("whatsapp_ia", at(9), true), false);
});

test("grupo: WhatsApp IA separado, resto InVertex Solutions", () => {
  assert.deepEqual(pushGroupFor("whatsapp_ia"),
    { key: "whatsapp_ia", title: "WhatsApp IA" });
  for (const type of ["venda", "contrato", "lead_interessado", "lead_respondeu",
    "cobranca_mensalidade", "tarefa", "aviso"]) {
    assert.deepEqual(pushGroupFor(type),
      { key: "invertex", title: "InVertex Solutions" }, type);
  }
});
