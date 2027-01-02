import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AGENT_ROLES, roleInstruction, agentRole } from "../src/lib/domain/agent-roles.ts";
import {
  agentStatuses, answerMissing, cancelOrder, claimNextStep, createOrder, decideDelivery,
  deliveryIssue, dueRoutines, editDelivery, emptyDesk, filterOfState, finishStep, isApproved,
  LEASE_SECONDS, moveOrder, recordRoutineOutcomes, removeRoutine, removeTestOrder, replayAt,
  reportSession, retryOrder, runRoutine, saveRoutine, sessionStatuses, summarySince,
  switchRoutine, waitingItems,
} from "../src/lib/domain/director.ts";
import {
  applyFindings, backupIssue, backupsToDelete, emptyHealth, errorArea, ESSENTIAL_TABLES,
  withoutSecrets,
} from "../src/lib/domain/health.ts";
import {
  buildBrainContext, changeBrainStatus, looksLikeSecret, saveBrainItem, searchBrain, withApproved,
} from "../src/lib/domain/master-brain.ts";
import {
  captionAt, captionWords, coverCrop, entrance, speechSegments, totalSeconds, wrapLines,
} from "../src/lib/domain/video-edit.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const T0 = Date.parse("2027-01-04T12:00:00Z");
const TEXT = "Entrega completa, com texto suficiente para o supervisor conferir.";
const plan = (...roles) => JSON.stringify({ falta: [], tarefas: roles.map((cargo) =>
  ({ cargo, titulo: `Tarefa ${cargo}`, entrada: "ordem", pronto: "texto final" })) });

/** Anda a ordem com respostas controladas, na sequência dada. */
function walk(desk, answers, now = T0) {
  for (const answer of answers) {
    const step = claimNextStep(desk, "", now);
    assert.ok(step, "havia passo para executar");
    finishStep(desk, step, typeof answer === "string" ? { ok: true, text: answer } : answer, now);
  }
}
const OK = '{"ok":true,"motivo":""}';
const ready = (desk, input = {}) => {
  const order = createOrder(desk, { text: "Escrever a legenda da semana", ...input }, "Pablo", T0);
  walk(desk, [plan("copywriter"), TEXT, OK]);
  return order;
};

test("Cérebro: segredo colado é barrado e não entra", () => {
  assert.ok(looksLikeSecret("senha: abc12345"));
  assert.ok(looksLikeSecret(`sk-${"a".repeat(30)}`));
  assert.ok(!looksLikeSecret("O cliente pediu a senha da recepção por telefone."));
  const doc = { items: [] };
  assert.throws(() => saveBrainItem(doc,
    { section: "regras", title: "Acesso", body: "token: 1234567890" }, "Pablo", "a"));
  assert.equal(doc.items.length, 0);
});

test("Cérebro: salva, edita com histórico, arquiva, restaura e encontra na busca", () => {
  const doc = { items: [] };
  const item = saveBrainItem(doc, { section: "regras", title: "Prazo", body: "Responder em um dia." }, "Pablo", "a");
  saveBrainItem(doc, { id: "a", section: "regras", title: "Prazo", body: "Responder em duas horas." }, "Matheus", "x");
  assert.equal(doc.items.length, 1);
  assert.equal(item.history[0].by, "Matheus");
  assert.match(JSON.stringify(item.history), /Responder em um dia/);
  changeBrainStatus(doc, "a", "arquivar", "Pablo");
  assert.equal(item.status, "arquivado");
  changeBrainStatus(doc, "a", "restaurar", "Pablo");
  assert.equal(item.status, "ativo");
  assert.ok(searchBrain(withApproved(doc), "duas horas").includes(item));
});

