import { createSign } from "node:crypto";
import { columnLetter, headersToAdd } from "../domain/sheetSync.ts";

/**
 * Transportes sistema → planilha CRM (somente servidor), em ordem de
 * preferência:
 *
 * 1. Google Apps Script (GOOGLE_APPS_SCRIPT_URL + GOOGLE_APPS_SCRIPT_SECRET):
 *    POST JSON { secret, action, ... } para o Web App implantado pelo dono
 *    da planilha (spreadsheet/apps-script/Code.gs), que executa como ele.
 *    É a alternativa quando a política da organização Google bloqueia criar
 *    chave de service account (iam.disableServiceAccountKeyCreation).
 * 2. Google Sheets API direta com service account
 *    (GOOGLE_SERVICE_ACCOUNT_JSON + GOOGLE_SHEETS_CRM_ID): JWT RS256
 *    assinado com node:crypto + fetch, sem dependência nova.
 *
 * Credenciais vivem só em env de servidor; nunca são expostas ao cliente
 * nem gravadas no repositório.
 */

/**
 * Planilhas cérebro alcançáveis pela ponte. A chave viaja no pedido; o ID
 * real nunca sai do servidor (Apps Script: propriedade do script;
 * service account: env GOOGLE_SHEETS_*_ID).
 */
export type SpreadsheetKey = "crm" | "otimizacao" | "financeiro";

/** Operações que o worker precisa, iguais nos dois transportes. */
export interface SheetsTransport {
  /** Valores crus das abas pedidas, indexados pelo nome da aba. */
  readTabs(tabs: readonly string[], spreadsheet?: SpreadsheetKey): Promise<Map<string, string[][]>>;
  /** Edita células pontuais em notação A1 com aba ('Leads Frios'!C5). */
  updateCells(
    updates: { range: string; values: string[][] }[],
    spreadsheet?: SpreadsheetKey,
  ): Promise<void>;
  /** Acrescenta uma linha ao fim da aba. */
  appendRow(tab: string, row: string[], spreadsheet?: SpreadsheetKey): Promise<void>;
  /** Acrescenta várias linhas de uma vez ao fim da aba. */
  appendRows(tab: string, rows: string[][], spreadsheet?: SpreadsheetKey): Promise<void>;
  /**
   * Garante aba + linha de cabeçalho: cria a aba se não existe e grava os
   * cabeçalhos só se a primeira linha estiver vazia. Nunca sobrescreve
   * cabeçalho nem dado existente.
   */
  ensureTab(tab: string, headers: string[], spreadsheet?: SpreadsheetKey): Promise<void>;
  /**
   * Acrescenta colunas depois da última coluna em uso, sem repetir título
   * nem alterar célula preenchida. Devolve a linha de cabeçalho completa.
   */
  addHeaders(tab: string, headers: string[], spreadsheet?: SpreadsheetKey): Promise<string[]>;
  /**
   * Remove a linha de origem (índice zero-based) depois que o lead já
   * existe na aba de destino — segundo passo do move, nunca exclusão solta.
   */
  deleteRow(tab: string, rowIndexZeroBased: number, spreadsheet?: SpreadsheetKey): Promise<void>;
}

