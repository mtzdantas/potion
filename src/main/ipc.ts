import { dialog, ipcMain, type BrowserWindow } from 'electron';
import { z } from 'zod';
import { LOGIN_TERMINAL_ID, type InvokeContract, type SendContract } from '../shared/ipc';
import { readAccountStatus } from './claude/cli';
import type { SpeechService } from './speech/speechService';
import type { TerminalManager } from './terminal/terminalManager';
import type { WorkspaceCommands } from './workspace/workspaceCommands';
import type { WorkspaceStore } from './workspace/workspaceStore';

interface Services {
  window: () => BrowserWindow | null;
  store: WorkspaceStore;
  commands: WorkspaceCommands;
  terminals: TerminalManager;
  speech: SpeechService;
}

const id = z.union([z.uuid(), z.literal(LOGIN_TERMINAL_ID)]);
const name = z.string().trim().min(1).max(60);
const size = z.number().int().min(1).max(1000);
const speech = z.string().max(10_000);

type Handler<K extends keyof InvokeContract> = (
  ...args: Parameters<InvokeContract[K]>
) => ReturnType<InvokeContract[K]> | Promise<ReturnType<InvokeContract[K]>>;

/** Registra o handler validando os argumentos: o renderer não é confiável por definição. */
function handle<K extends keyof InvokeContract>(
  channel: K,
  schema: z.ZodType<Parameters<InvokeContract[K]>>,
  handler: Handler<K>,
): void {
  ipcMain.handle(channel, (_event, ...args: unknown[]) => handler(...schema.parse(args)));
}

function listen<K extends keyof SendContract>(
  channel: K,
  schema: z.ZodType<Parameters<SendContract[K]>>,
  listener: SendContract[K],
): void {
  ipcMain.on(channel, (_event, ...args: unknown[]) => {
    const parsed = schema.safeParse(args);
    if (parsed.success) (listener as (...args: unknown[]) => void)(...parsed.data);
  });
}

export function registerIpc({
  window,
  store,
  commands,
  terminals,
  speech: speechService,
}: Services): void {
  handle('workspace:get', z.tuple([]), () => store.snapshot);
  handle('project:add', z.tuple([]), async () => {
    const parent = window();
    if (!parent) return store.snapshot;
    const { filePaths } = await dialog.showOpenDialog(parent, {
      title: 'Escolha a pasta do projeto',
      properties: ['openDirectory', 'createDirectory'],
    });
    return filePaths[0] ? store.addProject(filePaths[0]) : store.snapshot;
  });
  handle('project:rename', z.tuple([id, name]), (projectId, value) =>
    store.renameProject(projectId, value),
  );
  handle('project:remove', z.tuple([id]), (projectId) => {
    const project = store.snapshot.projects.find((item) => item.id === projectId);
    project?.terminals.forEach((terminal) => terminals.stop(terminal.id));
    return store.removeProject(projectId);
  });

  handle('terminal:create', z.tuple([id, z.enum(['claude', 'shell'])]), (projectId, kind) =>
    store.addTerminal(projectId, kind),
  );
  handle('terminal:rename', z.tuple([id, name]), (terminalId, value) =>
    store.renameTerminal(terminalId, value),
  );
  handle('terminal:remove', z.tuple([id]), (terminalId) => {
    terminals.stop(terminalId);
    return terminalId === LOGIN_TERMINAL_ID ? store.snapshot : store.removeTerminal(terminalId);
  });
  handle('terminal:activate', z.tuple([id]), (terminalId) => store.activate(terminalId));
  handle('terminal:start', z.tuple([id, size, size]), (terminalId, cols, rows) =>
    terminals.start(terminalId, cols, rows),
  );
  handle('terminal:states', z.tuple([]), () => terminals.states);
  listen('terminal:input', z.tuple([id, z.string()]), (terminalId, data) =>
    terminals.input(terminalId, data),
  );
  listen('terminal:resize', z.tuple([id, size, size]), (terminalId, cols, rows) =>
    terminals.resize(terminalId, cols, rows),
  );

  handle('account:status', z.tuple([]), readAccountStatus);

  handle('folder:open', z.tuple([z.string().min(1).max(500)]), (folder) =>
    commands.openFolder(folder),
  );

  const connected = async () => (await readAccountStatus()).state === 'connected';
  handle('voice:resume', z.tuple([]), async () => {
    if (store.snapshot.voiceStandby && (await connected())) speechService.waitForWakeWord();
  });
  handle('voice:start', z.tuple([]), async () => {
    if (!(await connected())) throw new Error('Conecte sua conta do Claude primeiro.');
    store.setVoiceStandby(true);
    speechService.activate();
  });
  handle('voice:standby', z.tuple([]), () => speechService.waitForWakeWord());
  handle('voice:stop', z.tuple([]), () => {
    store.setVoiceStandby(false);
    speechService.stop();
  });
  handle('voice:send', z.tuple([id, speech]), (terminalId, text) =>
    terminals.sendVoice(terminalId, text),
  );
  handle('voice:interrupt', z.tuple([id]), (terminalId) => terminals.interrupt(terminalId));
  handle('voice:clear-queue', z.tuple([id]), (terminalId) => terminals.clearQueue(terminalId));
  handle('voice:release', z.tuple([id]), (terminalId) => terminals.releaseHold(terminalId));
  listen('voice:audio', z.tuple([z.instanceof(Float32Array)]), (frame) =>
    speechService.pushAudio(frame),
  );
}
