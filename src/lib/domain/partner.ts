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

/** Pessoa da conta logada: pelo vínculo ou, sem ele, pelo nome do sócio. */
export function personOfAccount<T extends { fullName: string; profileId: string | null }>(
  people: T[], account: { profileId: string | null; partner: Partner | null },
): T | undefined {
  return people.find((p) => p.profileId && p.profileId === account.profileId)
    ?? people.find((p) => !p.profileId && account.partner !== null
      && partnerFromAccount(p.fullName) === account.partner);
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