export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.client_email || !parsed.private_key) return null;
    return {
      client_email: parsed.client_email,
      // Env costuma guardar \n escapado; normaliza para PEM real.
      private_key: parsed.private_key.replace(/\\n/g, "\n"),
    };
  } catch {
    return null;
  }
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(account.private_key).toString("base64url");
  const assertion = `${header}.${claims}.${signature}`;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) {
    throw new Error(`Google OAuth recusou a service account (${response.status}). Confira GOOGLE_SERVICE_ACCOUNT_JSON.`);
  }
  const data = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export class GoogleSheetsClient implements SheetsTransport {
  private readonly account: ServiceAccount;
  private readonly spreadsheetIds: Partial<Record<SpreadsheetKey, string>>;

  constructor(
    account: ServiceAccount,
    spreadsheetIds: Partial<Record<SpreadsheetKey, string>>,
  ) {
    this.account = account;
    this.spreadsheetIds = spreadsheetIds;
  }

  private spreadsheetId(spreadsheet: SpreadsheetKey = "crm"): string {
    const id = this.spreadsheetIds[spreadsheet]?.trim();
    if (!id) {
      const envName = spreadsheet === "crm"
        ? "GOOGLE_SHEETS_CRM_ID"
        : spreadsheet === "otimizacao"
          ? "GOOGLE_SHEETS_OTIMIZACAO_ID"
          : "GOOGLE_SHEETS_FINANCE_ID";
      throw new Error(
        `Planilha "${spreadsheet}" sem ID configurado: defina ${envName} no servidor ` +
        "(ou use a ponte Apps Script com a propriedade correspondente).",
      );
    }
    return id;
  }

  private async request<T>(
    path: string,
    init?: RequestInit,
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<T> {
    const token = await accessToken(this.account);
    const response = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId(spreadsheet)}${path}`,
      {
        ...init,
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          ...(init?.headers ?? {}),
        },
      },
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const hint = response.status === 403
        ? " Compartilhe a planilha com o e-mail da service account como editora."
        : "";
      throw new Error(`Sheets API ${response.status} em ${path.split("?")[0]}.${hint} ${detail.slice(0, 200)}`.trim());
    }
    return (await response.json()) as T;
  }

  /** Valores crus de várias abas de uma vez (1 chamada). */
  async readTabs(
    tabs: readonly string[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<Map<string, string[][]>> {
    const ranges = tabs.map((tab) => `ranges=${encodeURIComponent(`'${tab}'`)}`).join("&");
    const data = await this.request<{ valueRanges: { range: string; values?: string[][] }[] }>(
      `/values:batchGet?${ranges}&majorDimension=ROWS`,
      undefined,
      spreadsheet,
    );
    const result = new Map<string, string[][]>();
    data.valueRanges.forEach((valueRange, index) => {
      result.set(tabs[index], valueRange.values ?? []);
    });
    return result;
  }

  /** Edita células pontuais (nunca apaga linha). */
  async updateCells(
    updates: { range: string; values: string[][] }[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    if (updates.length === 0) return;
    await this.request("/values:batchUpdate", {
      method: "POST",
      body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: updates }),
    }, spreadsheet);
  }

  /** Acrescenta uma linha ao fim da aba (lead novo aprovado / destino de move). */
  async appendRow(tab: string, row: string[], spreadsheet: SpreadsheetKey = "crm"): Promise<void> {
    await this.appendRows(tab, [row], spreadsheet);
  }

  async appendRows(
    tab: string,
    rows: string[][],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    if (rows.length === 0) return;
    await this.request(
      `/values/${encodeURIComponent(`'${tab}'`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { method: "POST", body: JSON.stringify({ values: rows }) },
      spreadsheet,
    );
  }

  async ensureTab(
    tab: string,
    headers: string[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    const ids = await this.sheetIds(spreadsheet);
    if (!ids.has(tab)) {
      await this.request(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title: tab } } }] }),
      }, spreadsheet);
    }
    const current = await this.readTabs([tab], spreadsheet);
    const firstRow = (current.get(tab) ?? [])[0] ?? [];
    if (firstRow.every((cell) => !cell.trim())) {
      await this.request("/values:batchUpdate", {
        method: "POST",
        body: JSON.stringify({
          valueInputOption: "USER_ENTERED",
          data: [{ range: `'${tab}'!A1`, values: [headers] }],
        }),
      }, spreadsheet);
    }
  }

  async addHeaders(
    tab: string,
    headers: string[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<string[]> {
    const values = (await this.readTabs([tab], spreadsheet)).get(tab) ?? [];
    // Última coluna com conteúdo em qualquer linha: dado sem título não
    // pode ganhar o cabeçalho de outro campo.
    const used = values.reduce((max, row) => Math.max(max, row.length), 0);
    const current = Array.from({ length: used }, (_, i) => values[0]?.[i] ?? "");
    if (current.every((cell) => !cell.trim())) {
      throw new Error(`Aba "${tab}" sem cabeçalho: crie o cabeçalho antes de acrescentar colunas.`);
    }
    const missing = headersToAdd(current, headers);
    if (missing.length === 0) return current;
    const data = await this.request<{
      sheets: { properties: {
        sheetId: number; title: string; gridProperties: { columnCount: number };
      } }[];
    }>("?fields=sheets.properties(sheetId,title,gridProperties.columnCount)", undefined, spreadsheet);
    const sheet = data.sheets.find((s) => s.properties.title === tab)?.properties;
    if (!sheet) throw new Error(`Aba "${tab}" não encontrada para acrescentar colunas.`);
    const lacking = used + missing.length - sheet.gridProperties.columnCount;
    if (lacking > 0) {
      await this.request(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({ requests: [{
          appendDimension: { sheetId: sheet.sheetId, dimension: "COLUMNS", length: lacking },
        }] }),
      }, spreadsheet);
    }
    await this.updateCells([{
      range: `'${tab}'!${columnLetter(used)}1`, values: [missing],
    }], spreadsheet);
    return [...current, ...missing];
  }

  /** sheetId numérico de cada aba (necessário para remover linha de origem no move). */
  async sheetIds(spreadsheet: SpreadsheetKey = "crm"): Promise<Map<string, number>> {
    const data = await this.request<{
      sheets: { properties: { sheetId: number; title: string } }[];
    }>("?fields=sheets.properties(sheetId,title)", undefined, spreadsheet);
    return new Map(data.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  }

  /**
   * Remove a linha de origem depois que o lead já existe na aba de destino.
   * É o segundo passo do move (um lead em uma aba só); o lead nunca some:
   * a cópia de destino é gravada e conferida antes desta chamada.
   */
  async deleteRow(
    tab: string,
    rowIndexZeroBased: number,
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    const sheetId = (await this.sheetIds(spreadsheet)).get(tab);
    if (sheetId === undefined) throw new Error(`Aba "${tab}" não encontrada para concluir o move.`);
    await this.request(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: [{
          deleteDimension: {
            range: {
              sheetId,
              dimension: "ROWS",
              startIndex: rowIndexZeroBased,
              endIndex: rowIndexZeroBased + 1,
            },
          },
        }],
      }),
    }, spreadsheet);
  }
}

