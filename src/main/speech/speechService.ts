import { join } from 'node:path';
import { utilityProcess, type UtilityProcess } from 'electron';
import type { VoiceStatus } from '../../shared/types';
import { afterWakeWord, splitSignOff } from '../../shared/wakeWord';
import type { WorkerEvent, WorkerRequest } from './protocol';
import { FRAME_SAMPLES } from './segmenter';

const DEFAULT_MODEL = 'onnx-community/whisper-small';

interface SpeechOptions {
  modelsDirectory: string;
  onStatus: (status: VoiceStatus) => void;
  onTranscript: (text: string) => void;
  /** O modo de voz acabou de ser ativado, por clique ou por "Ei, assistente". */
  onActivate: () => void;
}

/** Transcrição local em processo separado, para o modelo não travar a interface. */
export class SpeechService {
  #worker: UtilityProcess | null = null;
  #names: string[] = [];
  #standby = true;
  #ready = false;
  readonly #options: SpeechOptions;

  constructor(options: SpeechOptions) {
    this.#options = options;
  }

  activate(): void {
    this.#setStandby(false);
    this.#options.onActivate();
    this.#start();
  }

  /** Deixa o microfone à espera de "Ei, assistente". */
  waitForWakeWord(): void {
    this.#setStandby(true);
    this.#start();
  }

  #start(): void {
    if (this.#worker) {
      if (this.#ready) this.#emitResting();
      return;
    }
    this.#ready = false;
    this.#options.onStatus({ state: 'loading', percent: 0 });
    const worker = utilityProcess.fork(
      join(import.meta.dirname, 'speechWorker.js'),
      [this.#options.modelsDirectory, process.env.POTION_WHISPER_MODEL ?? DEFAULT_MODEL],
      { serviceName: 'Potion: transcrição' },
    );
    this.#worker = worker;
    worker.on('message', (event: WorkerEvent) => {
      if (this.#worker === worker) this.#handle(event);
    });
    worker.on('exit', () => {
      if (this.#worker !== worker) return;
      this.#worker = null;
      this.#options.onStatus({ state: 'error', message: 'A transcrição parou inesperadamente.' });
    });
  }

  /** Encerra o processo e devolve a memória usada pelo modelo. */
  stop(): void {
    const worker = this.#worker;
    this.#worker = null;
    worker?.kill();
    this.#options.onStatus({ state: 'off' });
  }

  setNames(names: string[]): void {
    this.#names = [...new Set(names)];
    this.#post({ type: 'names', names: this.#names });
  }

  pushAudio(frame: unknown): void {
    if (!(frame instanceof Float32Array) || frame.length !== FRAME_SAMPLES) return;
    this.#post({ type: 'audio', frame });
  }

  #setStandby(standby: boolean): void {
    this.#standby = standby;
    this.#post({ type: 'standby', standby });
  }

  #emitResting(): void {
    this.#options.onStatus({ state: this.#standby ? 'standby' : 'listening' });
  }

  #receive(heard: string): void {
    const called = afterWakeWord(heard);
    if (this.#standby) {
      if (called === null) return;
      this.#setStandby(false);
      this.#options.onActivate();
    }
    const { text, signOff } = splitSignOff(called ?? heard);
    if (signOff) this.#setStandby(true);
    this.#emitResting();
    if (text) this.#options.onTranscript(text);
  }

  #post(request: WorkerRequest): void {
    this.#worker?.postMessage(request);
  }

  #handle(event: WorkerEvent): void {
    const { onStatus } = this.#options;
    switch (event.type) {
      case 'progress':
        onStatus({ state: 'loading', percent: event.percent });
        break;
      case 'speaking':
      case 'transcribing':
        // Em espera, a interface não reage a conversas que não são com o app.
        if (!this.#standby) onStatus({ state: event.type });
        break;
      case 'ready':
        this.#ready = true;
        this.#post({ type: 'names', names: this.#names });
        this.#post({ type: 'standby', standby: this.#standby });
        this.#emitResting();
        break;
      case 'silence':
        this.#emitResting();
        break;
      case 'transcript':
        this.#receive(event.text);
        break;
      case 'error': {
        console.error('Falha na transcrição:', event.message);
        const worker = this.#worker;
        this.#worker = null;
        worker?.kill();
        onStatus({ state: 'error', message: 'Não foi possível transcrever. Tente ligar de novo.' });
        break;
      }
    }
  }
}
