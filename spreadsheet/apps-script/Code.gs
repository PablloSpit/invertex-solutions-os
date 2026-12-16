/**
 * InVertex Solutions OS — ponte de sincronização sistema → planilha CRM.
 *
 * Web App do Google Apps Script que executa COMO O DONO da planilha.
 * Existe porque a política da organização Google bloqueou criar chave de
 * service account (iam.disableServiceAccountKeyCreation); aqui nenhuma
 * chave é criada: o worker do sistema (Vercel, somente servidor) envia
 * POST JSON { secret, action, ... } e este script lê/escreve a CRM.
 *
 * Implantação (uma vez, na conta dona da planilha):
 *   1. script.google.com → Novo projeto → cole este arquivo como Code.gs.
 *   2. Troque SYNC_SECRET abaixo por um valor aleatório forte. O MESMO
 *      valor vai na env GOOGLE_APPS_SCRIPT_SECRET da Vercel. Nunca
 *      commite o valor real neste arquivo no repositório.
 *   3. Configurações do projeto → Propriedades do script → adicione
 *      CRM_SPREADSHEET_ID = ID da planilha CRM LEADS PROSPECT
 *      (trecho da URL do Google Sheets). É a ÚNICA planilha acessível.
 *   4. Implantar → Nova implantação → App da Web:
 *      - Executar como: Eu (dono da planilha)
 *      - Quem pode acessar: Qualquer pessoa
 *      (o acesso público só expõe a URL; sem o segredo, nada executa)
 *   5. Autorize os escopos pedidos e copie a URL /exec para a env
 *      GOOGLE_APPS_SCRIPT_URL da Vercel (Production e Preview).
 *   6. Ao alterar este código, implante uma NOVA VERSÃO da implantação
 *      existente para a URL /exec continuar a mesma.
 *
 * Segurança:
 *   - Segredo obrigatório e comparado sem vazamento de tempo útil;
 *     o placeholder abaixo é recusado até ser trocado.
 *   - Só a planilha do ID em CRM_SPREADSHEET_ID e só as 4 abas de leads.
 *   - Nenhuma ação apaga dados fora do move: deleteRow só remove a linha
 *     de origem depois que o worker já gravou o lead na aba de destino,
 *     e nunca a linha de cabeçalho. Não há ação de limpar aba/planilha.
 *   - Escritas serializadas com LockService (sem corrida entre jobs).
 */

var SYNC_SECRET = 'PREENCHER_NA_IMPLANTACAO_COM_VALOR_ALEATORIO_FORTE';

var ALLOWED_TABS = ['Leads Frios', 'Leads Quentes', 'Leads Mornos', 'Leads Bloqueados'];
var MAX_UPDATES = 200;
var MAX_ROW_COLUMNS = 100;
var MAX_CELL_LENGTH = 10000;

function doGet() {
  // Saúde mínima, sem dado nenhum. Toda operação real é POST com segredo.
  return jsonResponse_({ ok: true, service: 'invertex-crm-sync' });
}

function doPost(e) {
  try {
    var body = parseBody_(e);
    assertSecret_(body.secret);
    var action = String(body.action || '');
    var result;
    if (action === 'readTab') {
      result = readTab_(body.tab);
    } else if (action === 'updateCells' || action === 'appendRow' || action === 'deleteRow') {
      result = withWriteLock_(function () {
        if (action === 'updateCells') return updateCells_(body.updates);
        if (action === 'appendRow') return appendRow_(body.tab, body.row);
        return deleteRow_(body.tab, body.rowIndex);
      });
    } else {
      throw new Error('Ação desconhecida: ' + action);
    }
    return jsonResponse_({ ok: true, result: result });
  } catch (error) {
    return jsonResponse_({
      ok: false,
      error: error && error.message ? String(error.message) : 'Erro interno do Apps Script.',
    });
  }
}

/* ------------------------- ações ------------------------- */

function readTab_(tab) {
  var sheet = getAllowedSheet_(tab);
  var values = sheet.getDataRange().getDisplayValues();
  // Remove linhas finais totalmente vazias (payload menor, sem perder dado).
  while (values.length > 0 && values[values.length - 1].every(function (cell) { return cell === ''; })) {
    values.pop();
  }
  return { values: values };
}

