import { join } from 'node:path';
import { utilityProcess, type UtilityProcess } from 'electron';
import type { VoiceStatus } from '../../shared/types';
import type { WorkerEvent, WorkerRequest } from './protocol';
import { FRAME_SAMPLES } from './segmenter';

const DEFAULT_MODEL = 'onnx-community/whisper-small';

interface SpeechOptions {
  modelsDirectory: string;
  onStatus: (status: VoiceStatus) => void;
  onTranscript: (text: string) => void;
}

/** Transcrição local em processo separado, para o modelo não travar a interface. */
export class SpeechService {
  #worker: UtilityProcess | null = null;
  #names: string[] = [];
  readonly #options: SpeechOptions;

  constructor(options: SpeechOptions) {
    this.#options = options;
  }

  start(): void {
    if (this.#worker) return;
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

  #post(request: WorkerRequest): void {
    this.#worker?.postMessage(request);
  }

  #handle(event: WorkerEvent): void {
    const { onStatus, onTranscript } = this.#options;
    switch (event.type) {
      case 'progress':
        onStatus({ state: 'loading', percent: event.percent });
        break;
      case 'speaking':
      case 'transcribing':
        onStatus({ state: event.type });
        break;
      case 'ready':
        this.#post({ type: 'names', names: this.#names });
        onStatus({ state: 'listening' });
        break;
      case 'silence':
        onStatus({ state: 'listening' });
        break;
      case 'transcript':
        onStatus({ state: 'listening' });
        onTranscript(event.text);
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
