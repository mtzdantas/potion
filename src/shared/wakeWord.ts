const WAKE = /^[^\p{L}]*(?:ei|hei|hey|eh|é|e|oi|ai)[^\p{L}]*assistente(?!\p{L})[^\p{L}\p{N}]*/iu;
const SIGN_OFF = /^(.*?)(?<!\p{L})c[âa]mbio(?:[\s,.]+desligo)?[^\p{L}\p{N}]*$/isu;
/** Antes destas palavras "câmbio" é assunto ("a taxa de câmbio"), não encerramento. */
const CONNECTIVES =
  /(?:^|\s)(?:de|do|da|o|a|os|em|no|ao|e|ou|um|pelo|para|com|sem|sobre|este|esse|meu|seu)$/iu;

/** Devolve o que vem depois de "Ei, assistente", ou null se a fala não começa assim. */
export function afterWakeWord(text: string): string | null {
  const match = WAKE.exec(text);
  return match ? text.slice(match[0].length).trim() : null;
}

/** Separa o "câmbio" final, que encerra o modo de voz, do restante da fala. */
export function splitSignOff(text: string): { text: string; signOff: boolean } {
  const before = SIGN_OFF.exec(text)?.[1]?.trim();
  if (before === undefined || CONNECTIVES.test(before))
    return { text: text.trim(), signOff: false };
  return { text: before.replace(/[,;:\s]+$/u, ''), signOff: true };
}
