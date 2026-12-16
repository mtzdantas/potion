import { useEffect, useRef } from 'react';
import { LOGIN_TERMINAL_ID } from '../../../shared/ipc';
import type { AccountStatus } from '../../../shared/types';
import { TerminalView } from './TerminalView';

const INSTALL_COMMAND = 'curl -fsSL https://claude.ai/install.sh | bash';

interface Props {
  account: AccountStatus;
  onClose: () => void;
  onRetry: () => void;
}

/** Login e instalação usam o Claude Code oficial; o app nunca vê senha nem token. */
export function AccountDialog({ account, onClose, onRetry }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    ref.current?.showModal();
    return () => void window.potion.invoke('terminal:remove', LOGIN_TERMINAL_ID);
  }, []);

  return (
    <dialog ref={ref} className="account-dialog" onClose={onClose}>
      {account.state === 'missing' ? (
        <>
          <h2>Instalar o Claude Code</h2>
          <p>O Potion usa o Claude Code oficial. Rode este comando em um terminal:</p>
          <code>{INSTALL_COMMAND}</code>
          <div className="button-row">
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(INSTALL_COMMAND)}
            >
              Copiar comando
            </button>
            <button type="button" className="primary" onClick={onRetry}>
              Já instalei
            </button>
          </div>
        </>
      ) : (
        <>
          <h2>Conectar conta do Claude</h2>
          <p>Conclua o login na página que abrir no navegador.</p>
          <div className="login-terminal">
            <TerminalView id={LOGIN_TERMINAL_ID} visible />
          </div>
          <div className="button-row">
            <button type="button" onClick={() => ref.current?.close()}>
              Cancelar
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
