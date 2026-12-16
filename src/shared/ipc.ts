import type {
  AccountStatus,
  TerminalKind,
  TerminalState,
  VoiceSendResult,
  VoiceStatus,
  Workspace,
} from './types';

/** Identificador do terminal temporário usado no login; não pertence a nenhum projeto. */
export const LOGIN_TERMINAL_ID = 'login';

/** Chamadas renderer → main com resposta. */
export interface InvokeContract {
  'workspace:get': () => Workspace;
  'project:add': () => Workspace;
  'project:rename': (projectId: string, name: string) => Workspace;
  'project:remove': (projectId: string) => Workspace;
  'terminal:create': (projectId: string, kind: TerminalKind) => Workspace;
  'terminal:rename': (terminalId: string, name: string) => Workspace;
  'terminal:remove': (terminalId: string) => Workspace;
  'terminal:activate': (terminalId: string) => Workspace;
  /** Inicia o processo, se preciso, e devolve a saída já produzida. */
  'terminal:start': (terminalId: string, cols: number, rows: number) => string;
  'terminal:states': () => TerminalState[];
  'account:status': () => AccountStatus;
  'folder:open': (nameOrPath: string) => string | null;
  /** Retoma a espera por "Ei, assistente", se estava ligada na última vez. */
  'voice:resume': () => void;
  'voice:start': () => void;
  /** Encerra a conversa, mas segue esperando por "Ei, assistente". */
  'voice:standby': () => void;
  /** Fecha o microfone. */
  'voice:stop': () => void;
  /** Única rota pela qual a voz chega a um terminal. */
  'voice:send': (terminalId: string, text: string) => VoiceSendResult;
  'voice:interrupt': (terminalId: string) => boolean;
  'voice:clear-queue': (terminalId: string) => void;
  /** Descarta o bloqueio por rascunho ou menu. Só pode ser chamada por clique. */
  'voice:release': (terminalId: string) => void;
}

/** Mensagens renderer → main sem resposta. */
export interface SendContract {
  'terminal:input': (terminalId: string, data: string) => void;
  'terminal:resize': (terminalId: string, cols: number, rows: number) => void;
  'voice:audio': (frame: Float32Array) => void;
}

/** Eventos main → renderer. */
export interface EventContract {
  'workspace:changed': (workspace: Workspace) => void;
  'terminal:data': (terminalId: string, data: string) => void;
  'terminal:state': (state: TerminalState) => void;
  'account:changed': (account: AccountStatus) => void;
  'voice:status': (status: VoiceStatus) => void;
  'voice:transcript': (text: string) => void;
}

export interface PotionApi {
  invoke: <K extends keyof InvokeContract>(
    channel: K,
    ...args: Parameters<InvokeContract[K]>
  ) => Promise<ReturnType<InvokeContract[K]>>;
  send: <K extends keyof SendContract>(channel: K, ...args: Parameters<SendContract[K]>) => void;
  on: <K extends keyof EventContract>(channel: K, listener: EventContract[K]) => () => void;
}
