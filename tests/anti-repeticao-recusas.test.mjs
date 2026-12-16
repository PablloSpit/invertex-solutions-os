import assert from "node:assert/strict";
import test from "node:test";
import {
  approveBatch, filterNewLeads, isBlockedLead, isReactivationEligible,
  leadActionPatch, leadIdentityKeys, normalizeDomain, normalizeInstagram,
  normalizePhone, registerRefusal,
} from "../src/lib/domain/leads.ts";
import { isPullableLead } from "../src/lib/data/pullLeads.ts";

const NOW = "2026-12-16T12:00:00.000Z";
const lead = (over = {}) => ({
  id: "l1", companyName: "Barbearia Exemplo", source: "google_maps",
  city: "São Paulo", phone: "+55 (11) 90000-0001",
  email: "Contato@Exemplo.com.br",
  instagramUrl: "https://www.instagram.com/Barbearia.Exemplo/",
  website: "https://www.barbeariaexemplo.com.br/agendar",
  lastActivityAt: "2026-12-15T12:00:00.000Z",
  status: "frio", attempts: 0, refusalCount: 0, ...over,
});

test("anti-repetição: normalização de telefone, instagram e domínio", () => {
  assert.equal(normalizePhone("+55 (11) 90000-0001"), "11900000001");
  assert.equal(normalizePhone("(11) 90000-0001"), "11900000001");
  assert.equal(normalizePhone("011 90000-0001"), "11900000001");
  assert.equal(normalizePhone("123"), null);
  assert.equal(normalizeInstagram("https://www.instagram.com/Barbearia.Exemplo/"), "barbearia.exemplo");
  assert.equal(normalizeInstagram("@barbearia.exemplo"), "barbearia.exemplo");
  assert.equal(normalizeInstagram("https://instagram.com/p/ABC123"), null);
  assert.equal(normalizeDomain("https://www.barbeariaexemplo.com.br/agendar"), "barbeariaexemplo.com.br");
  assert.equal(normalizeDomain("barbeariaexemplo.com.br"), "barbeariaexemplo.com.br");
  assert.equal(normalizeDomain("https://instagram.com/barbearia"), null);
  assert.equal(normalizeDomain("https://linktr.ee/barbearia"), null);
});

test("anti-repetição: já existe em qualquer status nunca volta", () => {
  for (const status of ["frio", "enviado", "bloqueado", "nunca_abordar", "arquivado", "fechado"]) {
    const existing = [lead({ status })];
    // Mesma pessoa, formatos diferentes em cada chave.
    const candidates = [
      lead({ id: "c1", companyName: "Outra", city: "Campinas", email: undefined, instagramUrl: undefined, website: undefined, phone: "11900000001" }),
      lead({ id: "c2", companyName: "Outra", city: "Campinas", phone: undefined, instagramUrl: undefined, website: undefined, email: "contato@exemplo.com.br" }),
      lead({ id: "c3", companyName: "Outra", city: "Campinas", phone: undefined, email: undefined, website: undefined, instagramUrl: "@barbearia.exemplo" }),
      lead({ id: "c4", companyName: "Outra", city: "Campinas", phone: undefined, email: undefined, instagramUrl: undefined, website: "barbeariaexemplo.com.br" }),
      lead({ id: "c5", companyName: "BARBEARIA EXEMPLO LTDA", city: "Sao Paulo", phone: undefined, email: undefined, instagramUrl: undefined, website: undefined }),
    ];
    const { fresh, duplicates } = filterNewLeads(candidates, existing);
    assert.equal(fresh.length, 0, `status ${status}`);
    assert.equal(duplicates.length, 5, `status ${status}`);
  }
  // external_lead_id também barra.
  const byExternal = filterNewLeads(
    [lead({ id: "c9", companyName: "Nova", city: "Santos", phone: undefined, email: undefined, instagramUrl: undefined, website: undefined, externalLeadId: "LEAD-123" })],
    [lead({ externalLeadId: "lead-123" })],
  );
  assert.equal(byExternal.duplicates.length, 1);
  assert.deepEqual(byExternal.duplicates[0].matchedKeyTypes, ["external"]);
});

test("anti-repetição: novo de verdade passa; repetido no mesmo lote cai", () => {
  const novo = lead({ id: "n1", companyName: "Salão Novo", city: "Santos", phone: "13911112222", email: undefined, instagramUrl: undefined, website: undefined });
  const repetidoNoLote = { ...novo, id: "n2", phone: "+55 13 91111-2222" };
  const { fresh, duplicates } = filterNewLeads([novo, repetidoNoLote], [lead()]);
  assert.deepEqual(fresh.map((l) => l.id), ["n1"]);
  assert.deepEqual(duplicates.map((d) => d.lead.id), ["n2"]);
  assert.ok(leadIdentityKeys(novo).includes("phone:13911112222"));
});

