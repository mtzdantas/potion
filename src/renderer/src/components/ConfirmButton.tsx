import { useState, type ReactNode } from 'react';

interface Props {
  label: string;
  children: ReactNode;
  onConfirm: () => void;
}

/** Botão destrutivo: o primeiro clique arma, o segundo executa. */
export function ConfirmButton({ label, children, onConfirm }: Props) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className={armed ? 'icon-button armed' : 'icon-button'}
      aria-label={armed ? `Confirmar: ${label}` : label}
      title={armed ? 'Clique de novo para confirmar' : label}
      onBlur={() => setArmed(false)}
      onMouseLeave={() => setArmed(false)}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
    >
      {armed ? 'Fechar?' : children}
    </button>
  );
}