test("Cérebro: contexto só leva a camada pedida", () => {
  const make = (id, title) => {
    const doc = { items: [] };
    saveBrainItem(doc, { section: "tom", title, body: `Conteúdo de ${title}.` }, "Pablo", id);
    return doc.items;
  };
  const text = buildBrainContext({ offer: [], company: make("1", "Empresa geral"),
    partner: { name: "Pablo", items: make("2", "Tom do Pablo") },
    client: { name: "Loja A", lines: [], items: make("3", "Memória da Loja A") } });
  assert.match(text, /Tom do Pablo/);
  assert.match(text, /Memória da Loja A/);
  assert.doesNotMatch(text, /Loja B|Matheus/);
});

test("Cérebro: sócio e cliente têm chave própria e a API só aceita sócio", () => {
  const server = read("src/lib/server/masterBrain.ts");
  assert.match(server, /master_brain:socio:\$\{ownerId\}/);
  assert.match(server, /master_brain:cliente:\$\{clientId\}/);
  for (const path of ["cerebro", "diretor", "saude", "saude/copia"]) {
    assert.match(read(`src/app/api/${path}/route.ts`), /admin_master/, path);
  }
});

test("12 cargos, cada um num funcionário diferente da City", () => {
  assert.equal(AGENT_ROLES.length, 12);
  assert.equal(new Set(AGENT_ROLES.map((role) => role.cityJob)).size, 12);
  const city = read("public/cidade-3d/simul.js") + read("src/lib/domain/ai-city.ts");
  for (const role of AGENT_ROLES) {
    assert.ok(city.includes(role.cityJob), `${role.name} existe na City`);
    assert.match(roleInstruction(role), /Nunca invente/);
  }
});

test("Diretor: ordem vira tarefas, supervisor devolve erro e a entrega espera o sócio", () => {
  const desk = emptyDesk();
  const order = createOrder(desk, { text: "Montar post da oferta" }, "Pablo", T0);
  walk(desk, [plan("estrategista", "copywriter"), TEXT, OK, "InVertex Solutions OS garante tudo isto.", OK]);
  const last = order.tasks[1];
  assert.equal(last.state, "fila");
  assert.match(last.review, /sem OS/);
  walk(desk, [TEXT, OK]);
  assert.equal(last.state, "aprovacao");
  assert.equal(order.state, "aprovacao");
  assert.equal(claimNextStep(desk, "", T0), null);
  assert.equal(waitingItems(desk).length, 1);
});

test("Diretor: falta informação vira pendência clara e continua depois da resposta", () => {
  const desk = emptyDesk();
  const order = createOrder(desk, { text: "Criar campanha nova" }, "Pablo", T0);
  walk(desk, ['{"falta":["Qual a cidade?"],"tarefas":[]}']);
  assert.equal(order.state, "falta_info");
  assert.deepEqual(waitingItems(desk)[0].missing, ["Qual a cidade?"]);
  answerMissing(desk, order.id, "São José dos Campos", T0);
  assert.equal(order.state, "planejar");
  assert.match(order.text, /São José dos Campos/);
});

test("Aprovação: editar cria versão nova e a decisão antiga não serve", () => {
  const desk = emptyDesk();
  const order = ready(desk);
  const task = order.tasks[0];
  const old = task.version;
  editDelivery(desk, task.id, `${TEXT} Ajustado.`, T0);
  assert.equal(task.version, old + 1);
  assert.throws(() => decideDelivery(desk,
    { taskId: task.id, version: old, approved: true }, "Pablo", T0), /mudou/);
  decideDelivery(desk, { taskId: task.id, version: task.version, approved: true }, "Pablo", T0);
  assert.ok(isApproved(task));
  assert.equal(task.decisions[0].by, "Pablo");
  assert.equal(waitingItems(desk).length, 0);
  assert.throws(() => decideDelivery(desk,
    { taskId: task.id, version: task.version, approved: true }, "Pablo", T0), /resolvido/);
  editDelivery(desk, task.id, `${TEXT} Outra vez.`, T0);
  assert.ok(!isApproved(task));
  assert.equal(order.state, "aprovacao");
});

