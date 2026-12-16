import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { z } from 'zod';

const MAX_BODY_BYTES = 32 * 1024 * 1024;

const hookEventSchema = z.object({
  hook_event_name: z.string(),
  session_id: z.string(),
  agent_id: z.string().optional(),
  source: z.string().optional(),
  tool_name: z.string().optional(),
  tool_use_id: z.string().optional(),
  tool_input: z.record(z.string(), z.unknown()).optional(),
});

export type HookEvent = z.infer<typeof hookEventSchema>;
export type HookHandler = (event: HookEvent) => Promise<object>;

const OBSERVED_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'PostToolBatch',
  'SubagentStop',
  'Elicitation',
  'ElicitationResult',
  'Interrupt',
  'Stop',
  'StopFailure',
  'PostCompact',
] as const;

const shellQuote = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

/** Monta os hooks da sessão. Se o app não responder, o PreToolUse bloqueia a ferramenta. */
export function buildHookSettings(curlConfigPath: string): object {
  const command = `curl -sSf -K ${shellQuote(curlConfigPath)} --data-binary @-`;
  const hook = (fallback: string) => [
    { hooks: [{ type: 'command', command: `${command} || ${fallback}`, timeout: 30 }] },
  ];
  return {
    hooks: {
      ...Object.fromEntries(OBSERVED_EVENTS.map((event) => [event, hook('true')])),
      PreToolUse: hook('exit 2'),
    },
  };
}

/** Recebe, só em loopback e com token, os eventos que as sessões do Claude Code emitem. */
export class HookServer {
  readonly #token = randomBytes(32).toString('hex');
  readonly #handlers = new Map<string, HookHandler>();
  readonly #server: Server;
  readonly #directory: string;

  private constructor(directory: string) {
    this.#directory = directory;
    this.#server = createServer((request, response) => void this.#handle(request, response));
  }

  static async start(directory: string): Promise<HookServer> {
    rmSync(directory, { recursive: true, force: true });
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const hooks = new HookServer(directory);
    await new Promise<void>((resolve, reject) => {
      hooks.#server.once('error', reject);
      hooks.#server.listen(0, '127.0.0.1', resolve);
    });
    return hooks;
  }

  /** Registra o terminal e devolve o caminho do arquivo para `claude --settings`. */
  register(terminalId: string, handler: HookHandler): string {
    this.#handlers.set(terminalId, handler);
    const { port } = this.#server.address() as AddressInfo;
    const curlConfigPath = join(this.#directory, `${terminalId}.curl`);
    const settingsPath = join(this.#directory, `${terminalId}.json`);
    // O token fica em arquivo privado: em argumentos ele apareceria na lista de processos.
    writeFileSync(
      curlConfigPath,
      [
        `url = "http://127.0.0.1:${port}/${terminalId}"`,
        `header = "Authorization: Bearer ${this.#token}"`,
        'header = "Content-Type: application/json"',
        'noproxy = "*"',
      ].join('\n'),
      { mode: 0o600 },
    );
    writeFileSync(settingsPath, JSON.stringify(buildHookSettings(curlConfigPath)), { mode: 0o600 });
    return settingsPath;
  }

  unregister(terminalId: string): void {
    this.#handlers.delete(terminalId);
    for (const extension of ['curl', 'json']) {
      rmSync(join(this.#directory, `${terminalId}.${extension}`), { force: true });
    }
  }

  close(): void {
    this.#server.close();
    rmSync(this.#directory, { recursive: true, force: true });
  }

  #authorized(request: IncomingMessage): boolean {
    const received = Buffer.from(request.headers.authorization ?? '');
    const expected = Buffer.from(`Bearer ${this.#token}`);
    return received.length === expected.length && timingSafeEqual(received, expected);
  }

  async #handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const handler = this.#handlers.get(request.url?.slice(1) ?? '');
    if (request.method !== 'POST' || !handler || !this.#authorized(request)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of request as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) throw new Error('Evento grande demais');
        chunks.push(chunk);
      }
      const event = hookEventSchema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      const result = await handler(event);
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
    } catch (error) {
      console.error('Falha ao tratar hook do Claude:', error);
      response.writeHead(500).end();
    }
  }
}
