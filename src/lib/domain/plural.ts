/** "1 documento" / "2 documentos" — sem "(s)" na tela. */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Só a palavra flexionada, quando o número já está na frase. */
export function pluralWord(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}
