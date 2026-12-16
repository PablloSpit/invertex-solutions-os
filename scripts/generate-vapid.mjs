#!/usr/bin/env node
/**
 * Gera um par de chaves VAPID (Web Push) e imprime as variáveis para
 * colar na Vercel (Settings > Environment Variables, Production+Preview).
 *
 * Uso: node scripts/generate-vapid.mjs [email-do-dono]
 *
 * ATENÇÃO: a chave privada impressa aqui NUNCA vai para o repositório,
 * chat ou arquivo versionado — só para a env VAPID_PRIVATE_KEY da Vercel.
 * Trocar o par depois invalida as assinaturas existentes (cada aparelho
 * precisa tocar em "Ativar notificações" de novo).
 */
import { createECDH } from "node:crypto";

const email = process.argv[2] ?? "troque-pelo-email-do-dono";
const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const publicKey = ecdh.getPublicKey(null, "uncompressed").toString("base64url");
const privateRaw = ecdh.getPrivateKey();
const privateKey = Buffer.concat([
  Buffer.alloc(Math.max(0, 32 - privateRaw.length)), privateRaw,
]).toString("base64url");

console.log("Cole na Vercel (Production + Preview) e faça um novo deploy:");
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log(`VAPID_SUBJECT=mailto:${email}`);
