/**
 * Moeda de exibição do Dashboard/Financeiro (26/12/2026): valores nascem em
 * BRL; a troca converte só a exibição com taxa configurável registrada pelo
 * usuário — sem fonte de câmbio ao vivo, nenhuma taxa é inventada. A tela
 * rotula a taxa usada. Padrões abaixo são ponto de partida editável, não
 * cotação do dia.
 */
export interface DisplayCurrency {
  code: string; label: string; symbol: string;
  /** Quantos BRL vale 1 unidade (editável na tela). */
  defaultRateBrl: number;
}
import { COUNTRIES } from "./countries.ts";

const MAIN_CURRENCIES: DisplayCurrency[] = [
  { code: "BRL", label: "Real", symbol: "R$", defaultRateBrl: 1 },
  { code: "USD", label: "Dólar", symbol: "US$", defaultRateBrl: 5.4 },
  { code: "EUR", label: "Euro", symbol: "€", defaultRateBrl: 6.3 },
  { code: "GBP", label: "Libra", symbol: "£", defaultRateBrl: 7.3 },
  { code: "ARS", label: "Peso argentino", symbol: "ARS", defaultRateBrl: 0.004 },
  { code: "MXN", label: "Peso mexicano", symbol: "MX$", defaultRateBrl: 0.3 },
  { code: "CAD", label: "Dólar canadense", symbol: "CA$", defaultRateBrl: 3.9 },
  { code: "AUD", label: "Dólar australiano", symbol: "A$", defaultRateBrl: 3.5 },
  { code: "CHF", label: "Franco suíço", symbol: "CHF", defaultRateBrl: 6.8 },
  { code: "JPY", label: "Iene", symbol: "¥", defaultRateBrl: 0.035 },
];
/**
 * TODAS as moedas dos 160+ países (correção de Pabllo): principais primeiro
 * com taxa padrão editável; demais entram com símbolo/formatação do país e
 * taxa registrada pelo usuário (padrão 1 = sem conversão até ele registrar,
 * rotulado na tela — câmbio nunca inventado).
 */
export const DISPLAY_CURRENCIES: DisplayCurrency[] = (() => {
  const byCode = new Map(MAIN_CURRENCIES.map((c) => [c.code, c]));
  for (const country of COUNTRIES) {
    if (byCode.has(country.currency)) continue;
    let symbol = country.currency;
    try {
      symbol = new Intl.NumberFormat("pt-BR", {
        style: "currency", currency: country.currency,
      }).formatToParts(0).find((x) => x.type === "currency")?.value ?? symbol;
    } catch { /* código como símbolo */ }
    byCode.set(country.currency, {
      code: country.currency,
      label: `${country.currency} · ${country.name}`,
      symbol,
      defaultRateBrl: 1,
    });
  }
  return [...byCode.values()];
})();
export const currencyByCode = (code?: string | null): DisplayCurrency =>
  DISPLAY_CURRENCIES.find((c) => c.code === code) ?? DISPLAY_CURRENCIES[0];

/** Converte BRL para a moeda de exibição pela taxa registrada. */
export function convertFromBrl(valueBrl: number, rateBrl: number): number {
  return rateBrl > 0 ? valueBrl / rateBrl : valueBrl;
}
export function formatMoney(
  valueBrl: number | null | undefined,
  currency: DisplayCurrency,
  rateBrl: number,
): string {
  const value = convertFromBrl(Number(valueBrl ?? 0), rateBrl);
  return value.toLocaleString("pt-BR", {
    style: "currency", currency: currency.code,
    maximumFractionDigits: currency.code === "JPY" ? 0 : 2,
  });
}
export const rateLabel = (currency: DisplayCurrency, rateBrl: number): string =>
  currency.code === "BRL"
    ? "Valores em real (moeda dos registros)."
    : `Convertido de real pela taxa registrada: 1 ${currency.code} = R$ ${rateBrl.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} (editável, não é cotação ao vivo).`;
