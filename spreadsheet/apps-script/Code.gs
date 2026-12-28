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
 *   3. Configurações do projeto → Propriedades do script → adicione os
 *      IDs (trecho da URL do Google Sheets) das planilhas cérebro:
 *      CRM_SPREADSHEET_ID = CRM LEADS PROSPECT (leads + Contratos Fechados)
 *      OTIMIZACAO_SPREADSHEET_ID = CRM — OTIMIZACAO PERFIL DA EMPRESA
 *      FINANCEIRO_SPREADSHEET_ID = planilha do Dashboard Financeiro
 *      Só essas planilhas (e só as abas da lista) são acessíveis; ID que
 *      não estiver configurado recusa a ação daquela planilha.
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
 *   - Só as planilhas dos IDs nas propriedades e só as abas permitidas
 *     de cada uma (lista fechada abaixo). ensureTab cria aba/cabeçalho
 *     que falta, sem sobrescrever cabeçalho ou dado existente.
 *   - Nenhuma ação apaga dados fora do move: deleteRow só remove a linha
 *     de origem depois que o worker já gravou o lead na aba de destino,
 *     e nunca a linha de cabeçalho. Não há ação de limpar aba/planilha.
 *   - Escritas serializadas com LockService (sem corrida entre jobs).
 */

var SYNC_SECRET = 'PREENCHER_NA_IMPLANTACAO_COM_VALOR_ALEATORIO_FORTE';

