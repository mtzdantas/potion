import { join } from 'node:path';
import { app, BrowserWindow, shell } from 'electron';

export function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 480,
    title: 'Potion',
    backgroundColor: '#130d1d',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Com a janela minimizada o microfone precisa continuar enviando áudio.
      backgroundThrottling: false,
    },
  });

  if (!app.isPackaged) {
    window.setTitle('Potion (desenvolvimento)');
    window.on('page-title-updated', (event) => event.preventDefault());
  }

  const { webContents } = window;
  webContents.on('will-navigate', (event) => event.preventDefault());
  webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.session.setPermissionRequestHandler((contents, permission, allow, details) => {
    const audioOnly =
      permission === 'media' &&
      'mediaTypes' in details &&
      details.mediaTypes?.every((type) => type === 'audio') === true;
    const clipboard = permission === 'clipboard-read' || permission === 'clipboard-sanitized-write';
    allow(contents === webContents && (audioOnly || clipboard));
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  }
  return window;
}
