import assert from "node:assert/strict";
import test from "node:test";
import {
  isPullableLead,
  isReservationExpired,
  reservationExpiresAt,
  pullNicheOptions,
  pullNotCalledLeads,
  selectPullCandidates,
  validatePullRequest,
} from "../src/lib/data/pullLeads.ts";

const lead = (id, patch = {}) => ({
  id, companyName: `Empresa ${id}`, niche: "barbearia", source: "instagram",
  status: "frio", attempts: 0, assignedTo: null, ...patch,
});
// Aleatoriedade determinística: sempre o último índice (embaralha de verdade).
const fixedRandom = () => 0.999;
const NOW = "2026-12-16T18:00:00.000Z";
const hoursAgo = (h) => new Date(new Date(NOW).getTime() - h * 3600000).toISOString();

test("puxar leads: quantidade 10/20/30 ou livre até 100", () => {
  assert.equal(validatePullRequest({ quantity: 10, niche: "todos" }), null);
  assert.equal(validatePullRequest({ quantity: 100, niche: "barbearia" }), null);
  assert.match(validatePullRequest({ quantity: 101, niche: "todos" }), /1 a 100/);
  assert.match(validatePullRequest({ quantity: 0, niche: "todos" }), /1 a 100/);
  assert.match(validatePullRequest({ quantity: 2.5, niche: "todos" }), /1 a 100/);
  assert.match(validatePullRequest({ quantity: Number.NaN, niche: "todos" }), /1 a 100/);
});

test("puxar leads: só frio não chamado e livre ou do próprio usuário", () => {
  assert.equal(isPullableLead(lead("a"), "eu", NOW), true);
  assert.equal(isPullableLead(lead("b", { assignedTo: "eu", claimedAt: hoursAgo(2) }), "eu", NOW), true);
  assert.equal(isPullableLead(lead("c", { assignedTo: "matheus", claimedAt: hoursAgo(2) }), "eu", NOW), false);
  assert.equal(isPullableLead(lead("d", { attempts: 1 }), "eu", NOW), false);
  assert.equal(isPullableLead(lead("e", { status: "enviado" }), "eu", NOW), false);
  assert.equal(isPullableLead(lead("f", { status: "nunca_abordar" }), "eu", NOW), false);
  assert.equal(isPullableLead(lead("g", { lastContactAt: hoursAgo(1) }), "eu", NOW), false);
});

test("reserva até meia-noite: virou o dia sem chamar, volta para a piscina", () => {
  // NOW = 16/12 15h em São Paulo. Puxado 15/12 14h (SP): expirou 16/12 00h SP.
  const doMatheus = lead("a", { assignedTo: "matheus", claimedAt: hoursAgo(25) });
  assert.equal(reservationExpiresAt(doMatheus), "2026-12-16T03:00:00.000Z");
  assert.equal(isReservationExpired(doMatheus, NOW), true);
  assert.equal(isPullableLead(doMatheus, "eu", NOW), true);
  // Puxado hoje (mesmo dia em SP), continua dele até meia-noite.
  assert.equal(isPullableLead(lead("b", { assignedTo: "matheus", claimedAt: hoursAgo(2) }), "eu", NOW), false);
  // Não são 24h corridas: puxou 23h30 SP, expira 30 min depois.
  const noite = lead("n", { assignedTo: "matheus", claimedAt: "2026-12-17T02:30:00.000Z" });
  assert.equal(reservationExpiresAt(noite), "2026-12-17T03:00:00.000Z");
  // Puxou 00h30 SP, reserva vai até a meia-noite seguinte.
  const madrugada = lead("m", { assignedTo: "matheus", claimedAt: "2026-12-16T03:30:00.000Z" });
  assert.equal(reservationExpiresAt(madrugada), "2026-12-17T03:00:00.000Z");
  // Já chamado nunca expira por essa regra.
  assert.equal(isReservationExpired(
    lead("c", { assignedTo: "matheus", claimedAt: hoursAgo(72), attempts: 1 }), NOW), false);
  assert.equal(isReservationExpired(
    lead("d", { assignedTo: "matheus", claimedAt: hoursAgo(72), lastContactAt: hoursAgo(70) }), NOW), false);
  // Sem claimed_at não há reserva válida: não fica preso para sempre.
  assert.equal(isPullableLead(lead("e", { assignedTo: "matheus", claimedAt: null }), "eu", NOW), true);
});

test("puxar leads: nichos existentes com contagem de não chamados", () => {
  const options = pullNicheOptions([
    lead("a"), lead("b"), lead("c", { niche: "salão" }),
    lead("d", { niche: "salão", attempts: 2 }),
    lead("e", { niche: "pet shop", assignedTo: "outro", claimedAt: hoursAgo(1) }),
    lead("f", { niche: undefined }),
  ], "eu", NOW);
  assert.deepEqual(options, [
    { niche: "barbearia", available: 2 },
    { niche: "salão", available: 1 },
  ]);
});

test("puxar leads: Todos aleatório, nicho filtra, sem duplicar, meu só completa", () => {
  const leads = [
    lead("a"), lead("b", { niche: "salão" }), lead("c"),
    lead("a"), // duplicado na leitura não entra duas vezes
    lead("d", { assignedTo: "eu", claimedAt: hoursAgo(1) }),
    lead("e", { assignedTo: "matheus", claimedAt: hoursAgo(1) }),
  ];
  const todos = selectPullCandidates(leads, { quantity: 10, niche: "todos" }, "eu", fixedRandom, NOW);
  assert.deepEqual(todos.map((l) => l.id).sort(), ["a", "b", "c", "d"]);
  assert.equal(todos.at(-1).id, "d"); // já meu só depois dos livres

  const nicho = selectPullCandidates(leads, { quantity: 10, niche: "salão" }, "eu", fixedRandom, NOW);
  assert.deepEqual(nicho.map((l) => l.id), ["b"]);
});

