import type { TerminalState, TerminalStatus, VoiceSendResult } from '../../shared/types';
import type { HookEvent } from './hookServer';
import { assessRisk } from './risk';
import { VoiceGate } from './voiceGate';

/** O SessionStart chega pouco antes de o campo de prompt aceitar texto. */
const READY_DELAY_MS = 1500;
/** Ferramentas que são, elas próprias, perguntas ao usuário. */
const QUESTION_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);

/** Enter, Esc e os números das opções. */
const DIALOG_ANSWERS = new Set(['\r', '\x1b', ...'123456789']);

/** Falas que tentam responder à caixa; entregues depois, fariam o Claude repetir a ação. */
const SPOKEN_APPROVAL =
  /^\W*(sim|ok|okay|pode|aprov\w*|confirm\w*|autoriz\w*|permit\w*|yes|claro|isso)(\W+\p{L}+){0,3}\W*$/iu;

interface SessionOptions {
  write: (data: string) => void;
  onChange: () => void;
  onConversation: (sessionId: string) => void;
}

/** Traduz os hooks do Claude Code em estado visível e em bloqueios para a voz. */
export class ClaudeSession {
  status: TerminalStatus = 'starting';
  readonly gate: VoiceGate;
  readonly #options: SessionOptions;
  #readyTimer: NodeJS.Timeout | undefined;

  constructor(options: SessionOptions) {
    this.#options = options;
    this.gate = new VoiceGate(options);
  }

  get voiceState(): Pick<TerminalState, 'hold' | 'queued'> {
    return { hold: this.gate.hold, queued: this.gate.queued };
  }

  readonly handleHook = async (event: HookEvent): Promise<object> => {
    const { gate } = this;
    switch (event.hook_event_name) {
      case 'SessionStart':
        if (event.source !== 'compact') this.status = 'idle';
        this.#readyTimer = setTimeout(() => gate.markReady(), READY_DELAY_MS);
        break;
      case 'UserPromptSubmit':
        this.status = 'working';
        this.#options.onConversation(event.session_id);
        gate.promptSubmitted();
        break;
      case 'PreToolUse':
        return this.#toolStarting(event);
      case 'PermissionRequest':
        this.#setStatus('approval');
        break;
      case 'PostToolUse':
      case 'PostToolUseFailure':
        if (QUESTION_TOOLS.has(event.tool_name ?? '')) gate.discardDraft();
        this.status = 'working';
        if (event.tool_use_id) gate.toolFinished(event.tool_use_id);
        break;
      case 'PostToolBatch':
      case 'SubagentStop':
        gate.agentFinished(event.agent_id);
        break;
      case 'Elicitation':
        this.status = 'approval';
        await gate.dialogOpening();
        break;
      case 'ElicitationResult':
        this.status = 'working';
        gate.dialogClosed();
        break;
      case 'Interrupt':
      case 'Stop':
      case 'StopFailure':
        this.status = 'idle';
        gate.agentFinished();
        break;
      case 'PostCompact':
        gate.promptSubmitted();
        break;
    }
    return {};
  };

  keyboardInput(data: string): void {
    if (this.status !== 'approval') {
      this.gate.keyboardInput(data);
    } else if (DIALOG_ANSWERS.has(data)) {
      // Resposta à caixa. A voz continua retida até o hook que encerra a ferramenta.
      this.#setStatus('working');
    }
  }

  sendVoice(text: string): VoiceSendResult {
    if (this.status === 'approval' && SPOKEN_APPROVAL.test(text)) return 'needsKeyboard';
    return this.gate.send(text);
  }

  /** Esc nunca aprova: interrompe o Claude ou recusa a caixa aberta. */
  interrupt(): boolean {
    if (this.status !== 'working' && this.status !== 'approval') return false;
    this.#options.write('\x1b');
    return true;
  }

  dispose(): void {
    clearTimeout(this.#readyTimer);
  }

  async #toolStarting(event: HookEvent): Promise<object> {
    const toolName = event.tool_name ?? '';
    this.status = 'working';
    await this.gate.toolStarting(event.tool_use_id ?? toolName, event.agent_id);
    const risk = assessRisk(toolName, event.tool_input ?? {});
    if (!risk) return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: `Potion: esta ação ${risk}. Confirme pelo teclado.`,
      },
    };
  }

  #setStatus(status: TerminalStatus): void {
    this.status = status;
    this.#options.onChange();
  }
}
