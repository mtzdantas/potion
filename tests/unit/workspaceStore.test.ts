import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceStore } from '../../src/main/workspace/workspaceStore';

let directory: string;
let file: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'potion-'));
  file = join(directory, 'workspace.json');
});

describe('WorkspaceStore', () => {
  it('cria o projeto com um terminal do Claude e recupera tudo do disco', () => {
    const store = new WorkspaceStore(file);
    const { projects, activeTerminalId } = store.addProject('/tmp/app');
    expect(projects[0]?.terminals).toMatchObject([{ kind: 'claude', name: 'Claude' }]);
    expect(activeTerminalId).toBe(projects[0]?.terminals[0]?.id);
    expect(new WorkspaceStore(file).snapshot).toEqual(store.snapshot);
  });

  it('não duplica pastas e numera nomes repetidos', () => {
    const store = new WorkspaceStore(file);
    store.addProject('/tmp/app');
    const [project] = store.addProject('/tmp/app').projects;
    const after = store.addTerminal(project!.id, 'claude');
    expect(after.projects).toHaveLength(1);
    expect(after.projects[0]?.terminals.map(({ name }) => name)).toEqual(['Claude', 'Claude 2']);
  });

  it('escolhe outro terminal ativo quando o atual é removido', () => {
    const store = new WorkspaceStore(file);
    const first = store.addProject('/tmp/a').activeTerminalId;
    const second = store.addProject('/tmp/b').projects[1]!;
    expect(store.removeProject(second.id).activeTerminalId).toBe(first);
    expect(store.removeTerminal(first!).activeTerminalId).toBeNull();
  });

  it('preserva uma cópia de um arquivo corrompido', () => {
    writeFileSync(file, '{quebrado');
    expect(new WorkspaceStore(file).snapshot.projects).toEqual([]);
    const backup = readdirSync(directory).find((name) => name.includes('corrompido'));
    expect(readFileSync(join(directory, backup!), 'utf8')).toBe('{quebrado');
  });
});
