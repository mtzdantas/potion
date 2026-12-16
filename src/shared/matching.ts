/** Minúsculas, sem acentos nem pontuação, para comparar fala com nomes. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let row = 1; row <= a.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= b.length; column += 1) {
      const substitution = previous[column - 1]! + (a[row - 1] === b[column - 1] ? 0 : 1);
      current.push(Math.min(previous[column]! + 1, current[column - 1]! + 1, substitution));
    }
    previous = current;
  }
  return previous[b.length]!;
}

/** O primeiro item de nome mais parecido; a transcrição raramente acerta nomes próprios. */
export function closest<T extends { name: string }>(
  items: Iterable<T>,
  spoken: string,
  minSimilarity = 0.65,
): T | null {
  const target = normalize(spoken).replaceAll(' ', '');
  let best: T | null = null;
  let bestScore = 0;
  for (const item of items) {
    const name = normalize(item.name).replaceAll(' ', '');
    const length = Math.max(name.length, target.length);
    if (length === 0) continue;
    const score = 1 - editDistance(name, target) / length;
    if (score >= minSimilarity && score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}
