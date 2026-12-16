/** Frases que o Whisper costuma inventar quando ouve só ruído. */
const HALLUCINATIONS = [
  /^legendas?\b.*\b(por|pela|comunidade|amara)\b.*$/i,
  /^(muito )?obrigad[oa] por assistir\W*$/i,
  /^(inscreva-se|se inscreva) no canal\W*$/i,
  /^tchau(,? tchau)*\W*$/i,
];

/** Devolve o texto limpo, ou null quando não há nada aproveitável. */
export function cleanTranscript(raw: string): string | null {
  const text = raw
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return null;
  return HALLUCINATIONS.some((pattern) => pattern.test(text)) ? null : text;
}
