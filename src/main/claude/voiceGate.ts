import type { HoldReason } from '../../shared/types';

const ENTER_DELAY_MS = 150;
const SETTLE_DELAY_MS = 300;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Remove o que daria à fala poderes além de "conversar": sequências de controle do terminal
 * e os prefixos que o Claude Code trata como comando (`/`), shell (`!`) ou memória (`#`).
 */
export function sanitizeSpeech(text: string): string {
  return text
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/^[\s/!#&@]+/, '')
    .trim();
}

interface GateOptions {
  write: (data: string) => void;
  onChange: () => void;
  wait?: (ms: number) => Promise<void>;
}

/**
 * Decide quando um texto falado pode ser enviado ao Claude.
 *
 * Um Enter escrito enquanto uma caixa de permissão está aberta escolhe "Yes". Por isso a voz
 * fica retida desde o PreToolUse, que o Claude emite e aguarda antes de abrir a caixa, até a
 * ferramenta terminar. Sem confirmação positiva de que é seguro, a mensagem espera na fila.
 */
export class VoiceGate {
  #ready = false;
  #menuOpen = false;
  #dialogOpen = false;
  #line = '';
  #queue: string[] = [];
  #delivery: Promise<void> | null = null;
  /** tool_use_id → agent_id (undefined para o agente principal). */
  readonly #tools = new Map<string, string | undefined>();
  readonly #write: GateOptions['write'];
  readonly #onChange: GateOptions['onChange'];
  readonly #wait: (ms: number) => Promise<void>;

  constructor({ write, onChange, wait = sleep }: GateOptions) {
    this.#write = write;
    this.#onChange = onChange;
    this.#wait = wait;
  }

  get hold(): HoldReason | null {
    if (!this.#ready) return 'starting';
    if (this.#dialogOpen) return 'dialog';
    if (this.#tools.size > 0) return 'tool';
    if (this.#menuOpen) return 'menu';
    if (this.#line) return 'draft';
    return null;
  }

  get queued(): string[] {
    return [...this.#queue];
  }

  send(rawText: string): 'sent' | 'queued' | 'rejected' {
    const text = sanitizeSpeech(rawText);
    if (!text) return 'rejected';
    this.#queue.push(text);
    const held = this.hold !== null || this.#delivery !== null;
    this.#changed();
    return held ? 'queued' : 'sent';
  }

  clearQueue(): void {
    this.#queue = [];
    this.#changed();
  }

  markReady(): void {
    this.#ready = true;
    this.#menuOpen = false;
    this.#changed();
  }

  promptSubmitted(): void {
    this.#menuOpen = false;
    this.#changed();
  }

  /** Só resolve quando não há Enter da voz a caminho; até lá o Claude não abre a caixa. */
  async toolStarting(toolUseId: string, agentId?: string): Promise<void> {
    this.#tools.set(toolUseId, agentId);
    this.#changed();
    await this.#delivery;
  }

  toolFinished(toolUseId: string): void {
    this.#tools.delete(toolUseId);
    this.#changed();
  }

  /** Encerra as ferramentas de um agente; subagentes em segundo plano continuam contando. */
  agentFinished(agentId?: string): void {
    for (const [id, owner] of this.#tools) if (owner === agentId) this.#tools.delete(id);
    if (agentId === undefined) this.#dialogOpen = false;
    this.#changed();
  }

  async dialogOpening(): Promise<void> {
    this.#dialogOpen = true;
    this.#changed();
    await this.#delivery;
  }

  dialogClosed(): void {
    this.#dialogOpen = false;
    this.#changed();
  }

  /** Acompanha o teclado para não misturar fala com um rascunho ou com um menu aberto. */
  keyboardInput(data: string): void {
    if (data === '\x1b') {
      this.#menuOpen = false;
    } else if (data === '\x1b[A' || data === '\x1b[B' || data === '\x12') {
      // Histórico: pode trazer de volta um comando de shell ("!").
      if (!this.#menuOpen) this.#line ||= '\u2191';
    } else if (data.startsWith('\x1b[200~')) {
      this.#line += data.slice(6).replace('\x1b[201~', '');
    } else if (!data.startsWith('\x1b')) {
      for (const char of data) this.#typed(char);
    }
    this.#changed();
  }

  discardDraft(): void {
    this.#line = '';
    this.#changed();
  }

  release(): void {
    this.#line = '';
    this.#menuOpen = false;
    this.#changed();
  }

  #typed(char: string): void {
    if (char === '\r') {
      if (this.#line.startsWith('/')) this.#menuOpen = true;
      this.#line = '';
    } else if (char === '\x03' || char === '\x15') {
      this.#line = '';
    } else if (char === '\x7f') {
      this.#line = this.#line.slice(0, -1);
    } else if (char >= ' ') {
      this.#line += char;
    }
  }

  #changed(): void {
    if (this.#queue.length > 0 && this.hold === null && !this.#delivery) {
      this.#delivery = this.#deliver().finally(() => {
        this.#delivery = null;
        this.#changed();
      });
    }
    this.#onChange();
  }

  async #deliver(): Promise<void> {
    const text = this.#queue.join(' ');
    this.#queue = [];
    this.#write(`\x1b[200~${text}\x1b[201~`);
    await this.#wait(ENTER_DELAY_MS);
    this.#write('\r');
    await this.#wait(SETTLE_DELAY_MS);
  }
}
