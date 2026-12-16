import { mkdirSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import { closest } from '../../shared/matching';
import type { Project, TerminalKind } from '../../shared/types';
import { findFolder } from './folderFinder';
import type { WorkspaceStore } from './workspaceStore';

/** Ações de navegação pedidas por voz ou pelo próprio Claude. Nenhuma fecha ou apaga nada. */
export class WorkspaceCommands {
  readonly #store: WorkspaceStore;
  readonly #homeFolder: string;

  constructor(store: WorkspaceStore, homeFolder: string) {
    this.#store = store;
    this.#homeFolder = homeFolder;
  }

  /** Garante um Claude com quem falar mesmo antes de o usuário escolher uma pasta. */
  ensureTerminal(): void {
    if (this.#store.snapshot.activeTerminalId) return;
    mkdirSync(this.#homeFolder, { recursive: true });
    this.#store.addProject(this.#homeFolder, 'Início');
  }

  async openFolder(nameOrPath: string): Promise<string | null> {
    const path = isAbsolute(nameOrPath) ? nameOrPath : await findFolder(homedir(), nameOrPath);
    if (!path || !(await isFolder(path))) return null;
    this.#store.addProject(path);
    return path;
  }

  openTerminal(kind: TerminalKind, projectName?: string): string | null {
    const project = projectName
      ? closest(this.#store.snapshot.projects, projectName)
      : this.#activeProject();
    if (!project) return null;
    this.#store.addTerminal(project.id, kind);
    return project.name;
  }

  switchTerminal(target: string): string | null {
    const terminals = this.#terminals();
    const match = /^\d+$/.test(target)
      ? terminals[Number(target) - 1]
      : (closest(terminals, target) ??
        closest(
          terminals.map((terminal) => ({ ...terminal, name: terminal.label })),
          target,
        ));
    if (!match) return null;
    this.#store.activate(match.id);
    return match.label;
  }

  describe(): string {
    const active = this.#store.snapshot.activeTerminalId;
    return this.#terminals()
      .map(({ id, kind, label, path }, index) => {
        const marker = id === active ? ' (aberto)' : '';
        return `${index + 1}. ${label} [${kind}] em ${path}${marker}`;
      })
      .join('\n');
  }

  #terminals() {
    return this.#store.snapshot.projects.flatMap((project) =>
      project.terminals.map(({ id, kind, name }) => ({
        id,
        kind,
        name,
        label: `${project.name} / ${name}`,
        path: project.path,
      })),
    );
  }

  #activeProject(): Project | undefined {
    const { projects, activeTerminalId } = this.#store.snapshot;
    return projects.find(({ terminals }) => terminals.some(({ id }) => id === activeTerminalId));
  }
}

async function isFolder(path: string): Promise<boolean> {
  return stat(path).then(
    (entry) => entry.isDirectory(),
    () => false,
  );
}