test("anti-repetição: aprovação do lote descarta quem já existe", () => {
  const batch = { id: "b1", status: "aguardando_aprovacao", sourcesRunning: [], createdAt: NOW };
  const candidate = lead({ id: "c1", status: "aguardando_aprovacao", batchId: "b1" });
  const novo = lead({
    id: "c2", status: "aguardando_aprovacao", batchId: "b1",
    companyName: "Salão Novo", city: "Santos", phone: "13911112222",
    email: undefined, instagramUrl: undefined, website: undefined,
  });
  const result = approveBatch(batch, [candidate, novo], "p1", NOW, [lead({ status: "bloqueado" })]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.leads.map((l) => l.id), ["c2"]);
  assert.equal(result.value.leads[0].status, "frio");
  assert.deepEqual(result.value.duplicates.map((d) => d.lead.id), ["c1"]);
  assert.deepEqual(result.value.discarded.map((l) => l.id), ["c1"]);
});

test("recusas: 1ª e 2ª reativam em 60 dias; 3ª bloqueia permanente", () => {
  const first = registerRefusal(lead({ status: "enviado", attempts: 1 }), NOW);
  assert.equal(first.refusalCount, 1);
  assert.equal(first.status, "sem_interesse");
  assert.equal(first.nextContactAt, "2027-02-14T12:00:00.000Z");
  assert.equal(isBlockedLead(first), false);

  const second = registerRefusal({ ...first, status: "enviado" }, NOW);
  assert.equal(second.refusalCount, 2);
  assert.equal(second.status, "sem_interesse");

  const third = registerRefusal({ ...second, status: "enviado", assignedTo: "p1", claimedAt: NOW }, NOW);
  assert.equal(third.refusalCount, 3);
  assert.equal(third.status, "bloqueado");
  assert.equal(third.nextContactAt, null);
  assert.equal(third.assignedTo, null);
  assert.equal(isBlockedLead(third), true);
  // Bloqueado nunca reativa e nunca é puxável (Pabllo nem Matheus).
  assert.equal(isReactivationEligible(third, "2028-01-01T12:00:00.000Z"), false);
  assert.equal(isPullableLead({ ...third, status: "frio", attempts: 0, lastContactAt: null }, "p1", NOW), false);
  assert.equal(isPullableLead(third, "p2", NOW), false);
});

test("recusas: ação Não quis conta, bloqueia na 3ª e reativar exige 60 dias", () => {
  const patch1 = leadActionPatch(lead({ status: "enviado", attempts: 1 }), "nao_quis", NOW);
  assert.equal(patch1.ok, true);
  assert.equal(patch1.value.refusalCount, 1);
  assert.equal(patch1.value.status, "sem_interesse");
  assert.equal(patch1.value.eventType, "refused");

  const patch3 = leadActionPatch(lead({ status: "enviado", refusalCount: 2 }), "nao_quis", NOW);
  assert.equal(patch3.value.refusalCount, 3);
  assert.equal(patch3.value.status, "bloqueado");
  assert.equal(patch3.value.eventType, "refused_blocked");

  // Bloqueado não aceita ação de contato.
  assert.equal(leadActionPatch(lead({ status: "bloqueado", refusalCount: 3 }), "respondeu", NOW).ok, false);
  assert.equal(leadActionPatch(lead({ status: "bloqueado", refusalCount: 3 }), "marcar_enviado", NOW).ok, false);

  // Reativação: antes dos 60 dias não; depois volta frio puxável, recusas ficam.
  const refused = { ...lead({ status: "sem_interesse", refusalCount: 1, attempts: 1, lastContactAt: NOW }),
    nextContactAt: "2027-02-14T12:00:00.000Z" };
  assert.equal(isReactivationEligible(refused, NOW), false);
  assert.equal(leadActionPatch(refused, "reativar", NOW).ok, false);
  const reactivated = leadActionPatch(refused, "reativar", "2027-02-15T12:00:00.000Z");
  assert.equal(reactivated.ok, true);
  assert.equal(reactivated.value.status, "frio");
  assert.equal(reactivated.value.attempts, 0);
  assert.equal(reactivated.value.refusalCount, 1);
  assert.equal(isPullableLead(
    { ...refused, status: "frio", attempts: 0, lastContactAt: null, assignedTo: null },
    "p1", "2027-02-15T12:00:00.000Z"), true);
});
