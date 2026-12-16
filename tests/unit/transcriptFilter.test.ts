import { expect, it } from 'vitest';
import { cleanTranscript } from '../../src/main/speech/transcriptFilter';

it.each([
  [' Próximo terminal. ', 'Próximo terminal.'],
  ['[Música]', null],
  ['...', null],
  ['Legendas pela comunidade Amara.org', null],
  ['Obrigado por assistir!', null],
  ['Obrigado, agora rode os testes.', 'Obrigado, agora rode os testes.'],
])('%j vira %j', (raw, expected) => {
  expect(cleanTranscript(raw)).toBe(expected);
});
