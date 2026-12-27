import assert from "node:assert/strict";
import test from "node:test";
import {
  AppsScriptSheetsClient,
  buildAppsScriptPayload,
  resolveSheetsTransport,
} from "../src/lib/server/googleSheets.ts";

// Segredo fictício de teste — nenhum valor real neste arquivo.
const FAKE_SECRET = "segredo-ficticio-de-teste";
const FAKE_URL = "https://script.google.com/macros/s/exemplo-ficticio/exec";
const FAKE_SERVICE_ACCOUNT = JSON.stringify({
  client_email: "sync@exemplo-ficticio.iam.gserviceaccount.com",
  private_key: "-----BEGIN " + "PRIVATE KEY-----\nficticia\n-----END " + "PRIVATE KEY-----\n",
});

function fakeFetch(handler) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return handler(calls[calls.length - 1]);
  };
  return { calls, fetchFn };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("payload do Apps Script: secret + action + parâmetros", () => {
  assert.deepEqual(
    buildAppsScriptPayload(FAKE_SECRET, "readTab", { tab: "Leads Frios" }),
    { secret: FAKE_SECRET, action: "readTab", tab: "Leads Frios" },
  );
  assert.deepEqual(
    buildAppsScriptPayload(FAKE_SECRET, "deleteRow", { tab: "Leads Frios", rowIndex: 7 }),
    { secret: FAKE_SECRET, action: "deleteRow", tab: "Leads Frios", rowIndex: 7 },
  );
});

test("Apps Script é preferencial quando URL + segredo estão configurados", () => {
  const resolved = resolveSheetsTransport({
    GOOGLE_APPS_SCRIPT_URL: FAKE_URL,
    GOOGLE_APPS_SCRIPT_SECRET: FAKE_SECRET,
    // Mesmo com service account presente, Apps Script vence.
    GOOGLE_SHEETS_CRM_ID: "id-ficticio",
    GOOGLE_SERVICE_ACCOUNT_JSON: FAKE_SERVICE_ACCOUNT,
  });
  assert.equal(resolved.kind, "apps-script");
  assert.deepEqual(resolved.missing, []);
  assert.ok(resolved.transport instanceof AppsScriptSheetsClient);
});

test("par parcial do Apps Script é erro explícito, sem fallback silencioso", () => {
  const onlyUrl = resolveSheetsTransport({
    GOOGLE_APPS_SCRIPT_URL: FAKE_URL,
    GOOGLE_SHEETS_CRM_ID: "id-ficticio",
    GOOGLE_SERVICE_ACCOUNT_JSON: FAKE_SERVICE_ACCOUNT,
  });
  assert.equal(onlyUrl.transport, undefined);
  assert.deepEqual(onlyUrl.missing, ["GOOGLE_APPS_SCRIPT_SECRET"]);

  const onlySecret = resolveSheetsTransport({ GOOGLE_APPS_SCRIPT_SECRET: FAKE_SECRET });
  assert.deepEqual(onlySecret.missing, ["GOOGLE_APPS_SCRIPT_URL"]);

  const httpUrl = resolveSheetsTransport({
    GOOGLE_APPS_SCRIPT_URL: "http://script.google.com/macros/s/exemplo/exec",
    GOOGLE_APPS_SCRIPT_SECRET: FAKE_SECRET,
  });
  assert.equal(httpUrl.transport, undefined);
  assert.match(httpUrl.missing[0], /https/);
});

test("sem Apps Script, cai para service account; sem nada, lista o que falta", () => {
  const serviceAccount = resolveSheetsTransport({
    GOOGLE_SHEETS_CRM_ID: "id-ficticio",
    GOOGLE_SERVICE_ACCOUNT_JSON: FAKE_SERVICE_ACCOUNT,
  });
  assert.equal(serviceAccount.kind, "service-account");
  assert.deepEqual(serviceAccount.missing, []);

  const none = resolveSheetsTransport({});
  assert.equal(none.transport, undefined);
  assert.equal(none.missing.length, 2);
  assert.match(none.missing.join(" "), /GOOGLE_APPS_SCRIPT_URL/);
});

