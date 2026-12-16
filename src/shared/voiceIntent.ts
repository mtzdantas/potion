import type { Workspace } from './types';

export type VoiceIntent =
  | { type: 'activate'; terminalId: string; label: string }
  | { type: 'notFound'; name: string }
  | { type: 'create' }
  | { type: 'interrupt'; followUp: string | null }
  | { type: 'clearQueue' }
  | { type: 'stopVoice' }
  | { type: 'refused'; reason: string }
  | { type: 'dictate'; text: string };

const NUMBER_WORDS = [
  ['um', 'uma', 'primeiro', 'primeira'],
  ['dois', 'duas', 'segundo', 'segunda'],
  ['tres', 'terceiro', 'terceira'],
  ['quatro', 'quarto', 'quarta'],
  ['cinco', 'quinto', 'quinta'],
  ['seis', 'sexto', 'sexta'],
  ['sete', 'setimo', 'setima'],
  ['oito', 'oitavo', 'oitava'],
  ['nove', 'nono', 'nona'],
  ['dez', 'decimo', 'decima'],
];

const GO =
  '(?:abrir|abra|abre|ir|va|vai|mudar|mude|muda|trocar|troque|troca|selecionar|selecione|mostrar|mostre)';
/** Inclui as formas em que "terminal" costuma ser transcrito por engano. */
const TAB = '(?:termina[lr]?|aba)';
const MAX_NAME_WORDS = 4;
const MIN_SIMILARITY = 0.65;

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

/** O nome mais parecido com o que foi dito; a transcrição raramente acerta nomes próprios. */
function closest<T extends { name: string }>(items: T[], spoken: string): T | null {
  let best: T | null = null;
  let bestScore = MIN_SIMILARITY;
  const target = spoken.replaceAll(' ', '');
  for (const item of items) {
    const name = normalize(item.name).replaceAll(' ', '');
    const length = Math.max(name.length, target.length);
    const score = length === 0 ? 0 : 1 - editDistance(name, target) / length;
    if (score > bestScore || (score === 1 && best === null)) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

function parseNumber(spoken: string): number | null {
  const word = spoken.replace(/^numero /, '');
  if (/^\d+$/.test(word)) return Number(word);
  const index = NUMBER_WORDS.findIndex((words) => words.includes(word));
  return index === -1 ? null : index + 1;
}

/**
 * Separa comandos do app de mensagens para o Claude. Um comando precisa ocupar a fala
 * inteira; na dúvida, o texto é tratado como mensagem.
 */
export function parseVoice(text: string, workspace: Workspace): VoiceIntent {
  const spoken = normalize(text);
  const all = workspace.projects.flatMap((project) =>
    project.terminals.map((terminal) => ({
      id: terminal.id,
      name: terminal.name,
      label: `${project.name} / ${terminal.name}`,
      projectId: project.id,
    })),
  );
  const current = all.findIndex(({ id }) => id === workspace.activeTerminalId);
  const activate = (
    terminal: (typeof all)[number] | null | undefined,
    name: string,
  ): VoiceIntent =>
    terminal
      ? { type: 'activate', terminalId: terminal.id, label: terminal.label }
      : { type: 'notFound', name };

  const forced = /^\s*(?:mensagem|escreva)\s*[:,]\s*(.+)$/isu.exec(text);
  if (forced) return { type: 'dictate', text: forced[1]! };

  const stop =
    /^\s*(?:pare|para|parar|interrompa|interromper)\s*(?:[.!]*\s*$|[,.!;:]\s*(.+)$)/isu.exec(text);
  if (stop) return { type: 'interrupt', followUp: stop[1] ? text.trim() : null };

  if (/^(desligar|desligue|desativar|desative) (a )?voz$|^parar de ouvir$/.test(spoken)) {
    return { type: 'stopVoice' };
  }
  if (/^(cancelar|cancele|cancela)( a)?( mensagem| fila)?$/.test(spoken)) {
    return { type: 'clearQueue' };
  }
  if (
    new RegExp(
      `^(fechar|feche|remover|remova|excluir|exclua) (o |a |este |esta )?(${TAB}|projeto)\\b.{0,30}$`,
    ).test(spoken)
  ) {
    return { type: 'refused', reason: 'Fechar ou remover só é possível com um clique.' };
  }
  if (new RegExp(`^(?:(?:abrir|abra|criar|crie) )?(?:um |uma )?nov[oa] ${TAB}$`).test(spoken)) {
    return { type: 'create' };
  }

  const step = new RegExp(
    `^(?:${GO} )?(?:para )?(?:o |a )?(?:(proxim[oa])|(anterior))$|^(?:${GO} )?(?:para )?(?:o |a )?(?:(proxim[oa]) ${TAB}|${TAB} (?:(?:com )?[oa] )?(?:(seguinte)|anterior))$`,
  ).exec(spoken);
  if (step) {
    if (all.length === 0) return { type: 'notFound', name: 'terminal' };
    const forward = Boolean(step[1] ?? step[3] ?? step[4]);
    const origin = current === -1 && !forward ? 0 : current;
    return activate(all[(origin + (forward ? 1 : -1) + all.length) % all.length], 'terminal');
  }

  const target = new RegExp(`^(?:${GO} )?(?:para )?(?:o |a )?(?:(${TAB})|projeto) (.+)$`).exec(
    spoken,
  );
  const name = target?.[2];
  if (target && name && name.split(' ').length <= MAX_NAME_WORDS) {
    const explicit = new RegExp(`^${GO} `).test(spoken);
    if (target[1]) {
      const currentProject = all[current]?.projectId;
      const nearby = all.filter(({ projectId }) => projectId === currentProject);
      // Nome igual em vários projetos: vale o do projeto atual. Números seguem a sidebar.
      const number = parseNumber(name);
      const match =
        number === null ? (closest(nearby, name) ?? closest(all, name)) : all[number - 1];
      if (match || explicit || number !== null) return activate(match, name);
    } else {
      const project = closest(workspace.projects, name);
      if (project || explicit) {
        return activate(
          all.find(({ projectId }) => projectId === project?.id),
          name,
        );
      }
    }
  }

  return { type: 'dictate', text: text.trim() };
}
