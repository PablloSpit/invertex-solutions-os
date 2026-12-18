import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { leadActionPatch, MAX_NO_REPLY_ATTEMPTS } from "../src/lib/domain/leads.ts";
import { followUpDuePayload, leadResponseUrl, pushEventKey } from "../src/lib/domain/notifications.ts";

const lead = (patch = {}) => ({
  id: "l1", companyName: "Barbearia do Zé", source: "instagram",
  status: "enviado", attempts: 1, assignedTo: "p1", claimedAt: "2026-12-16T12:00:00Z",
  lastContactAt: "2026-12-16T12:00:00Z", nextContactAt: "2026-12-18T12:00:00Z",
  refusalCount: 0, ...patch,
});
const now = "2026-12-18T15:00:00Z";

test("push de follow-up vencido pergunta e abre o lead com as opções", () => {
  const payload = followUpDuePayload({ leadId: "l1", companyName: "Barbearia do Zé", attempts: 1 });
  assert.equal(payload.type, "lead_followup");
  assert.equal(payload.title, "Barbearia do Zé respondeu?");
  assert.match(payload.body, /respondeu, não respondeu, interessado ou não quis/);
  assert.match(payload.body, /Tentativa 1 de 3/);
  assert.equal(payload.url, "/leads?lead=l1&acao=resposta");
  assert.equal(leadResponseUrl("a b"), "/leads?lead=a%20b&acao=resposta");
  // Deduplicação por dia: mesmo lead/dia não repete; dia seguinte avisa de novo.
  assert.equal(pushEventKey(payload, "2026-12-18"), "lead-followup:l1:2026-12-18");
  assert.notEqual(pushEventKey(payload, "2026-12-19"), pushEventKey(payload, "2026-12-18"));
});

test("não respondeu 1ª/2ª tentativa: volta morno para a fila, follow-up em 2 dias", () => {
  for (const attempts of [1, 2]) {
    const result = leadActionPatch(lead({ attempts }), "nao_respondeu", now);
    assert.equal(result.ok, true);
    assert.equal(result.value.status, "morno");
    assert.equal(result.value.nextContactAt, "2026-12-20T15:00:00.000Z");
    assert.equal(result.value.assignedTo, "p1");
    assert.equal(result.value.refusalCount, 0);
    assert.equal(result.value.eventType, "no_reply");
  }
});

test("não respondeu na 3ª tentativa: entra no processo de recusas (60 dias/bloqueio)", () => {
  assert.equal(MAX_NO_REPLY_ATTEMPTS, 3);
  const first = leadActionPatch(lead({ attempts: 3, refusalCount: 0 }), "nao_respondeu", now);
  assert.equal(first.ok, true);
  assert.equal(first.value.status, "sem_interesse");
  assert.equal(first.value.refusalCount, 1);
  assert.equal(first.value.assignedTo, null);
  assert.equal(first.value.nextContactAt, "2027-02-16T15:00:00.000Z");
  assert.equal(first.value.eventType, "no_reply_refused");

  const third = leadActionPatch(lead({ attempts: 3, refusalCount: 2 }), "nao_respondeu", now);
  assert.equal(third.value.status, "bloqueado");
  assert.equal(third.value.refusalCount, 3);
  assert.equal(third.value.nextContactAt, null);
  assert.equal(third.value.eventType, "no_reply_blocked");
});

test("não respondeu só em lead enviado aguardando retorno", () => {
  for (const status of ["frio", "respondeu", "interessado", "fechado"]) {
    const result = leadActionPatch(lead({ status }), "nao_respondeu", now);
    assert.equal(result.ok, false, status);
  }
});

test("servidor avisa quem chamou, cron das 07h e link direto na tela", () => {
  const server = readFileSync(new URL("../src/lib/server/pushNotifications.ts", import.meta.url), "utf8");
  assert.match(server, /notifyDueFollowUps/);
  assert.match(server, /eq\("status", "enviado"\)/);
  assert.match(server, /contacted_by/);
  const cron = readFileSync(new URL("../src/app/api/cron/scheduled-searches/route.ts", import.meta.url), "utf8");
  assert.match(cron, /notifyDueFollowUps/);
  const module_ = readFileSync(new URL("../src/components/modules/LeadsModule.tsx", import.meta.url), "utf8");
  assert.match(module_, /acao.*resposta|resposta.*acao/);
  assert.match(module_, /Não respondeu/);
  assert.match(module_, /respondeu\?/);
});
