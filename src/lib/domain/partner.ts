/**
 * Nome de quem está na conta: os sócios aparecem como Pablo ou Matheus,
 * outra pessoa aparece com o próprio nome. Nunca "Equipe" quando a conta
 * tem nome.
 */
export type Partner = "Pablo" | "Matheus";

export function partnerFromAccount(
  ...values: (string | null | undefined)[]
): Partner | null {
  for (const value of values) {
    if (!value) continue;
    if (/math?eus/i.test(value)) return "Matheus";
    if (/pabl+o/i.test(value)) return "Pablo";
  }
  return null;
}

export const isGenericPersonName = (name?: string | null) =>
  !name?.trim() || /^equipe$/i.test(name.trim());

/** Nome na tela: o gravado, ou o da conta quando o gravado é genérico. */
export function personDisplayName(
  stored: string | null | undefined,
  ...account: (string | null | undefined)[]
): string {
  const partner = partnerFromAccount(stored, ...account);
  if (partner) return partner;
  const names = [stored, ...account].filter((value) => !isGenericPersonName(value));
  const named = names.find((value) => !value!.includes("@")) ?? names[0]?.split("@")[0];
  return named?.trim() || "Equipe";
}
