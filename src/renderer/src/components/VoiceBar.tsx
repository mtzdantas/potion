import { useEffect, useRef } from 'react';
import type { AccountStatus, HoldReason, TerminalState, VoiceStatus } from '../../../shared/types';
import type { Voice } from '../voice/useVoice';
import { Flask, liquidTransform } from './Flask';

const HOLD_LABELS: Record<HoldReason, string> = {
  starting: 'o Claude está iniciando ou pedindo, no terminal, que você confie na pasta',
  tool: 'o Claude está executando uma ação',
  dialog: 'há uma pergunta aberta no terminal',
  draft: 'há um texto digitado no prompt',
  menu: 'há um menu aberto no terminal',
};

const RESTING_LEVEL = 0.5;

function describe(status: VoiceStatus): string {
  switch (status.state) {
    case 'off':
      return 'Voz desligada';
    case 'loading':
      return status.percent > 0 && status.percent < 100
        ? `Baixando o modelo de voz, ${status.percent}%`
        : 'Preparando o modelo de voz';
    case 'standby':
      return 'Em espera';
    case 'listening':
      return 'Ouvindo';
    case 'speaking':
      return 'Captando sua fala';
    case 'transcribing':
      return 'Transcrevendo';
    case 'error':
      return status.message;
  }
}

function baseLevel(status: VoiceStatus): number {
  if (['off', 'error', 'standby'].includes(status.state)) return 0.3;
  if (status.state === 'loading') return 0.3 + (status.percent / 100) * (RESTING_LEVEL - 0.3);
  return RESTING_LEVEL;
}

/** Orienta quem ainda não falou nada: o que dizer ou o que falta para começar. */
function hintFor(status: VoiceStatus, account: AccountStatus | null): string | null {
  if (status.state === 'listening') {
    return 'Fale com o Claude, diga “abrir a pasta…” ou “terminal 2”. Para encerrar, “câmbio”.';
  }
  if (status.state === 'standby') return 'Diga “Ei, assistente” e o que você precisa.';
  if (status.state !== 'off' || !account) return null;
  return account.state === 'connected'
    ? 'Ative uma vez. Depois, basta dizer “Ei, assistente”.'
    : 'Conecte sua conta do Claude na barra lateral para usar a voz.';
}

interface Props {
  account: AccountStatus | null;
  terminal: TerminalState | undefined;
  voice: Voice;
}

export function VoiceBar({ account, terminal, voice }: Props) {
  const { status, feedback, active, microphoneOpen, toggle, closeMicrophone, onVolume } = voice;
  const liquidRef = useRef<SVGGElement>(null);
  const connected = account?.state === 'connected';
  const queued = terminal?.queued ?? [];
  const releasable = terminal?.hold === 'draft' || terminal?.hold === 'menu';
  const capturing = active && status.state !== 'loading';

  const hint = hintFor(status, account);

  // Direto no elemento: são dezenas de quadros por segundo, sem passar pelo React.
  useEffect(() => {
    if (!capturing) return;
    return onVolume((volume) => {
      if (liquidRef.current) {
        liquidRef.current.style.transform = liquidTransform(RESTING_LEVEL + volume * 0.5);
      }
    });
  }, [capturing, onVolume]);

  return (
    <footer className="voice-bar">
      <button
        type="button"
        className={`voice-button ${status.state}`}
        aria-pressed={active}
        disabled={!connected && !microphoneOpen}
        title={connected ? 'Ctrl+Shift+Espaço' : 'Conecte sua conta do Claude para usar a voz'}
        onClick={() => void toggle()}
      >
        <Flask liquidRef={liquidRef} level={baseLevel(status)} />
        {active ? 'Encerrar voz' : 'Ativar voz'}
      </button>

      <div className="voice-text" aria-live="polite">
        {terminal?.status === 'approval' ? (
          <p className="approval-text">Confirme pelo teclado</p>
        ) : (
          <p className={status.state === 'error' ? 'danger-text' : undefined}>{describe(status)}</p>
        )}
        {!feedback && queued.length === 0 && hint && <p className="detail">{hint}</p>}
        {feedback && queued.length === 0 && (
          <p className="detail" key={feedback.id}>
            “{feedback.heard}”{' '}
            <span className={feedback.problem ? 'danger-text' : 'ok-text'}>{feedback.outcome}</span>
          </p>
        )}
        {terminal && queued.length > 0 && (
          <p className="detail">
            Em espera
            {terminal.hold && terminal.status !== 'approval' && `, ${HOLD_LABELS[terminal.hold]}`}:
            “{queued.join(' ')}”
          </p>
        )}
      </div>

      {terminal && queued.length > 0 && (
        <div className="button-row">
          {releasable && (
            <button
              type="button"
              onClick={() => void window.potion.invoke('voice:release', terminal.id)}
            >
              Enviar mesmo assim
            </button>
          )}
          <button
            type="button"
            onClick={() => void window.potion.invoke('voice:clear-queue', terminal.id)}
          >
            Descartar
          </button>
        </div>
      )}
      {microphoneOpen && queued.length === 0 && (
        <button type="button" onClick={() => void closeMicrophone()}>
          Desligar microfone
        </button>
      )}
    </footer>
  );
}