/** Cliente Supabase falso mínimo: pessoa existente, claim com trava e eventos. */
function fakeClient({ conflictIds = new Set() } = {}) {
  const events = [];
  const claimed = [];
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "perfil-eu" } } }) },
    from(table) {
      if (table === "people") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: "eu", full_name: "Pablo", profile_id: "perfil-eu" }, error: null,
              }),
            }),
          }),
        };
      }
      if (table === "lead_events") {
        return { insert: async (row) => { events.push(row); return { error: null }; } };
      }
      throw new Error(`tabela inesperada ${table}`);
    },
    rpc: async (name, args) => {
      if (name === "enqueue_sheet_sync") return { data: null, error: null };
      assert.equal(name, "claim_lead");
      if (conflictIds.has(args.p_lead_id)) {
        return { data: null, error: { message: "Lead já assumido por outra pessoa ou bloqueado." } };
      }
      claimed.push(args.p_lead_id);
      return {
        data: {
          id: args.p_lead_id, company_name: `Empresa ${args.p_lead_id}`, niche: "barbearia",
          source: "instagram", state: null, city: null, phone: null, email: null,
          website: null, instagram_url: null, last_activity_at: null, score: null,
          status: "frio", assigned_to: args.p_person_id, claimed_at: "2026-12-16T18:00:00.000Z",
          external_lead_id: null, version: 2, attempts: 0,
          last_contact_at: null, next_contact_at: null,
        },
        error: null,
      };
    },
  };
  return { client, events, claimed };
}

test("puxar leads: assume com trava, pula conflito e completa a quantidade", async () => {
  const leads = [lead("a"), lead("b"), lead("c"), lead("d", { assignedTo: "matheus", claimedAt: hoursAgo(1) })];
  const { client, events, claimed } = fakeClient({ conflictIds: new Set(["a", "b", "c"]) });
  const partial = fakeClient();
  const result = await pullNotCalledLeads(
    partial.client, leads, { quantity: 2, niche: "todos" }, fixedRandom, NOW, NOW,
  );
  assert.equal(result.error, undefined);
  assert.equal(result.pulled.length, 2);
  assert.equal(result.available, 3);
  assert.ok(result.pulled.every((l) => l.assignedTo === "eu" && l.status === "frio" && l.attempts === 0));
  assert.equal(partial.claimed.length, 2);
  assert.deepEqual(partial.events.map((e) => e.event_type), ["pulled", "pulled"]);

  // Um conflito no meio não reduz a fila: o próximo candidato completa.
  const oneConflict = fakeClient({ conflictIds: new Set(["a"]) });
  const completed = await pullNotCalledLeads(
    oneConflict.client, leads, { quantity: 2, niche: "todos" }, fixedRandom, NOW, NOW,
  );
  assert.equal(completed.pulled.length, 2);
  assert.equal(completed.skippedConflicts, 1);

  const conflicted = await pullNotCalledLeads(
    client, leads, { quantity: 2, niche: "todos" }, fixedRandom, NOW,
  );
  assert.equal(conflicted.pulled.length, 0);
  assert.equal(conflicted.skippedConflicts, 3);
  assert.equal(claimed.length, 0);
  assert.equal(events.length, 0);
});

test("puxar leads: menos que o pedido puxa o que houver e informa", async () => {
  const leads = [lead("a"), lead("b", { niche: "salão" })];
  const { client } = fakeClient();
  const result = await pullNotCalledLeads(
    client, leads, { quantity: 30, niche: "barbearia" }, fixedRandom, NOW,
  );
  assert.equal(result.requested, 30);
  assert.equal(result.available, 1);
  assert.deepEqual(result.pulled.map((l) => l.id), ["a"]);

  const none = await pullNotCalledLeads(
    client, leads, { quantity: 10, niche: "pet shop" }, fixedRandom, NOW,
  );
  assert.equal(none.pulled.length, 0);
  assert.match(none.error, /pet shop/);
});

test("puxar leads: sem Supabase ou quantidade inválida não finge puxar", async () => {
  const semCliente = await pullNotCalledLeads(null, [lead("a")], { quantity: 10, niche: "todos" });
  assert.equal(semCliente.configured, false);
  assert.equal(semCliente.pulled.length, 0);
  assert.match(semCliente.error, /não conectado/);
});

test("reserva até meia-noite: puxar lead vencido do outro transfere com evento", async () => {
  const vencido = lead("a", { assignedTo: "matheus", claimedAt: hoursAgo(30) });
  const { client, events, claimed } = fakeClient();
  const result = await pullNotCalledLeads(
    client, [vencido], { quantity: 10, niche: "todos" }, fixedRandom, NOW,
  );
  assert.equal(result.error, undefined);
  assert.equal(result.pulled.length, 1);
  assert.equal(result.pulled[0].assignedTo, "eu");
  assert.deepEqual(claimed, ["a"]);
  assert.equal(events[0].event_type, "reservation_transferred");
  assert.equal(events[0].detail.previous_assigned_to, "matheus");
  assert.ok(events[0].detail.reservation_expires_at);
});