var SPREADSHEETS = {
  crm: {
    property: 'CRM_SPREADSHEET_ID',
    tabs: ['Leads Frios', 'Leads Quentes', 'Leads Mornos', 'Leads Bloqueados',
      'Contratos Fechados', 'Dashboard_Financeiro', 'Metas e Listas'],
  },
  otimizacao: {
    property: 'OTIMIZACAO_SPREADSHEET_ID',
    tabs: ['DASHBOARD', 'LEADS', 'PROPOSTAS E VENDAS', 'CLIENTES', 'ONBOARDING',
      'ACESSO GOOGLE', 'AUDITORIA', 'CHECKLIST DE OTIMIZACAO',
      'METRICAS INICIAIS', 'FINANCEIRO', 'MENSAL RECORRENTE'],
  },
  financeiro: {
    property: 'FINANCEIRO_SPREADSHEET_ID',
    tabs: ['Pagamentos', 'Lancamentos', 'Projetos', 'Custos', 'Comissoes'],
  },
};
var MAX_UPDATES = 500;
var MAX_APPEND_ROWS = 200;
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
    var spreadsheet = String(body.spreadsheet || 'crm');
    if (action === 'readTab') {
      result = readTab_(spreadsheet, body.tab);
    } else if (action === 'updateCells' || action === 'appendRow' ||
        action === 'appendRows' || action === 'ensureTab' || action === 'addHeaders' ||
        action === 'deleteRow') {
      result = withWriteLock_(function () {
        if (action === 'updateCells') return updateCells_(spreadsheet, body.updates);
        if (action === 'appendRow') return appendRow_(spreadsheet, body.tab, body.row);
        if (action === 'appendRows') return appendRows_(spreadsheet, body.tab, body.rows);
        if (action === 'ensureTab') return ensureTab_(spreadsheet, body.tab, body.headers);
        if (action === 'addHeaders') return addHeaders_(spreadsheet, body.tab, body.headers);
        return deleteRow_(spreadsheet, body.tab, body.rowIndex);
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

function readTab_(spreadsheet, tab) {
  var sheet = getAllowedSheet_(spreadsheet, tab);
  var values = sheet.getDataRange().getDisplayValues();
  // Remove linhas finais totalmente vazias (payload menor, sem perder dado).
  while (values.length > 0 && values[values.length - 1].every(function (cell) { return cell === ''; })) {
    values.pop();
  }
  return { values: values };
}

function updateCells_(spreadsheet, updates) {
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error('updateCells exige uma lista de atualizações.');
  }
  if (updates.length > MAX_UPDATES) {
    throw new Error('updateCells acima do limite de ' + MAX_UPDATES + ' células por chamada.');
  }
  updates.forEach(function (update) {
    var parsed = parseRange_(update && update.range);
    var values = sanitizeValues_(update && update.values);
    var sheet = getAllowedSheet_(spreadsheet, parsed.tab);
    sheet
      .getRange(parsed.row, parsed.column, values.length, values[0].length)
      .setValues(values);
  });
  return { updated: updates.length };
}

function appendRow_(spreadsheet, tab, row) {
  return appendRows_(spreadsheet, tab, [row]);
}

function appendRows_(spreadsheet, tab, rows) {
  var sheet = getAllowedSheet_(spreadsheet, tab);
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_APPEND_ROWS) {
    throw new Error('appendRows exige de 1 a ' + MAX_APPEND_ROWS + ' linhas.');
  }
  var clean = rows.map(sanitizeRow_);
  var width = Math.max.apply(null, clean.map(function (row) { return row.length; }));
  clean = clean.map(function (row) {
    while (row.length < width) row.push('');
    return row;
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, clean.length, width).setValues(clean);
  return { appended: clean.length, row: sheet.getLastRow() };
}

/**
 * Garante aba + cabeçalho (planilha mestre nasce vazia): cria a aba se não
 * existe e grava os cabeçalhos só com a primeira linha vazia. Cabeçalho
 * existente nunca é sobrescrito.
 */
function ensureTab_(spreadsheet, tab, headers) {
  assertAllowedTab_(spreadsheet, tab);
  var cleanHeaders = sanitizeRow_(headers);
  var book = getSpreadsheet_(spreadsheet);
  var sheet = book.getSheetByName(tab);
  var created = false;
  if (!sheet) {
    sheet = book.insertSheet(tab);
    created = true;
  }
  var firstRow = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getDisplayValues()[0];
  var empty = firstRow.every(function (cell) { return cell === ''; });
  if (empty) {
    sheet.getRange(1, 1, 1, cleanHeaders.length).setValues([cleanHeaders]);
    sheet.setFrozenRows(1);
  }
  return { ensured: true, created: created, headersWritten: empty };
}

/**
 * Acrescenta colunas ao cabeçalho, sempre depois da última coluna com
 * conteúdo. Título que já existe não repete e nenhuma célula preenchida é
 * alterada. É a única ação que escreve na linha 1 de uma aba em uso.
 */
function addHeaders_(spreadsheet, tab, headers) {
  var sheet = getAllowedSheet_(spreadsheet, tab);
  var requested = sanitizeRow_(headers);
  var last = sheet.getLastColumn();
  var current = last > 0 ? sheet.getRange(1, 1, 1, last).getDisplayValues()[0] : [];
  if (current.every(function (cell) { return String(cell).trim() === ''; })) {
    throw new Error('Aba "' + tab + '" sem cabeçalho: use ensureTab antes de acrescentar colunas.');
  }
  var known = current.map(headerKey_);
  var missing = requested.filter(function (header) {
    var key = headerKey_(header);
    if (key === '' || known.indexOf(key) !== -1) return false;
    known.push(key);
    return true;
  });
  if (missing.length > 0) {
    var lacking = last + missing.length - sheet.getMaxColumns();
    if (lacking > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), lacking);
    sheet.getRange(1, last + 1, 1, missing.length).setValues([missing]);
  }
  return { headers: current.concat(missing), added: missing.length };
}

function headerKey_(header) {
  return String(header).trim().toLowerCase();
}

function deleteRow_(spreadsheet, tab, rowIndex) {
  var sheet = getAllowedSheet_(spreadsheet, tab);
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

function spreadsheetConfig_(spreadsheet) {
  var config = SPREADSHEETS[spreadsheet];
  if (!config) throw new Error('Planilha não permitida: ' + String(spreadsheet));
  return config;
}

function assertAllowedTab_(spreadsheet, tab) {
  if (spreadsheetConfig_(spreadsheet).tabs.indexOf(tab) === -1) {
    throw new Error('Aba não permitida na planilha ' + spreadsheet + ': ' + String(tab));
  }
}

function getSpreadsheet_(spreadsheet) {
  var property = spreadsheetConfig_(spreadsheet).property;
  var id = PropertiesService.getScriptProperties().getProperty(property);
  if (!id) {
    throw new Error('Propriedade do script ' + property + ' não configurada: ' +
      'adicione o ID da planilha ' + spreadsheet + ' nas propriedades e reimplante.');
  }
  return SpreadsheetApp.openById(id);
}

function getAllowedSheet_(spreadsheet, tab) {
  assertAllowedTab_(spreadsheet, tab);
  var sheet = getSpreadsheet_(spreadsheet).getSheetByName(tab);
  if (!sheet) {
    throw new Error('Aba "' + tab + '" não encontrada na planilha ' + spreadsheet +
      ' (o worker cria com ensureTab antes de escrever).');
  }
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


/* ------------------------- backup semanal (preparado) -------------------------
 * Depende de acesso do dono: rodar installWeeklyBackupTrigger() UMA vez no
 * editor do Apps Script (conta dona da planilha) e preencher as propriedades
 * BACKUP_FOLDER_ID (pasta no Drive) e BACKUP_EDITOR_EMAILS (e-mails de
 * Pablo e Matheus separados por vírgula). A cópia nasce privada e só esses
 * e-mails recebem acesso de editor. Nada é apagado.
 */
function createWeeklyBackup() {
  var props = PropertiesService.getScriptProperties();
  var crmId = props.getProperty('CRM_SPREADSHEET_ID');
  var folderId = props.getProperty('BACKUP_FOLDER_ID');
  var editors = String(props.getProperty('BACKUP_EDITOR_EMAILS') || '')
    .split(',').map(function (e) { return e.trim(); }).filter(Boolean);
  if (!crmId || !folderId) {
    throw new Error('Defina CRM_SPREADSHEET_ID e BACKUP_FOLDER_ID nas propriedades.');
  }
  var stamp = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  var copy = DriveApp.getFileById(crmId)
    .makeCopy('BACKUP CRM LEADS PROSPECT ' + stamp, DriveApp.getFolderById(folderId));
  copy.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  editors.forEach(function (email) { copy.addEditor(email); });
  return copy.getId();
}

function installWeeklyBackupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'createWeeklyBackup') {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  ScriptApp.newTrigger('createWeeklyBackup')
    .timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3)
    .inTimezone('America/Sao_Paulo').create();
}