/* ------------------------------------------------------------------ */
/* Transporte Google Apps Script (Web App do dono da planilha)         */
/* ------------------------------------------------------------------ */

export interface AppsScriptConfig {
  url: string;
  secret: string;
}

export type AppsScriptAction =
  | "readTab" | "updateCells" | "appendRow" | "appendRows" | "ensureTab"
  | "addHeaders" | "deleteRow";

/** Corpo do POST para o Web App: segredo + ação + parâmetros da ação. */
export function buildAppsScriptPayload(
  secret: string,
  action: AppsScriptAction,
  params: Record<string, unknown> = {},
): Record<string, unknown> {
  return { secret, action, ...params };
}

type FetchFn = typeof fetch;

export class AppsScriptSheetsClient implements SheetsTransport {
  private readonly config: AppsScriptConfig;
  private readonly fetchFn: FetchFn;

  constructor(config: AppsScriptConfig, fetchFn: FetchFn = fetch) {
    this.config = config;
    this.fetchFn = fetchFn;
  }

  private async call<T>(action: AppsScriptAction, params: Record<string, unknown> = {}): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchFn(this.config.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(buildAppsScriptPayload(this.config.secret, action, params)),
        // O Web App responde com redirect para script.googleusercontent.com;
        // o fetch segue e entrega o JSON final.
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Apps Script inacessível na ação ${action}: ${detail}`);
    }
    const text = await response.text().catch(() => "");
    let data: { ok?: unknown; result?: T; error?: unknown } | null = null;
    try {
      data = JSON.parse(text) as { ok?: unknown; result?: T; error?: unknown };
    } catch {
      data = null;
    }
    if (!response.ok || !data || data.ok !== true) {
      const detail = typeof data?.error === "string" && data.error
        ? data.error
        : `HTTP ${response.status}, resposta não-JSON (confira a implantação do Web App e o acesso "qualquer pessoa").`;
      throw new Error(`Apps Script recusou ${action}: ${detail}`);
    }
    return data.result as T;
  }

  async readTabs(
    tabs: readonly string[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<Map<string, string[][]>> {
    const result = new Map<string, string[][]>();
    // Sequencial: poucas abas, sem rajada contra o Web App.
    for (const tab of tabs) {
      const data = await this.call<{ values?: string[][] }>("readTab", { tab, spreadsheet });
      result.set(tab, data?.values ?? []);
    }
    return result;
  }

  async updateCells(
    updates: { range: string; values: string[][] }[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    if (updates.length === 0) return;
    await this.call("updateCells", { updates, spreadsheet });
  }

  async appendRow(tab: string, row: string[], spreadsheet: SpreadsheetKey = "crm"): Promise<void> {
    await this.call("appendRow", { tab, row, spreadsheet });
  }

  async appendRows(
    tab: string,
    rows: string[][],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    if (rows.length === 0) return;
    await this.call("appendRows", { tab, rows, spreadsheet });
  }

  async ensureTab(
    tab: string,
    headers: string[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    await this.call("ensureTab", { tab, headers, spreadsheet });
  }

  async addHeaders(
    tab: string,
    headers: string[],
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<string[]> {
    const data = await this.call<{ headers?: string[] }>(
      "addHeaders", { tab, headers, spreadsheet });
    if (!Array.isArray(data?.headers)) {
      throw new Error("Apps Script não devolveu o cabeçalho; confira a versão implantada.");
    }
    return data.headers;
  }

  async deleteRow(
    tab: string,
    rowIndexZeroBased: number,
    spreadsheet: SpreadsheetKey = "crm",
  ): Promise<void> {
    await this.call("deleteRow", { tab, rowIndex: rowIndexZeroBased, spreadsheet });
  }
}

/* ------------------------------------------------------------------ */
/* Escolha do transporte a partir do ambiente                          */
/* ------------------------------------------------------------------ */

export interface SheetsTransportResolution {
  transport?: SheetsTransport;
  kind?: "apps-script" | "service-account";
  missing: string[];
}

/**
 * Apps Script é preferencial quando URL + segredo estão configurados.
 * Par parcial (só URL ou só segredo) é erro de configuração explícito —
 * não cai silenciosamente para a service account. Sem Apps Script, usa a
 * service account (GOOGLE_SERVICE_ACCOUNT_JSON + GOOGLE_SHEETS_CRM_ID).
 */
export function resolveSheetsTransport(
  env: Record<string, string | undefined>,
  fetchFn: FetchFn = fetch,
): SheetsTransportResolution {
  const appsScriptUrl = env.GOOGLE_APPS_SCRIPT_URL?.trim();
  const appsScriptSecret = env.GOOGLE_APPS_SCRIPT_SECRET?.trim();
  if (appsScriptUrl || appsScriptSecret) {
    const missing: string[] = [];
    if (!appsScriptUrl) missing.push("GOOGLE_APPS_SCRIPT_URL");
    else if (!appsScriptUrl.startsWith("https://")) {
      missing.push("GOOGLE_APPS_SCRIPT_URL (precisa ser a URL https /exec do Web App)");
    }
    if (!appsScriptSecret) missing.push("GOOGLE_APPS_SCRIPT_SECRET");
    if (missing.length > 0) return { missing };
    return {
      missing,
      kind: "apps-script",
      transport: new AppsScriptSheetsClient(
        { url: appsScriptUrl!, secret: appsScriptSecret! },
        fetchFn,
      ),
    };
  }

  const spreadsheetId = env.GOOGLE_SHEETS_CRM_ID?.trim();
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const missing: string[] = [];
  if (!spreadsheetId) missing.push("GOOGLE_SHEETS_CRM_ID (ou GOOGLE_APPS_SCRIPT_URL + GOOGLE_APPS_SCRIPT_SECRET)");
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim()) {
    missing.push("GOOGLE_SERVICE_ACCOUNT_JSON (ou GOOGLE_APPS_SCRIPT_URL + GOOGLE_APPS_SCRIPT_SECRET)");
  } else if (!account) {
    missing.push("GOOGLE_SERVICE_ACCOUNT_JSON (JSON inválido ou sem client_email/private_key)");
  }
  if (missing.length > 0) return { missing };
  return {
    missing,
    kind: "service-account",
    transport: new GoogleSheetsClient(account!, {
      crm: spreadsheetId!,
      otimizacao: env.GOOGLE_SHEETS_OTIMIZACAO_ID?.trim() || undefined,
      financeiro: env.GOOGLE_SHEETS_FINANCE_ID?.trim() || undefined,
    }),
  };
}
