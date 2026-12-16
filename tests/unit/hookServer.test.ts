import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { HookServer, type HookEvent } from '../../src/main/claude/hookServer';

interface Settings {
  hooks: Record<string, [{ hooks: [{ command: string }] }]>;
}

let server: HookServer;

beforeEach(async () => {
  // Espaço e apóstrofo no caminho: o comando passa por um shell.
  server = await HookServer.start(
    join(mkdtempSync(join(tmpdir(), "potion d'água ")), 'hooks'),
    (message) => Promise.resolve({ eco: message }),
  );
});
afterEach(() => server.close());

function commandFor(event: string, settingsPath: string): string {
  const settings = JSON.parse(readFileSync(settingsPath, 'utf8')) as Settings;
  return settings.hooks[event]![0].hooks[0].command;
}

function runHook(command: string, event: object): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn('sh', ['-c', command], { stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('exit', (code) => resolve({ code, output }));
    child.stdin.end(JSON.stringify(event));
  });
}

const event = { hook_event_name: 'PreToolUse', session_id: 's', tool_name: 'Bash' };

it('entrega o evento e devolve a decisão', async () => {
  const received: HookEvent[] = [];
  const { settings } = server.register('t1', (hook) => {
    received.push(hook);
    return Promise.resolve({ decisao: 'ask' });
  });
  const result = await runHook(commandFor('PreToolUse', settings), event);
  expect(result).toEqual({ code: 0, output: '{"decisao":"ask"}' });
  expect(received).toMatchObject([event]);
  expect(statSync(settings).mode & 0o777).toBe(0o600);
});

it('bloqueia a ferramenta se o app não puder avaliá-la', async () => {
  const { settings } = server.register('t1', () => Promise.reject(new Error('falha proposital')));
  expect((await runHook(commandFor('PreToolUse', settings), event)).code).toBe(2);
  expect((await runHook(commandFor('Stop', settings), event)).code).toBe(0);
});

it('recusa chamadas sem o token', () => {
  const { settings } = server.register('t1', () => Promise.resolve({}));
  const config = readFileSync(settings.replace('.json', '.curl'), 'utf8');
  const url = /url = "(.+)"/.exec(config)![1]!;
  const probe = `fetch(${JSON.stringify(url)}, { method: 'POST', body: '{}' }).then((r) => console.log(r.status))`;
  // Em outro processo, para não bloquear o servidor deste.
  const child = spawn(process.execPath, ['-e', probe]);
  return new Promise<void>((resolve) => {
    child.stdout.on('data', (chunk: Buffer) => {
      expect(chunk.toString().trim()).toBe('403');
      resolve();
    });
  });
});

it('encaminha mensagens MCP com o token do arquivo de configuração', async () => {
  const { mcpConfig } = server.register('t1', () => Promise.resolve({}));
  const { mcpServers } = JSON.parse(readFileSync(mcpConfig, 'utf8')) as {
    mcpServers: { potion: { url: string; headers: Record<string, string> } };
  };
  const { url, headers } = mcpServers.potion;
  const response = await fetch(url, { method: 'POST', headers, body: '{"a":1}' });
  expect(await response.json()).toEqual({ eco: { a: 1 } });
  expect((await fetch(url, { method: 'POST', body: '{}' })).status).toBe(403);
});

it('depende do curl, que precisa existir no sistema', () => {
  expect(execFileSync('curl', ['--version']).toString()).toContain('curl');
});
