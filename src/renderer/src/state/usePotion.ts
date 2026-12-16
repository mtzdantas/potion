import { useCallback, useEffect, useState } from 'react';
import type { AccountStatus, TerminalState, Workspace } from '../../../shared/types';

/** Espelha no React o estado que vive no processo principal. */
export function usePotion() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [states, setStates] = useState<Record<string, TerminalState>>({});
  const [account, setAccount] = useState<AccountStatus | null>(null);

  const refreshAccount = useCallback(async () => {
    setAccount(null);
    setAccount(await window.potion.invoke('account:status'));
  }, []);

  useEffect(() => {
    const subscriptions = [
      window.potion.on('workspace:changed', setWorkspace),
      window.potion.on('terminal:state', (state) =>
        setStates((current) => ({ ...current, [state.id]: state })),
      ),
      window.potion.on('account:changed', setAccount),
    ];
    void window.potion.invoke('workspace:get').then(setWorkspace);
    void window.potion
      .invoke('terminal:states')
      .then((list) => setStates(Object.fromEntries(list.map((state) => [state.id, state]))));
    void window.potion.invoke('account:status').then(setAccount);
    return () => subscriptions.forEach((unsubscribe) => unsubscribe());
  }, []);

  return { workspace, states, account, refreshAccount };
}