test("Recusar com motivo devolve; sem motivo encerra", () => {
  const desk = emptyDesk();
  const first = ready(desk).tasks[0];
  decideDelivery(desk, { taskId: first.id, version: first.version, approved: false,
    reason: "Mais curto" }, "Pablo", T0);
  assert.equal(first.state, "fila");
  assert.equal(first.review, "Mais curto");
  walk(desk, [TEXT, OK]);
  decideDelivery(desk, { taskId: first.id, version: first.version, approved: false }, "Pablo", T0);
  assert.equal(first.state, "recusada");
});

test("Execução parada perde a posse e a resposta atrasada é ignorada", () => {
  const desk = emptyDesk();
  const order = createOrder(desk, { text: "Escrever o texto do site" }, "Pablo", T0);
  walk(desk, [plan("copywriter")]);
  const late = claimNextStep(desk, "", T0);
  const after = T0 + (LEASE_SECONDS + 1) * 1000;
  const status = (now) => agentStatuses(desk, now).find((agent) => agent.roleId === "copywriter").state;
  assert.equal(status(T0), "construindo");
  assert.equal(status(after), "sem_sinal");
  const again = claimNextStep(desk, "", after);
  assert.notEqual(again.lease, late.lease);
  finishStep(desk, late, { ok: true, text: TEXT }, after);
  assert.equal(order.tasks[0].version, 0);
});

test("Erro para a ordem sem repetir sozinho; tentar de novo retoma", () => {
  const desk = emptyDesk();
  const order = createOrder(desk, { text: "Escrever o texto do site" }, "Pablo", T0);
  walk(desk, [{ ok: false, error: "As IAs grátis estão sem cota agora." }]);
  assert.equal(order.state, "erro");
  assert.equal(claimNextStep(desk, "", T0), null);
  retryOrder(desk, order.id, T0);
  assert.equal(order.state, "planejar");
  cancelOrder(desk, order.id, "Pablo", T0);
  assert.equal(claimNextStep(desk, "", T0), null);
});

test("Prioridade muda a fila de verdade e teste é removível", () => {
  const desk = emptyDesk();
  const a = createOrder(desk, { text: "Primeira ordem da fila" }, "Pablo", T0);
  const b = createOrder(desk, { text: "Segunda ordem da fila", test: true }, "Pablo", T0);
  moveOrder(desk, b.id, -1);
  assert.equal(claimNextStep(desk, "", T0).orderId, b.id);
  assert.match(b.title, /^TESTE: /);
  assert.throws(() => removeTestOrder(desk, a.id));
  removeTestOrder(desk, b.id);
  assert.deepEqual(desk.orders.map((order) => order.id), [a.id]);
  assert.ok(desk.events.every((event) => event.orderId !== b.id));
});

test("Rotina nasce desligada, só liga depois da primeira entrega aprovada", () => {
  const desk = emptyDesk();
  const routine = saveRoutine(desk, { name: "Ideias da semana", roleId: "copywriter",
    text: "Traga cinco ideias de conteúdo", cadence: "diaria" }, T0);
  assert.equal(routine.on, false);
  assert.throws(() => switchRoutine(desk, routine.id, true), /primeira entrega/);
  const order = runRoutine(desk, routine.id, "Pablo", "2027-01-04", T0);
  assert.throws(() => runRoutine(desk, routine.id, "Pablo", "2027-01-04", T0), /aberta/);
  walk(desk, [plan("copywriter"), TEXT, OK]);
  const task = order.tasks[0];
  decideDelivery(desk, { taskId: task.id, version: task.version, approved: true }, "Pablo", T0);
  switchRoutine(desk, routine.id, true);
  assert.equal(dueRoutines(desk, "2027-01-04", 1).length, 0);
  assert.equal(dueRoutines(desk, "2027-01-05", 2).length, 1);
  assert.throws(() => removeRoutine(desk, routine.id));
  saveRoutine(desk, { ...routine, text: "Traga dez ideias de conteúdo" }, T0);
  assert.equal(routine.on, false);
});