test("cliente Apps Script: readTab por aba, updateCells, appendRow e deleteRow", async () => {
  // spreadsheet padrão = crm (compatível com a implantação existente).
  const { calls, fetchFn } = fakeFetch(({ body }) => {
    if (body.action === "readTab") {
      return jsonResponse({ ok: true, result: { values: [["ID do Lead"], [`lead-${body.tab}`]] } });
    }
    return jsonResponse({ ok: true, result: { done: true } });
  });
  const client = new AppsScriptSheetsClient({ url: FAKE_URL, secret: FAKE_SECRET }, fetchFn);

  const tabs = await client.readTabs(["Leads Frios", "Leads Quentes"]);
  assert.deepEqual(tabs.get("Leads Frios"), [["ID do Lead"], ["lead-Leads Frios"]]);
  assert.deepEqual(tabs.get("Leads Quentes"), [["ID do Lead"], ["lead-Leads Quentes"]]);

  await client.updateCells([{ range: "'Leads Frios'!K2", values: [["Aguardando resposta"]] }]);
  await client.appendRow("Leads Quentes", ["01/01/2027", "Empresa fictícia"]);
  await client.deleteRow("Leads Frios", 4);
  await client.updateCells([]); // vazio não chama o Web App

  assert.deepEqual(calls.map((c) => c.body.action), [
    "readTab", "readTab", "updateCells", "appendRow", "deleteRow",
  ]);
  assert.ok(calls.every((c) => c.url === FAKE_URL && c.body.secret === FAKE_SECRET));
  assert.deepEqual(calls[2].body.updates, [{ range: "'Leads Frios'!K2", values: [["Aguardando resposta"]] }]);
  assert.deepEqual(calls[3].body.row, ["01/01/2027", "Empresa fictícia"]);
  assert.equal(calls[4].body.rowIndex, 4);
  assert.ok(calls.every((c) => c.body.spreadsheet === "crm"));
});

test("cliente Apps Script: erro do script e resposta não-JSON viram erro claro", async () => {
  const refused = new AppsScriptSheetsClient(
    { url: FAKE_URL, secret: FAKE_SECRET },
    async () => jsonResponse({ ok: false, error: "Segredo inválido." }),
  );
  await assert.rejects(() => refused.readTabs(["Leads Frios"]), /Segredo inválido/);

  const html = new AppsScriptSheetsClient(
    { url: FAKE_URL, secret: FAKE_SECRET },
    async () => new Response("<html>login</html>", { status: 200 }),
  );
  await assert.rejects(() => html.appendRow("Leads Frios", ["x"]), /não-JSON/);
});

test("cliente Apps Script: planilha mestre/financeiro, ensureTab e appendRows", async () => {
  const { calls, fetchFn } = fakeFetch(({ body }) => {
    if (body.action === "readTab") {
      return jsonResponse({ ok: true, result: { values: [["ID do cliente"]] } });
    }
    return jsonResponse({ ok: true, result: { done: true } });
  });
  const client = new AppsScriptSheetsClient({ url: FAKE_URL, secret: FAKE_SECRET }, fetchFn);

  await client.ensureTab("CLIENTES", ["ID do cliente", "Empresa"], "otimizacao");
  await client.readTabs(["CLIENTES"], "otimizacao");
  await client.appendRows("CHECKLIST DE OTIMIZACAO", [["CL-0001", "Etapa 1"]], "otimizacao");
  await client.appendRows("Pagamentos", [], "financeiro"); // vazio não chama
  await client.updateCells(
    [{ range: "'Pagamentos'!A2", values: [["pag-1"]] }], "financeiro");

  assert.deepEqual(calls.map((c) => [c.body.action, c.body.spreadsheet]), [
    ["ensureTab", "otimizacao"],
    ["readTab", "otimizacao"],
    ["appendRows", "otimizacao"],
    ["updateCells", "financeiro"],
  ]);
  assert.deepEqual(calls[0].body.headers, ["ID do cliente", "Empresa"]);
  assert.deepEqual(calls[2].body.rows, [["CL-0001", "Etapa 1"]]);
});

import { readFileSync } from "node:fs";
import vm from "node:vm";
import { GoogleSheetsClient } from "../src/lib/server/googleSheets.ts";
import { headersToAdd } from "../src/lib/domain/sheetSync.ts";

