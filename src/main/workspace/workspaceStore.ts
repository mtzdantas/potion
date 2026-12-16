import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { z } from 'zod';
import type { Project, TerminalConfig, TerminalKind, Workspace } from '../../shared/types';

const workspaceSchema = z.object({
  version: z.literal(1),
  activeTerminalId: z.string().nullable(),
  voiceStandby: z.boolean().default(false),
  projects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      path: z.string(),
      terminals: z.array(
        z.object({
          id: z.string(),
          kind: z.enum(['claude', 'shell']),
          name: z.string(),
          sessionId: z.string().optional(),
        }),
      ),
    }),
  ),
});

const emptyWorkspace = (): Workspace => ({
  version: 1,
  projects: [],
  activeTerminalId: null,
  voiceStandby: false,
});

const DEFAULT_NAMES: Record<TerminalKind, string> = { claude: 'Claude', shell: 'Shell' };

function uniqueName(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base;
  let suffix = 2;
  while (taken.includes(`${base} ${suffix}`)) suffix += 1;
  return `${base} ${suffix}`;
}

/** Fonte de verdade dos projetos e terminais, gravada em disco a cada mudança. */
export class WorkspaceStore {
  #workspace: Workspace;
  readonly #file: string;
  readonly #onChange: (workspace: Workspace) => void;

  constructor(file: string, onChange: (workspace: Workspace) => void = () => {}) {
    this.#file = file;
    this.#onChange = onChange;
    this.#workspace = this.#load();
  }

  get snapshot(): Workspace {
    return structuredClone(this.#workspace);
  }

  findTerminal(terminalId: string): { project: Project; terminal: TerminalConfig } | null {
    for (const project of this.#workspace.projects) {
      const terminal = project.terminals.find(({ id }) => id === terminalId);
      if (terminal) return { project, terminal };
    }
    return null;
  }

  /** Abre a pasta; se ela já for um projeto, volta a um terminal dele. */
  addProject(path: string, label = basename(path) || path): Workspace {
    const existing = this.#workspace.projects.find((project) => project.path === path);
    if (existing) {
      const [terminal] = existing.terminals;
      return terminal ? this.activate(terminal.id) : this.addTerminal(existing.id, 'claude');
    }
    const names = this.#workspace.projects.map(({ name }) => name);
    const project: Project = {
      id: randomUUID(),
      name: uniqueName(label, names),
      path,
      terminals: [],
    };
    this.#workspace.projects.push(project);
    return this.addTerminal(project.id, 'claude');
  }

  renameProject(projectId: string, name: string): Workspace {
    this.#project(projectId).name = name;
    return this.#commit();
  }

  removeProject(projectId: string): Workspace {
    const project = this.#project(projectId);
    this.#workspace.projects = this.#workspace.projects.filter((item) => item !== project);
    return this.#commit();
  }

  addTerminal(projectId: string, kind: TerminalKind): Workspace {
    const { terminals } = this.#project(projectId);
    const name = uniqueName(
      DEFAULT_NAMES[kind],
      terminals.map((terminal) => terminal.name),
    );
    const terminal: TerminalConfig = { id: randomUUID(), kind, name };
    terminals.push(terminal);
    this.#workspace.activeTerminalId = terminal.id;
    return this.#commit();
  }

  renameTerminal(terminalId: string, name: string): Workspace {
    this.#terminal(terminalId).terminal.name = name;
    return this.#commit();
  }

  removeTerminal(terminalId: string): Workspace {
    const { project, terminal } = this.#terminal(terminalId);
    project.terminals = project.terminals.filter((item) => item !== terminal);
    if (this.#workspace.activeTerminalId === terminalId) {
      this.#workspace.activeTerminalId = project.terminals.at(-1)?.id ?? null;
    }
    return this.#commit();
  }

  activate(terminalId: string): Workspace {
    this.#workspace.activeTerminalId = this.#terminal(terminalId).terminal.id;
    return this.#commit();
  }

  setVoiceStandby(enabled: boolean): void {
    if (this.#workspace.voiceStandby === enabled) return;
    this.#workspace.voiceStandby = enabled;
    this.#commit();
  }

  setSession(terminalId: string, sessionId: string | undefined): void {
    const found = this.findTerminal(terminalId);
    if (!found || found.terminal.sessionId === sessionId) return;
    found.terminal.sessionId = sessionId;
    this.#commit();
  }

  #project(projectId: string): Project {
    const project = this.#workspace.projects.find(({ id }) => id === projectId);
    if (!project) throw new Error('Projeto não encontrado');
    return project;
  }

  #terminal(terminalId: string) {
    const found = this.findTerminal(terminalId);
    if (!found) throw new Error('Terminal não encontrado');
    return found;
  }

  #commit(): Workspace {
    if (this.#workspace.activeTerminalId && !this.findTerminal(this.#workspace.activeTerminalId)) {
      this.#workspace.activeTerminalId =
        this.#workspace.projects.flatMap(({ terminals }) => terminals)[0]?.id ?? null;
    }
    mkdirSync(dirname(this.#file), { recursive: true });
    const temporary = `${this.#file}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.#workspace, null, 2), { mode: 0o600 });
    renameSync(temporary, this.#file);
    const snapshot = this.snapshot;
    this.#onChange(snapshot);
    return snapshot;
  }

  #load(): Workspace {
    if (!existsSync(this.#file)) return emptyWorkspace();
    try {
      return workspaceSchema.parse(JSON.parse(readFileSync(this.#file, 'utf8')));
    } catch (error) {
      const backup = `${this.#file}.corrompido-${Date.now()}`;
      console.error(`Workspace ilegível; cópia preservada em ${backup}`, error);
      renameSync(this.#file, backup);
      return emptyWorkspace();
    }
  }
}
