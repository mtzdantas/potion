import { describe, expect, it } from 'vitest';
import { afterWakeWord, splitSignOff } from '../../src/shared/wakeWord';

describe('afterWakeWord', () => {
  it.each([
    ['Ei, assistente, próximo terminal.', 'próximo terminal.'],
    ['Ei assistente rode os testes', 'rode os testes'],
    ['E assistente.', ''],
  ])('%j ativa com %j', (heard, rest) => expect(afterWakeWord(heard)).toBe(rest));

  it.each([
    'A assistente social ligou hoje cedo.',
    'Ei, você viu o meu celular?',
    'Preciso contratar um assistente novo.',
    'Ei, assistentes.',
  ])('%j não ativa', (heard) => expect(afterWakeWord(heard)).toBeNull());
});

describe('splitSignOff', () => {
  it.each([
    ['Câmbio.', ''],
    ['Rode os testes, câmbio.', 'Rode os testes'],
    ['Rode os testes do projeto câmbio', 'Rode os testes do projeto'],
    ['Pode parar. Cambio, desligo!', 'Pode parar.'],
  ])('%j encerra com %j', (heard, text) => {
    expect(splitSignOff(heard)).toEqual({ text, signOff: true });
  });

  it.each(['Mostre a taxa de câmbio.', 'Câmbio é o nome da tabela.', 'Rode os testes.'])(
    '%j continua',
    (heard) => expect(splitSignOff(heard)).toEqual({ text: heard, signOff: false }),
  );
});