/** Aba falsa com o mínimo da API do Apps Script usado pelo Code.gs. */
function runCodeGs(rows, maxColumns) {
  const grid = rows.map((row) => [...row]);
  let columns = maxColumns;
  const sheet = {
    getLastColumn: () => grid.reduce((max, row) => row.reduce(
      (m, cell, i) => (cell === "" ? m : Math.max(m, i + 1)), max), 0),
    getLastRow: () => grid.length,
    getMaxColumns: () => columns,
    insertColumnsAfter: (_after, count) => { columns += count; },
    getRange: (row, column, height, width) => {
      if (column + width - 1 > columns) throw new Error("fora da grade");
      return {
        getDisplayValues: () => Array.from({ length: height }, (_, r) =>
          Array.from({ length: width }, (_, c) => grid[row - 1 + r]?.[column - 1 + c] ?? "")),
        setValues: (values) => values.forEach((line, r) => line.forEach((cell, c) => {
          (grid[row - 1 + r] ??= [])[column - 1 + c] = cell;
        })),
      };
    },
  };
  const context = vm.createContext({
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => sheet }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "id-ficticio" }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => text }),
    },
  });
  const source = readFileSync(
    new URL("../spreadsheet/apps-script/Code.gs", import.meta.url), "utf8")
    .replace("PREENCHER_NA_IMPLANTACAO_COM_VALOR_ALEATORIO_FORTE", FAKE_SECRET);
  vm.runInContext(source, context);
  const post = (body) => JSON.parse(context.doPost({
    postData: { contents: JSON.stringify({ secret: FAKE_SECRET, ...body }) },
  }));
  return { grid, post };
}

test("Code.gs: addHeaders acrescenta no fim e preserva o que existe", () => {
  // Terceira coluna tem dado sem título: não pode ganhar título novo.
  const { grid, post } = runCodeGs([["ID do Lead", "Status", ""], ["L-1", "Frio", "solto"]], 3);
  const first = post({ action: "addHeaders", tab: "Leads Frios", headers: ["status", "Nota", "Decisor"] });
  assert.equal(first.ok, true, first.error);
  assert.deepEqual(first.result.headers, ["ID do Lead", "Status", "", "Nota", "Decisor"]);
  assert.deepEqual(grid[1], ["L-1", "Frio", "solto"]);
  // Repetir não duplica coluna.
  const again = post({ action: "addHeaders", tab: "Leads Frios", headers: ["Nota", "Decisor"] });
  assert.equal(again.result.added, 0);
  assert.deepEqual(grid[0], ["ID do Lead", "Status", "", "Nota", "Decisor"]);
});

test("Code.gs: updateCells continua recusando a linha 1", () => {
  const { grid, post } = runCodeGs([["ID do Lead"], ["L-1"]], 5);
  const refused = post({
    action: "updateCells", updates: [{ range: "'Leads Frios'!A1", values: [["x"]] }],
  });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /cabeçalho/);
  assert.equal(grid[0][0], "ID do Lead");
});

test("cliente Apps Script: addHeaders devolve o cabeçalho e acusa versão antiga", async () => {
  const { calls, fetchFn } = fakeFetch(() => jsonResponse({
    ok: true, result: { headers: ["ID do Lead", "Nota"], added: 1 },
  }));
  const client = new AppsScriptSheetsClient({ url: FAKE_URL, secret: FAKE_SECRET }, fetchFn);
  assert.deepEqual(await client.addHeaders("Leads Frios", ["Nota"]), ["ID do Lead", "Nota"]);
  assert.equal(calls[0].body.action, "addHeaders");

  const old = new AppsScriptSheetsClient(
    { url: FAKE_URL, secret: FAKE_SECRET }, async () => jsonResponse({ ok: true, result: {} }));
  await assert.rejects(() => old.addHeaders("Leads Frios", ["Nota"]), /versão implantada/);
});

test("Sheets API: addHeaders amplia a grade e escreve depois do último dado", async () => {
  const client = new GoogleSheetsClient({ client_email: "x", private_key: "y" }, { crm: "id" });
  const sent = [];
  client.readTabs = async () => new Map([["Leads Frios", [["ID do Lead"], ["L-1", "solto"]]]]);
  client.request = async (path, init) => {
    if (init) sent.push(JSON.parse(init.body));
    return { sheets: [{ properties: {
      sheetId: 7, title: "Leads Frios", gridProperties: { columnCount: 2 } } }] };
  };
  assert.deepEqual(await client.addHeaders("Leads Frios", ["Nota"]), ["ID do Lead", "", "Nota"]);
  assert.equal(sent[0].requests[0].appendDimension.length, 1);
  assert.deepEqual(sent[1].data, [{ range: "'Leads Frios'!C1", values: [["Nota"]] }]);
});

test("worker não edita a linha 1 por updateCells", () => {
  assert.deepEqual(headersToAdd(["País", ""], ["pais", "Nota", "Nota"]), ["Nota"]);
  const worker = readFileSync(new URL("../src/lib/server/syncWorker.ts", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /\}1`/);
  assert.equal(worker.match(/sheets\.addHeaders\(/g).length, 2);
});
