import { createSign } from "node:crypto";

/**
 * Cliente mínimo da Google Sheets API com service account (somente servidor).
 * Sem dependência nova: JWT RS256 assinado com node:crypto + fetch.
 * A credencial vive em GOOGLE_SERVICE_ACCOUNT_JSON (env de servidor);
 * nunca é exposta ao cliente nem gravada no repositório.
 */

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

export class GoogleSheetsClient {
  constructor(
    private readonly account: ServiceAccount,
    private readonly spreadsheetId: string,
  ) {}

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = await accessToken(this.account);
    const response = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${this.spreadsheetId}${path}`,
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
  async readTabs(tabs: readonly string[]): Promise<Map<string, string[][]>> {
    const ranges = tabs.map((tab) => `ranges=${encodeURIComponent(`'${tab}'`)}`).join("&");
    const data = await this.request<{ valueRanges: { range: string; values?: string[][] }[] }>(
      `/values:batchGet?${ranges}&majorDimension=ROWS`,
    );
    const result = new Map<string, string[][]>();
    data.valueRanges.forEach((valueRange, index) => {
      result.set(tabs[index], valueRange.values ?? []);
    });
    return result;
  }

  /** Edita células pontuais (nunca apaga linha). */
  async updateCells(updates: { range: string; values: string[][] }[]): Promise<void> {
    if (updates.length === 0) return;
    await this.request("/values:batchUpdate", {
      method: "POST",
      body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: updates }),
    });
  }

  /** Acrescenta uma linha ao fim da aba (lead novo aprovado / destino de move). */
  async appendRow(tab: string, row: string[]): Promise<void> {
    await this.request(
      `/values/${encodeURIComponent(`'${tab}'`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { method: "POST", body: JSON.stringify({ values: [row] }) },
    );
  }

  /** sheetId numérico de cada aba (necessário para remover linha de origem no move). */
  async sheetIds(): Promise<Map<string, number>> {
    const data = await this.request<{
      sheets: { properties: { sheetId: number; title: string } }[];
    }>("?fields=sheets.properties(sheetId,title)");
    return new Map(data.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
  }

  /**
   * Remove a linha de origem depois que o lead já existe na aba de destino.
   * É o segundo passo do move (um lead em uma aba só); o lead nunca some:
   * a cópia de destino é gravada e conferida antes desta chamada.
   */
  async deleteRow(sheetId: number, rowIndexZeroBased: number): Promise<void> {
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
    });
  }
}
