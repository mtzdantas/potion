import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceStatus } from '../../../shared/types';
import { parseVoice } from '../../../shared/voiceIntent';
import { errorMessage } from '../state/errors';
import { startCapture, volumeOf } from './capture';

export interface VoiceFeedback {
  id: string;
  heard: string;
  outcome: string;
  problem: boolean;
}

const CAPTURING_STATES = new Set<VoiceStatus['state']>([
  'standby',
  'listening',
  'speaking',
  'transcribing',
]);

async function execute(text: string): Promise<VoiceFeedback> {
  // Sempre o estado atual: ativar a voz pode ter acabado de criar o primeiro terminal.
  const workspace = await window.potion.invoke('workspace:get');
  const done = (outcome: string, problem = false) => ({
    id: crypto.randomUUID(),
    heard: text,
    outcome,
    problem,
  });
  let intent = parseVoice(text, workspace);
  if (intent.type === 'openFolder') {
    const path = await window.potion.invoke('folder:open', intent.name);
    if (path) return done(`Pasta aberta: ${path}`);
    // Sem correspondência, o próprio Claude procura: ele também sabe abrir pastas no app.
    intent = { type: 'dictate', text: intent.text };
  }
  const active = workspace.activeTerminalId;

  switch (intent.type) {
    case 'activate':
      await window.potion.invoke('terminal:activate', intent.terminalId);
      return done(`Aberto: ${intent.label}`);
    case 'notFound':
      return done(`Não encontrei "${intent.name}" na barra lateral.`, true);
    case 'refused':
      return done(intent.reason, true);
    case 'create': {
      const project = workspace.projects.find(({ terminals }) =>
        terminals.some(({ id }) => id === active),
      );
      if (!project) return done('Abra um projeto primeiro.', true);
      await window.potion.invoke('terminal:create', project.id, 'claude');
      return done(`Novo terminal em ${project.name}.`);
    }
  }

  if (!active) return done('Nenhum terminal aberto para receber a mensagem.', true);
  switch (intent.type) {
    case 'clearQueue':
      await window.potion.invoke('voice:clear-queue', active);
      return done('Mensagens em espera descartadas.');
    case 'interrupt': {
      const interrupted = await window.potion.invoke('voice:interrupt', active);
      if (intent.followUp) await window.potion.invoke('voice:send', active, intent.followUp);
      if (interrupted) return done('Claude interrompido.');
      return intent.followUp
        ? done('Enviado ao Claude.')
        : done('Não havia nada em andamento.', true);
    }
    case 'dictate': {
      const result = await window.potion.invoke('voice:send', active, intent.text);
      if (result === 'sent') return done('Enviado ao Claude.');
      if (result === 'queued') return done('Em espera. Será enviado quando for seguro.');
      if (result === 'needsKeyboard') return done('Para aprovar, use o teclado.', true);
      return done('Este terminal não aceita voz. Abra um terminal do Claude.', true);
    }
  }
}

export type Voice = ReturnType<typeof useVoice>;

export function useVoice() {
  const [status, setStatus] = useState<VoiceStatus>({ state: 'off' });
  const [feedback, setFeedback] = useState<VoiceFeedback | null>(null);
  const capturingRef = useRef(false);
  const volumeListener = useRef<((volume: number) => void) | null>(null);

  useEffect(() => {
    const offStatus = window.potion.on('voice:status', (next) => {
      capturingRef.current = CAPTURING_STATES.has(next.state);
      setStatus(next);
    });
    const offTranscript = window.potion.on('voice:transcript', (text) => {
      execute(text).then(setFeedback, (error: unknown) =>
        setFeedback({
          id: crypto.randomUUID(),
          heard: text,
          outcome: errorMessage(error),
          problem: true,
        }),
      );
    });
    void window.potion.invoke('voice:resume');
    return () => {
      offStatus();
      offTranscript();
    };
  }, []);

  const microphoneOpen = status.state !== 'off' && status.state !== 'error';
  const active = microphoneOpen && status.state !== 'standby';

  // O microfone só fica aberto enquanto a voz está ligada.
  useEffect(() => {
    if (!microphoneOpen) return;
    let disposed = false;
    let stopCapture: (() => void) | undefined;
    startCapture((frame) => {
      if (!capturingRef.current) return;
      window.potion.send('voice:audio', frame);
      volumeListener.current?.(volumeOf(frame));
    }).then(
      (stop) => {
        if (disposed) stop();
        else stopCapture = stop;
      },
      async (error: unknown) => {
        console.error('Falha ao abrir o microfone:', error);
        await window.potion.invoke('voice:stop');
        setStatus({
          state: 'error',
          message: 'Não consegui abrir o microfone. Verifique a entrada de som do sistema.',
        });
      },
    );
    return () => {
      disposed = true;
      stopCapture?.();
    };
  }, [microphoneOpen]);

  const toggle = useCallback(async () => {
    setFeedback(null);
    try {
      await window.potion.invoke(active ? 'voice:standby' : 'voice:start');
    } catch (error) {
      setStatus({ state: 'error', message: errorMessage(error) });
    }
  }, [active]);

  const closeMicrophone = useCallback(() => window.potion.invoke('voice:stop'), []);

  const onVolume = useCallback((listener: (volume: number) => void) => {
    volumeListener.current = listener;
    return () => {
      volumeListener.current = null;
    };
  }, []);

  return { status, feedback, active, microphoneOpen, toggle, closeMicrophone, onVolume };
}
