import { useCallback, useEffect, useState } from 'react';
import type { Workspace } from '../../shared/types';
import { AccountDialog } from './components/AccountDialog';
import { Mist } from './components/Mist';
import { Sidebar } from './components/Sidebar';
import { TerminalView } from './components/TerminalView';
import { VoiceBar } from './components/VoiceBar';
import { Welcome } from './components/Welcome';
import { errorMessage } from './state/errors';
import { usePotion } from './state/usePotion';
import { useVoice } from './voice/useVoice';

function neighbor(workspace: Workspace, step: 1 | -1): string | undefined {
  const ids = workspace.projects.flatMap(({ terminals }) => terminals.map(({ id }) => id));
  const index = ids.indexOf(workspace.activeTerminalId ?? '');
  return ids[(index + step + ids.length) % ids.length];
}

export function App() {
  const { workspace, states, account, refreshAccount } = usePotion();
  const voice = useVoice();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [restarts, setRestarts] = useState<Record<string, number>>({});
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeId = workspace?.activeTerminalId ?? null;
  // Cada terminal só inicia quando é aberto pela primeira vez; depois permanece montado.
  if (activeId && !opened.has(activeId)) setOpened(new Set([...opened, activeId]));

  const run = useCallback((action: Promise<unknown>) => {
    setError(null);
    action.catch((reason: unknown) => setError(errorMessage(reason)));
  }, []);

  const { toggle, microphoneOpen } = voice;
  const canUseVoice = microphoneOpen || account?.state === 'connected';
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !workspace) return;
      if (event.shiftKey && event.code === 'Space') {
        if (canUseVoice && !event.repeat) void toggle();
      } else if (event.key === 'PageDown' || event.key === 'PageUp') {
        const target = neighbor(workspace, event.key === 'PageDown' ? 1 : -1);
        if (target) run(window.potion.invoke('terminal:activate', target));
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    // Fase de captura: o atalho precisa chegar antes do terminal.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [workspace, toggle, canUseVoice, run]);

  if (!workspace) return null;
  const terminals = workspace.projects.flatMap((project) => project.terminals);
  const activeState = activeId ? states[activeId] : undefined;

  return (
    <div className="app">
      <Mist />
      <Sidebar
        workspace={workspace}
        states={states}
        account={account}
        run={run}
        onAccount={() => setConnecting(true)}
      />
      <main>
        {error && (
          <p className="error" role="alert">
            {error}
            <button type="button" onClick={() => setError(null)}>
              Fechar
            </button>
          </p>
        )}
        <div className="terminals">
          {terminals
            .filter(({ id }) => opened.has(id))
            .map(({ id }) => (
              <TerminalView key={`${id}-${restarts[id] ?? 0}`} id={id} visible={id === activeId} />
            ))}
          {terminals.length === 0 && (
            <Welcome onAddProject={() => run(window.potion.invoke('project:add'))} />
          )}
        </div>
        {activeId && activeState?.status === 'exited' && (
          <div className="exited">
            <p>Este terminal foi encerrado.</p>
            <button
              type="button"
              className="primary"
              onClick={() =>
                setRestarts((current) => ({ ...current, [activeId]: (current[activeId] ?? 0) + 1 }))
              }
            >
              Reiniciar
            </button>
          </div>
        )}
        <VoiceBar account={account} terminal={activeState} voice={voice} />
      </main>
      {connecting && account && account.state !== 'connected' && (
        <AccountDialog
          account={account}
          onClose={() => setConnecting(false)}
          onRetry={() => void refreshAccount()}
        />
      )}
    </div>
  );
}