test("Rotina com falha repetida para uma vez, sem laço", () => {
  const desk = emptyDesk();
  const routine = saveRoutine(desk, { name: "Resumo diário", roleId: "pesquisa",
    text: "Resuma o material recebido", cadence: "diaria" }, T0);
  routine.checked = true;
  switchRoutine(desk, routine.id, true);
  for (let day = 1; day <= 3; day += 1) {
    const order = runRoutine(desk, routine.id, "Rotina", `2027-01-0${day}`, T0);
    walk(desk, [{ ok: false, error: "Sem cota." }]);
    const paused = recordRoutineOutcomes(desk);
    assert.equal(paused.length, day === 3 ? 1 : 0);
    assert.equal(recordRoutineOutcomes(desk).length, 0);
    cancelOrder(desk, order.id, "Pablo", T0);
  }
  assert.equal(routine.on, false);
  assert.match(routine.pausedReason, /3 falhas/);
});

test("Estado único: esperando acena, concluído não diz trabalhando", () => {
  const desk = emptyDesk();
  const task = ready(desk).tasks[0];
  const agent = () => agentStatuses(desk, T0).find((entry) => entry.roleId === "copywriter");
  assert.equal(agent().state, "precisa");
  assert.equal(agent().approvalId, task.id);
  decideDelivery(desk, { taskId: task.id, version: task.version, approved: true }, "Pablo", T0);
  assert.equal(agent().state, "concluido");
  assert.notEqual(agent().label, "Trabalhando");
  assert.equal(filterOfState("sem_sinal"), "aguardando");
});

test("Sessão externa cai para sem sinal e não aceita chave no título", () => {
  const desk = emptyDesk();
  reportSession(desk, "Claude Code", { session: "s1", title: "Ajustando tela", state: "construindo" }, T0);
  assert.equal(sessionStatuses(desk, T0)[0].state, "construindo");
  assert.equal(sessionStatuses(desk, T0 + 11 * 60_000)[0].state, "sem_sinal");
  assert.equal(sessionStatuses(desk, T0 + 25 * 3_600_000).length, 0);
  assert.throws(() => reportSession(desk, "Claude Code",
    { session: "s1", title: "senha: abcdef123", state: "construindo" }, T0));
});

test("Resumo e replay leem o passado sem mudar nada", () => {
  const desk = emptyDesk();
  ready(desk);
  const before = JSON.stringify(desk);
  assert.equal(summarySince(desk, "").waiting, 1);
  assert.equal(replayAt(desk.events, desk.events[0].at).get("copywriter"), "aguardando");
  assert.equal(JSON.stringify(desk), before);
});

test("Entrega: promessa, nome errado e campanha incompleta não passam", () => {
  assert.match(deliveryIssue("Com a gente o resultado garantido chega em 30 dias."), /promete/);
  assert.match(deliveryIssue(TEXT, "trafego"), /Objetivo.*Orçamento/);
  const full = agentRole("trafego").parts.map((part) => `${part}: definido`).join("\n");
  assert.equal(deliveryIssue(full, "trafego"), null);
});

test("Cópia: sem parte essencial ou com linha faltando não é boa", () => {
  const tables = Object.fromEntries(ESSENTIAL_TABLES.map((name) => [name, [{ id: 1 }]]));
  const expected = Object.fromEntries(ESSENTIAL_TABLES.map((name) => [name, 1]));
  const copy = { version: 1, at: "", tables };
  assert.equal(backupIssue(JSON.parse(JSON.stringify(copy)), expected), null);
  assert.ok(backupIssue({ ...copy, tables: { ...tables, leads: [] } }, expected));
  assert.ok(backupIssue({ ...copy, tables: { leads: [{}] } }, { leads: 1 }));
  assert.ok(backupIssue(null, expected));
});

