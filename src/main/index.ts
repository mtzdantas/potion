import { join } from 'node:path';
import { app, type BrowserWindow } from 'electron';
import type { EventContract } from '../shared/ipc';
import type { Workspace } from '../shared/types';
import { readAccountStatus } from './claude/cli';
import { handleMcp } from './claude/mcpServer';
import { HookServer } from './claude/hookServer';
import { registerIpc } from './ipc';
import { SpeechService } from './speech/speechService';
import { TerminalManager } from './terminal/terminalManager';
import { createWindow } from './window';
import { WorkspaceCommands } from './workspace/workspaceCommands';
import { WorkspaceStore } from './workspace/workspaceStore';

// Pasta própria em desenvolvimento: o Potion instalado pode hospedar os terminais em que o
// próprio Potion é desenvolvido, sem que um interfira no outro.
const productData = join(app.getPath('appData'), app.isPackaged ? 'Potion' : 'Potion Dev');
app.setPath('userData', process.env.POTION_USER_DATA ?? productData);

let window: BrowserWindow | null = null;

function broadcast<K extends keyof EventContract>(
  channel: K,
  ...args: Parameters<EventContract[K]>
): void {
  if (window && !window.isDestroyed()) window.webContents.send(channel, ...args);
}

const spokenNames = ({ projects }: Workspace) =>
  projects.flatMap(({ name, terminals }) => [name, ...terminals.map((item) => item.name)]);

async function bootstrap(): Promise<void> {
  await app.whenReady();
  const userData = app.getPath('userData');
  const speech = new SpeechService({
    // Compartilhada entre as versões, para baixar o modelo uma vez só.
    modelsDirectory: process.env.POTION_MODELS ?? join(app.getPath('appData'), 'Potion', 'models'),
    onStatus: (status) => broadcast('voice:status', status),
    onTranscript: (text) => broadcast('voice:transcript', text),
    onActivate: () => commands.ensureTerminal(),
  });
  const store = new WorkspaceStore(join(userData, 'workspace.json'), (workspace) => {
    broadcast('workspace:changed', workspace);
    speech.setNames(spokenNames(workspace));
  });
  speech.setNames(spokenNames(store.snapshot));
  const commands = new WorkspaceCommands(store, join(userData, 'inicio'));
  const hooks = await HookServer.start(join(userData, 'hooks'), (message) =>
    handleMcp(message, commands),
  );
  const terminals = new TerminalManager({
    store,
    hooks,
    onData: (id, data) => broadcast('terminal:data', id, data),
    onState: (state) => broadcast('terminal:state', state),
    onLoginExit: () =>
      void readAccountStatus().then((account) => broadcast('account:changed', account)),
  });

  registerIpc({ window: () => window, store, commands, terminals, speech });
  app.on('will-quit', () => {
    speech.stop();
    terminals.stopAll();
    hooks.close();
  });

  window = createWindow();
  window.on('closed', () => (window = null));
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  bootstrap().catch((error: unknown) => {
    console.error('Falha ao iniciar o Potion:', error);
    app.exit(1);
  });
} else {
  app.quit();
}
