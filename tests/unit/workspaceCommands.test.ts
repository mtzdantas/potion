import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { handleMcp } from '../../src/main/claude/mcpServer';
import { findFolder } from '../../src/main/workspace/folderFinder';
import { WorkspaceCommands } from '../../src/main/workspace/workspaceCommands';
import { WorkspaceStore } from '../../src/main/workspace/workspaceStore';

let root: string;
let store: WorkspaceStore;
let commands: WorkspaceCommands;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'potion-'));
  for (const folder of [
    'Trabalho/clínica-facil',
    'Trabalho/loja',
    '.oculta',
    'node_modules/loja',
  ]) {
    mkdirSync(join(root, folder), { recursive: true });
  }
  store = new WorkspaceStore(join(root, 'workspace.json'));
  commands = new WorkspaceCommands(store, join(root, 'inicio'));
});

describe('findFolder', () => {
  it('acha pelo nome falado e ignora pastas de dependências', async () => {
    expect(await findFolder(root, 'clinica fácil')).toBe(join(root, 'Trabalho/clínica-facil'));
    expect(await findFolder(root, 'loja')).toBe(join(root, 'Trabalho/loja'));
    expect(await findFolder(root, 'oculta')).toBeNull();
  });
});

describe('WorkspaceCommands', () => {
  it('cria o terminal inicial uma única vez', () => {
    commands.ensureTerminal();
    commands.ensureTerminal();
    expect(store.snapshot.projects.map(({ name }) => name)).toEqual(['Início']);
  });

  it('reabre uma pasta já conhecida em vez de duplicá-la', async () => {
    await commands.openFolder(join(root, 'Trabalho/loja'));
    const loja = store.snapshot.activeTerminalId;
    commands.ensureTerminal();
    await commands.openFolder(join(root, 'Trabalho'));
    await commands.openFolder(join(root, 'Trabalho/loja'));
    expect(store.snapshot.activeTerminalId).toBe(loja);
    expect(await commands.openFolder(join(root, 'inexistente'))).toBeNull();
  });
});

describe('ferramentas MCP', () => {
  const call = async (name: string, input: object) => {
    const params = { name, arguments: input };
    const response = await handleMcp({ id: 1, method: 'tools/call', params }, commands);
    return (response as { result: { content: [{ text: string }]; isError: boolean } }).result;
  };

  it('abrem pastas e terminais e navegam', async () => {
    await call('open_folder', { folder: join(root, 'Trabalho/loja') });
    await call('open_terminal', { kind: 'shell' });
    expect((await call('switch_terminal', { target: '1' })).content[0].text).toBe(
      'Aberto: loja / Claude',
    );
    expect((await call('list_terminals', {})).content[0].text).toContain('2. loja / Shell [shell]');
  });

  it('relatam entrada inválida sem derrubar o servidor', async () => {
    expect((await call('open_folder', {})).isError).toBe(true);
    expect((await call('apagar_tudo', {})).isError).toBe(true);
    expect(await handleMcp({ method: 'notifications/initialized' }, commands)).toBeNull();
  });
});
