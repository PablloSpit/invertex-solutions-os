import { makersPackageForName, type MakersPackageId } from "./makers.ts";

/** Fichas que a venda abre nas áreas do serviço contratado. */
export interface SaleFichas {
  fideliza: boolean;
  miniApp: boolean;
  smartLink: boolean;
  makers: MakersPackageId | null;
}

const plain = (value: string) => value.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Otimização Google, projeto, estoque e financeiro já nascem no
 * fechamento do contrato; aqui ficam só as áreas que faltavam.
 */
export function saleFichas(names: string[]): SaleFichas {
  const texts = names.map(plain);
  const has = (pattern: RegExp) => texts.some((text) => pattern.test(text));
  return {
    fideliza: has(/fideliza/),
    miniApp: has(/mini ?app/),
    smartLink: has(/link inteligente/),
    makers: names.map((name) => makersPackageForName(name)?.id)
      .find((id) => id != null) ?? null,
  };
}

/** Endereço da ficha: só letras, números e hífen simples. */
export function fichaSlug(name: string, suffix: string): string {
  const base = plain(name).replace(/[^a-z0-9]+/g, "-")
    .slice(0, 45).replace(/^-+|-+$/g, "") || "cliente";
  return `${base}-${plain(suffix).replace(/[^a-z0-9]+/g, "")}`;
}