test("Rotação guarda 7 dias e 4 semanas, e falha nunca apaga a última boa", () => {
  const run = (day, ok = true) => ({ at: new Date(T0 - day * 86_400_000).toISOString(),
    ok, file: ok ? `c${day}` : "", bytes: 1, tables: 1, rows: 1, note: "" });
  const runs = Array.from({ length: 40 }, (_, day) => run(day));
  const gone = backupsToDelete(runs);
  assert.ok(!gone.includes("c0") && !gone.includes("c6"));
  const kept = runs.length - gone.length;
  assert.ok(kept >= 7 && kept <= 11, String(kept));
  assert.deepEqual(backupsToDelete([run(0, false), ...runs.slice(1)]), []);
  assert.deepEqual(backupsToDelete([run(0)]), []);
});

test("Cópia baixada sai sem chave nem senha", () => {
  const safe = withoutSecrets({ nome: "Loja", portal_token: "abc", value: { encrypted: { iv: "x" } } });
  assert.equal(safe.nome, "Loja");
  assert.equal(safe.portal_token, "[protegido]");
  assert.doesNotMatch(JSON.stringify(safe), /abc|"x"/);
});

test("Aviso repetido agrupa e só toca de novo se voltar depois de resolvido", () => {
  const doc = emptyHealth();
  const finding = { key: "copia", title: "A cópia falhou", detail: "", href: "/monitor" };
  assert.equal(applyFindings(doc, [finding], "2027-01-01T00:00:00Z").length, 1);
  assert.equal(applyFindings(doc, [finding], "2027-01-02T00:00:00Z").length, 0);
  assert.equal(doc.incidents[0].count, 2);
  applyFindings(doc, [], "2027-01-03T00:00:00Z");
  assert.ok(doc.incidents[0].resolvedAt);
  assert.equal(applyFindings(doc, [finding], "2027-01-04T00:00:00Z").length, 1);
  assert.equal(doc.incidents.length, 1);
  assert.equal(errorArea("/clientes/1234-abc?x=1"), "clientes");
  assert.equal(errorArea("/api/leads/9"), "leads");
});

test("Vídeo: corta silêncio longo, mantém o curto e respeita início e fim", () => {
  const levels = [...Array(20).fill(0.3), ...Array(20).fill(0), ...Array(20).fill(0.3)];
  const parts = speechSegments(levels, 0.1, 0, 6);
  assert.equal(parts.length, 2);
  assert.ok(totalSeconds(parts) < 4.8 && totalSeconds(parts) > 4);
  assert.deepEqual(speechSegments(Array(10).fill(0), 0.1, 1, 5), [{ from: 1, to: 5 }]);
  const short = [...Array(10).fill(0.3), ...Array(3).fill(0), ...Array(10).fill(0.3)];
  assert.equal(speechSegments(short, 0.1, 0, 2.3).length, 1);
});

test("Vídeo: legenda cobre o tempo todo, movimento respeita nenhuma e corte não distorce", () => {
  const words = captionWords("Seu cliente avalia em um toque.", 6);
  assert.equal(words.length, 6);
  assert.ok(Math.abs(words.at(-1).to - 6) < 1e-9);
  assert.deepEqual(captionAt(words, words[4].from), { words: ["em", "um", "toque."].slice(0, 3), active: 1 });
  assert.equal(captionAt(words, 99), null);
  assert.deepEqual(entrance("nenhuma", 0), { alpha: 1, shift: 0, scale: 1 });
  assert.equal(entrance("marcante", 9).shift, 0);
  const crop = coverCrop(1920, 1080, 720, 1280);
  assert.ok(Math.abs(crop.width / crop.height - 720 / 1280) < 1e-9);
  assert.deepEqual(wrapLines("um dois tres", 7, (line) => line.length), ["um dois", "tres"]);
});

test("Nada é publicado, anunciado ou enviado pelas telas da fase 2", () => {
  for (const file of ["src/lib/server/director.ts", "src/components/modules/VideoEditorPanel.tsx",
    "src/app/api/diretor/route.ts"]) {
    assert.doesNotMatch(read(file), /graph\.facebook|whatsapp-auto\/send|social_posts/);
  }
});
