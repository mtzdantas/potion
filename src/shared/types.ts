export type TerminalKind = 'claude' | 'shell';

export interface TerminalConfig {
  id: string;
  kind: TerminalKind;
  name: string;
  /** Conversa do Claude a retomar quando o app reabrir. */
  sessionId?: string | undefined;
}

export interface Project {
  id: string;
  name: string;
  path: string;
  terminals: TerminalConfig[];
}

export interface Workspace {
  version: 1;
  projects: Project[];
  activeTerminalId: string | null;
  /** O microfone volta a esperar por "Ei, assistente" quando o app abre. */
  voiceStandby: boolean;
}

export type TerminalStatus = 'starting' | 'running' | 'idle' | 'working' | 'approval' | 'exited';

/** Motivo pelo qual mensagens de voz estão retidas em um terminal. */
export type HoldReason = 'starting' | 'tool' | 'dialog' | 'draft' | 'menu';

export interface TerminalState {
  id: string;
  status: TerminalStatus;
  hold: HoldReason | null;
  queued: string[];
}

export type AccountStatus =
  { state: 'connected'; plan: string | null } | { state: 'disconnected' } | { state: 'missing' };

export type VoiceStatus =
  | { state: 'off' }
  | { state: 'loading'; percent: number }
  | { state: 'standby' }
  | { state: 'listening' }
  | { state: 'speaking' }
  | { state: 'transcribing' }
  | { state: 'error'; message: string };

export type VoiceSendResult = 'sent' | 'queued' | 'rejected' | 'needsKeyboard';
