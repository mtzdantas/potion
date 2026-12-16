import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import { useEffect, useRef } from 'react';
import { errorMessage } from '../state/errors';

const FONT = '"JetBrains Mono Variable", monospace';

const THEME = {
  background: '#130d1d',
  foreground: '#ece6f5',
  cursor: '#e07bff',
  cursorAccent: '#130d1d',
  selectionBackground: '#4b347a',
  black: '#2b2140',
  red: '#ff8095',
  green: '#6fe3b4',
  yellow: '#f6cd7a',
  blue: '#8fa8ff',
  magenta: '#d38bff',
  cyan: '#7fdcf0',
  white: '#d9d0e8',
  brightBlack: '#8d7fa8',
  brightRed: '#ffa3b1',
  brightGreen: '#97f0cb',
  brightYellow: '#ffdf9f',
  brightBlue: '#b3c3ff',
  brightMagenta: '#e7b3ff',
  brightCyan: '#a9ecfa',
  brightWhite: '#ffffff',
};

/** Ctrl+Shift+C e Ctrl+Shift+V, como nos terminais do Linux. */
function bindClipboard(terminal: Terminal): void {
  terminal.attachCustomKeyEventHandler((event) => {
    if (!event.ctrlKey || !event.shiftKey) return true;
    if (event.code !== 'KeyC' && event.code !== 'KeyV') return true;
    event.preventDefault();
    if (event.type === 'keydown') {
      if (event.code === 'KeyC') void navigator.clipboard.writeText(terminal.getSelection());
      else void navigator.clipboard.readText().then((text) => terminal.paste(text));
    }
    return false;
  });
}

export function TerminalView({ id, visible }: { id: string; visible: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const terminal = new Terminal({
      fontFamily: FONT,
      fontSize: 14,
      scrollback: 10_000,
      theme: THEME,
    });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.loadAddon(new WebLinksAddon());
    terminal.open(container);
    bindClipboard(terminal);
    fit.fit();
    terminalRef.current = terminal;

    // O que chegar antes da resposta do start já está incluído no backlog que ele devolve.
    let started = false;
    let disposed = false;
    const offData = window.potion.on('terminal:data', (terminalId, data) => {
      if (started && terminalId === id) terminal.write(data);
    });
    window.potion.invoke('terminal:start', id, terminal.cols, terminal.rows).then(
      (backlog) => {
        if (disposed) return;
        terminal.write(backlog);
        started = true;
      },
      (error: unknown) => {
        if (!disposed) terminal.write(`\r\n  ${errorMessage(error)}\r\n`);
      },
    );
    terminal.onData((data) => window.potion.send('terminal:input', id, data));
    terminal.onResize(({ cols, rows }) => window.potion.send('terminal:resize', id, cols, rows));

    const observer = new ResizeObserver(() => {
      // Oculto, o contêiner mede zero e encolheria o processo.
      if (container.offsetWidth > 0) fit.fit();
    });
    observer.observe(container);
    return () => {
      disposed = true;
      observer.disconnect();
      offData();
      terminal.dispose();
    };
  }, [id]);

  useEffect(() => {
    if (visible) terminalRef.current?.focus();
  }, [visible]);

  return <div ref={containerRef} className="terminal" hidden={!visible} data-terminal={id} />;
}
