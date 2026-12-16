import { describe, expect, it } from 'vitest';
import type { Workspace } from '../../src/shared/types';
import { parseVoice } from '../../src/shared/voiceIntent';

const workspace: Workspace = {
  version: 1,
  voiceStandby: false,
  activeTerminalId: 'a1',
  projects: [
    {
      id: 'a',
      name: 'potion',
      path: '/a',
      terminals: [
        { id: 'a1', kind: 'claude', name: 'Claude' },
        { id: 'a2', kind: 'shell', name: 'Servidor' },
      ],
    },
    {
      id: 'b',
      name: 'Clínica',
      path: '/b',
      terminals: [{ id: 'b1', kind: 'claude', name: 'Claude' }],
    },
  ],
};

describe('parseVoice', () => {
  it.each([
    ['Próximo terminal.', 'a2'],
    ['Próximo.', 'a2'],
    ['Terminal anterior', 'b1'],
    ['Ir para o próximo terminal.', 'a2'],
    ['Termina o anterior.', 'b1'],
    ['Terminal 3', 'b1'],
    ['Abrir o terminal dois.', 'a2'],
    ['Abrir o terminal servidor.', 'a2'],
    ['Terminal Servidô', 'a2'],
    ['Ir para o projeto clinica.', 'b1'],
    ['Projeto Poti on', 'a1'],
  ])('%s abre %s', (text, terminalId) => {
    expect(parseVoice(text, workspace)).toMatchObject({ type: 'activate', terminalId });
  });

  it.each([
    'Crie uma função que valida o CPF.',
    'Abra o terminal e depois rode todos os testes do projeto.',
    'Próximo passo é refatorar o login.',
    'Projeto precisa de mais testes.',
    'Pare de usar var no código.',
    'Sim.',
  ])('%s vai para o Claude', (text) => {
    expect(parseVoice(text, workspace)).toEqual({ type: 'dictate', text });
  });

  it('interrompe, com ou sem nova instrução', () => {
    expect(parseVoice('Pare.', workspace)).toEqual({ type: 'interrupt', followUp: null });
    expect(parseVoice('Pare, mostre o plano.', workspace)).toEqual({
      type: 'interrupt',
      followUp: 'Pare, mostre o plano.',
    });
  });

  it('não fecha nada por voz', () => {
    expect(parseVoice('Fechar o terminal 2', workspace).type).toBe('refused');
  });

  it('avisa quando o destino não existe', () => {
    expect(parseVoice('Abrir terminal banana', workspace)).toEqual({
      type: 'notFound',
      name: 'banana',
    });
    expect(parseVoice('Terminal 9', workspace).type).toBe('notFound');
  });

  it.each([
    ['Novo terminal.', 'create'],
    ['Cancelar.', 'clearQueue'],
    ['Abra a pasta da clínica nova.', 'openFolder'],
    ['Abrir o projeto gestão.', 'openFolder'],
  ])('%s é %s', (text, type) => {
    expect(parseVoice(text, workspace).type).toBe(type);
  });

  it('"mensagem:" força o envio ao Claude', () => {
    expect(parseVoice('Mensagem: próximo terminal', workspace)).toEqual({
      type: 'dictate',
      text: 'próximo terminal',
    });
  });
});