function updateCells_(updates) {
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error('updateCells exige uma lista de atualizações.');
  }
  if (updates.length > MAX_UPDATES) {
    throw new Error('updateCells acima do limite de ' + MAX_UPDATES + ' células por chamada.');
  }
  updates.forEach(function (update) {
    var parsed = parseRange_(update && update.range);
    var values = sanitizeValues_(update && update.values);
    var sheet = getAllowedSheet_(parsed.tab);
    sheet
      .getRange(parsed.row, parsed.column, values.length, values[0].length)
      .setValues(values);
  });
  return { updated: updates.length };
}

function appendRow_(tab, row) {
  var sheet = getAllowedSheet_(tab);
  var clean = sanitizeRow_(row);
  sheet.appendRow(clean);
  return { appended: true, row: sheet.getLastRow() };
}

function deleteRow_(tab, rowIndex) {
  var sheet = getAllowedSheet_(tab);
  // rowIndex é zero-based (como no worker). Linha 0 = cabeçalho: intocável.
  if (typeof rowIndex !== 'number' || rowIndex % 1 !== 0 || rowIndex < 1) {
    throw new Error('deleteRow exige rowIndex inteiro >= 1 (cabeçalho nunca é removido).');
  }
  if (rowIndex + 1 > sheet.getLastRow()) {
    throw new Error('deleteRow fora da aba: linha ' + (rowIndex + 1) + ' não existe em "' + tab + '".');
  }
  sheet.deleteRow(rowIndex + 1);
  return { deleted: true };
}

/* ------------------------- proteções ------------------------- */

function parseBody_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw new Error('Corpo JSON ausente.');
  }
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (error) {
    throw new Error('Corpo não é JSON válido.');
  }
  if (!body || typeof body !== 'object') throw new Error('Corpo JSON inválido.');
  return body;
}

function assertSecret_(provided) {
  if (!SYNC_SECRET || SYNC_SECRET.indexOf('PREENCHER_NA_IMPLANTACAO') === 0) {
    throw new Error('SYNC_SECRET ainda é o placeholder: troque na implantação antes de usar.');
  }
  if (typeof provided !== 'string' || !constantTimeEquals_(provided, SYNC_SECRET)) {
    throw new Error('Segredo inválido.');
  }
}

function constantTimeEquals_(a, b) {
  var diff = a.length ^ b.length;
  var length = Math.max(a.length, b.length);
  for (var i = 0; i < length; i++) {
    diff |= (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
  }
  return diff === 0;
}

function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('CRM_SPREADSHEET_ID');
  if (!id) {
    throw new Error('Propriedade do script CRM_SPREADSHEET_ID não configurada.');
  }
  return SpreadsheetApp.openById(id);
}

function getAllowedSheet_(tab) {
  if (ALLOWED_TABS.indexOf(tab) === -1) {
    throw new Error('Aba não permitida: ' + String(tab));
  }
  var sheet = getSpreadsheet_().getSheetByName(tab);
  if (!sheet) throw new Error('Aba "' + tab + '" não encontrada na planilha CRM.');
  return sheet;
}

function withWriteLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** Aceita 'Leads Frios'!C5, 'Leads Frios'!C5:D6 ou Leads Frios!C5. */
function parseRange_(range) {
  if (typeof range !== 'string') throw new Error('Range inválido.');
  var match = range.match(/^(?:'([^']+)'|([^!]+))!([A-Z]+)([0-9]+)(?::[A-Z]+[0-9]+)?$/);
  if (!match) throw new Error('Range fora do formato esperado: ' + range);
  var tab = match[1] || match[2];
  var column = columnNumber_(match[3]);
  var row = parseInt(match[4], 10);
  if (row < 2) throw new Error('Linha de cabeçalho nunca é editada pela sincronização.');
  return { tab: tab, column: column, row: row };
}

function columnNumber_(letters) {
  var number = 0;
  for (var i = 0; i < letters.length; i++) {
    number = number * 26 + (letters.charCodeAt(i) - 64);
  }
  return number;
}

function sanitizeCell_(value) {
  if (value === null || value === undefined) return '';
  var text = String(value);
  if (text.length > MAX_CELL_LENGTH) {
    throw new Error('Célula acima do limite de ' + MAX_CELL_LENGTH + ' caracteres.');
  }
  // Texto começando com "=" viraria fórmula no setValues; força texto puro.
  if (text.charAt(0) === '=') return "'" + text;
  return text;
}

function sanitizeRow_(row) {
  if (!Array.isArray(row) || row.length === 0 || row.length > MAX_ROW_COLUMNS) {
    throw new Error('Linha inválida para appendRow.');
  }
  return row.map(sanitizeCell_);
}

function sanitizeValues_(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Valores inválidos em updateCells.');
  }
  return values.map(sanitizeRow_);
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
