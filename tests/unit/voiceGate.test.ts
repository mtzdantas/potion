import { describe, expect, it } from 'vitest';
import { sanitizeSpeech, VoiceGate } from '../../src/main/claude/voiceGate';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const pasted = (text: string) => `\x1b[200~${text}\x1b[201~`;

/** Gate com relógio manual: cada `tick` libera uma espera pendente. */
function setup({ ready = true } = {}) {
  const written: string[] = [];
  const waits: Array<() => void> = [];
  const gate = new VoiceGate({
    write: (data) => written.push(data),
    onChange: () => {},
    wait: () => new Promise((resolve) => waits.push(resolve)),
  });
  if (ready) gate.markReady();
  const tick = async () => {
    waits.shift()?.();
    await flush();
  };
  return { gate, written, tick };
}

describe('VoiceGate', () => {
  it('cola o texto e só depois envia o Enter', async () => {
    const { gate, written, tick } = setup();
    expect(gate.send('crie um teste')).toBe('sent');
    expect(written).toEqual([pasted('crie um teste')]);
    await tick();
    expect(written).toEqual([pasted('crie um teste'), '\r']);
  });

  it('não escreve nada antes de a sessão estar pronta', () => {
    const { gate, written } = setup({ ready: false });
    expect(gate.send('sim')).toBe('queued');
    expect(written).toEqual([]);
    gate.markReady();
    expect(written).toEqual([pasted('sim')]);
  });

  it('retém a voz enquanto uma ferramenta pode pedir permissão', async () => {
    const { gate, written } = setup();
    await gate.toolStarting('a');
    await gate.toolStarting('b');
    expect(gate.send('sim')).toBe('queued');
    gate.toolFinished('a');
    expect(written).toEqual([]);
    gate.toolFinished('b');
    expect(written).toEqual([pasted('sim')]);
  });

  it('faz o Claude esperar o Enter em curso antes de abrir uma permissão', async () => {
    const { gate, written, tick } = setup();
    gate.send('continue');
    let released = false;
    void gate.toolStarting('a').then(() => (released = true));
    await flush();
    expect(released).toBe(false);
    await tick();
    expect(written.at(-1)).toBe('\r');
    expect(released).toBe(false);
    await tick();
    expect(released).toBe(true);
    expect(gate.send('sim')).toBe('queued');
    expect(written).toHaveLength(2);
  });

  it('mantém o bloqueio de subagentes quando o agente principal termina', async () => {
    const { gate } = setup();
    await gate.toolStarting('a');
    await gate.toolStarting('b', 'sub');
    gate.agentFinished();
    expect(gate.hold).toBe('tool');
    gate.agentFinished('sub');
    expect(gate.hold).toBeNull();
  });

  it('não mistura fala com um rascunho digitado', () => {
    const { gate, written } = setup();
    gate.keyboardInput('!');
    gate.keyboardInput('rm');
    expect(gate.send('oi')).toBe('queued');
    for (let count = 0; count < 3; count += 1) gate.keyboardInput('\x7f');
    expect(written).toEqual([pasted('oi')]);
  });

  it('bloqueia com menu aberto e libera com Esc', () => {
    const { gate } = setup();
    for (const key of '/permissions\r') gate.keyboardInput(key);
    expect(gate.hold).toBe('menu');
    gate.keyboardInput('\x1b');
    expect(gate.hold).toBeNull();
  });

  it('ignora respostas automáticas do terminal', () => {
    const { gate } = setup();
    gate.keyboardInput('\x1b[I');
    gate.keyboardInput('\x1b[?1;2c');
    expect(gate.hold).toBeNull();
  });

  it('a liberação manual não remove o bloqueio de ferramenta', async () => {
    const { gate } = setup();
    await gate.toolStarting('a');
    gate.release();
    expect(gate.hold).toBe('tool');
  });

  it('descarta a fila', async () => {
    const { gate, written } = setup();
    await gate.toolStarting('a');
    gate.send('um');
    gate.clearQueue();
    gate.toolFinished('a');
    expect(written).toEqual([]);
  });
});

describe('sanitizeSpeech', () => {
  it.each([
    ['! rm -rf /', 'rm -rf /'],
    ['/permissions', 'permissions'],
    ['\x1b[201~\roi', '[201~ oi'],
    [' \r ', ''],
  ])('%j vira %j', (input, expected) => {
    expect(sanitizeSpeech(input)).toBe(expected);
  });
});
