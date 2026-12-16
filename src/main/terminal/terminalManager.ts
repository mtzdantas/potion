import { homedir } from 'node:os';
import { spawn, type IPty } from 'node-pty';
import { LOGIN_TERMINAL_ID } from '../../shared/ipc';
import type { TerminalConfig, TerminalState, VoiceSendResult } from '../../shared/types';
import { ClaudeSession } from '../claude/claudeSession';
import { findClaude } from '../claude/cli';
import type { HookServer } from '../claude/hookServer';
import type { WorkspaceStore } from '../workspace/workspaceStore';
import { childEnvironment } from './environment';

const MAX_BACKLOG_CHARS = 400_000;
const DEFAULT_COLS = 100;
const DEFAULT_ROWS = 30;

interface RunningTerminal {
  pty: IPty;
  backlog: string;
  exited: boolean;
  claude: ClaudeSession | null;
}

interface ManagerOptions {
  store: WorkspaceStore;
  hooks: HookServer;
  onData: (terminalId: string, data: string) => void;
  onState: (state: TerminalState) => void;
  onLoginExit: () => void;
}

interface Launch {
  file: string;
  args: string[];
  cwd: string;
  claude: ClaudeSession | null;
}

/** Dono dos processos: inicia, encerra e encaminha teclado e voz por rotas separadas. */
export class TerminalManager {
  readonly #running = new Map<string, RunningTerminal>();
  readonly #options: ManagerOptions;

  constructor(options: ManagerOptions) {
    this.#options = options;
  }

  get states(): TerminalState[] {
    return [...this.#running.keys()].map((id) => this.#state(id));
  }

  start(id: string, cols: number, rows: number): string {
    const existing = this.#running.get(id);
    if (existing && !existing.exited) {
      existing.pty.resize(cols, rows);
      return existing.backlog;
    }
    this.#spawn(id, cols, rows);
    return '';
  }

  input(id: string, data: string): void {
    const terminal = this.#alive(id);
    if (!terminal) return;
    terminal.claude?.keyboardInput(data);
    terminal.pty.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    this.#alive(id)?.pty.resize(cols, rows);
  }

  /** Fala só chega a sessões do Claude; em um shell ela seria executada como comando. */
  sendVoice(id: string, text: string): VoiceSendResult {
    // Recém-criado por voz, o terminal pode ainda não ter sido aberto pela interface.
    const isNew = !this.#running.has(id);
    if (isNew && this.#options.store.findTerminal(id)?.terminal.kind === 'claude') {
      this.#spawn(id, DEFAULT_COLS, DEFAULT_ROWS);
    }
    return this.#alive(id)?.claude?.sendVoice(text) ?? 'rejected';
  }

  interrupt(id: string): boolean {
    return this.#alive(id)?.claude?.interrupt() ?? false;
  }

  clearQueue(id: string): void {
    this.#running.get(id)?.claude?.gate.clearQueue();
  }

  releaseHold(id: string): void {
    this.#alive(id)?.claude?.gate.release();
  }

  stop(id: string): void {
    const terminal = this.#running.get(id);
    if (!terminal) return;
    this.#running.delete(id);
    terminal.claude?.dispose();
    this.#options.hooks.unregister(id);
    if (!terminal.exited) terminal.pty.kill();
  }

  stopAll(): void {
    for (const id of [...this.#running.keys()]) this.stop(id);
  }

  #spawn(id: string, cols: number, rows: number): void {
    const { file, args, cwd, claude } = this.#launch(id);
    const pty = spawn(file, args, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env: { ...childEnvironment(), COLORTERM: 'truecolor' },
    });
    const terminal: RunningTerminal = { pty, claude, backlog: '', exited: false };
    this.#running.set(id, terminal);

    pty.onData((data) => {
      terminal.backlog = (terminal.backlog + data).slice(-MAX_BACKLOG_CHARS);
      if (this.#running.get(id) === terminal) this.#options.onData(id, data);
    });
    pty.onExit(() => {
      if (this.#running.get(id) !== terminal) return;
      terminal.exited = true;
      claude?.dispose();
      if (id === LOGIN_TERMINAL_ID) {
        this.stop(id);
        this.#options.onLoginExit();
        return;
      }
      if (claude?.status === 'starting' && args.includes('--resume')) {
        // A conversa salva não existe mais: recomeça em vez de falhar a cada abertura.
        this.#options.store.setSession(id, undefined);
        this.#spawn(id, pty.cols, pty.rows);
        return;
      }
      this.#emitState(id);
    });
    this.#emitState(id);
  }

  #launch(id: string): Launch {
    if (id === LOGIN_TERMINAL_ID) {
      return { file: this.#claudePath(), args: ['auth', 'login'], cwd: homedir(), claude: null };
    }
    const found = this.#options.store.findTerminal(id);
    if (!found) throw new Error('Terminal não encontrado');
    const { project, terminal } = found;
    if (terminal.kind === 'shell') {
      const file = process.env.SHELL ?? '/bin/bash';
      return { file, args: [], cwd: project.path, claude: null };
    }
    return this.#launchClaude(terminal, project.path);
  }

  #launchClaude(terminal: TerminalConfig, cwd: string): Launch {
    const { id, sessionId } = terminal;
    const claude = new ClaudeSession({
      write: (data) => this.#alive(id)?.pty.write(data),
      onChange: () => this.#emitState(id),
      onConversation: (conversation) => this.#options.store.setSession(id, conversation),
    });
    const { settings, mcpConfig } = this.#options.hooks.register(id, claude.handleHook);
    const args = ['--permission-mode', 'manual', '--settings', settings];
    args.push('--mcp-config', mcpConfig);
    if (sessionId) args.push('--resume', sessionId);
    return { file: this.#claudePath(), args, cwd, claude };
  }

  #claudePath(): string {
    const claude = findClaude();
    if (!claude) throw new Error('Claude Code não encontrado. Instale-o e tente de novo.');
    return claude;
  }

  #alive(id: string): RunningTerminal | null {
    const terminal = this.#running.get(id);
    return terminal && !terminal.exited ? terminal : null;
  }

  #state(id: string): TerminalState {
    const terminal = this.#running.get(id);
    if (!terminal || terminal.exited) return { id, status: 'exited', hold: null, queued: [] };
    const { claude } = terminal;
    if (!claude) return { id, status: 'running', hold: null, queued: [] };
    return { id, status: claude.status, ...claude.voiceState };
  }

  #emitState(id: string): void {
    if (this.#running.has(id)) this.#options.onState(this.#state(id));
  }
}
