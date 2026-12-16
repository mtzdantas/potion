/** Mensagens entre o processo principal e o processo de transcrição. */
export type WorkerRequest =
  | { type: 'audio'; frame: Float32Array }
  /** Nomes de projetos e terminais, para o modelo reconhecê-los em comandos. */
  | { type: 'names'; names: string[] }
  /** Em espera, só falas que começam com "Ei, assistente" saem do processo. */
  | { type: 'standby'; standby: boolean };

export type WorkerEvent =
  | { type: 'progress'; percent: number }
  | { type: 'ready' }
  | { type: 'speaking' }
  | { type: 'silence' }
  | { type: 'transcribing' }
  | { type: 'transcript'; text: string }
  | { type: 'error'; message: string };
