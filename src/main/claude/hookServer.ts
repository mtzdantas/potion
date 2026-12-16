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
/** Devolve a resposta MCP, ou null quando a mensagem é só uma notificação. */
export type McpHandler = (message: unknown) => Promise<object | null>;

export interface SessionFiles {
  settings: string;
  mcpConfig: string;
}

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
    // As ferramentas do Potion só navegam no app; não precisam pedir permissão.
    permissions: { allow: ['mcp__potion'] },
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
  readonly #mcp: McpHandler;

  private constructor(directory: string, mcp: McpHandler) {
    this.#directory = directory;
    this.#mcp = mcp;
    this.#server = createServer((request, response) => void this.#handle(request, response));
  }

  static async start(directory: string, mcp: McpHandler): Promise<HookServer> {
    rmSync(directory, { recursive: true, force: true });
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const hooks = new HookServer(directory, mcp);
    await new Promise<void>((resolve, reject) => {
      hooks.#server.once('error', reject);
      hooks.#server.listen(0, '127.0.0.1', resolve);
    });
    return hooks;
  }

  /** Registra o terminal e devolve os arquivos que ligam a sessão do Claude ao app. */
  register(terminalId: string, handler: HookHandler): SessionFiles {
    this.#handlers.set(terminalId, handler);
    const { port } = this.#server.address() as AddressInfo;
    const curlConfigPath = join(this.#directory, `${terminalId}.curl`);
    const settings = join(this.#directory, `${terminalId}.json`);
    const mcpConfig = join(this.#directory, `${terminalId}.mcp`);
    const url = `http://127.0.0.1:${port}/${terminalId}`;
    const authorization = `Bearer ${this.#token}`;
    // O token fica em arquivo privado: em argumentos ele apareceria na lista de processos.
    writeFileSync(
      curlConfigPath,
      [
        `url = "${url}"`,
        `header = "Authorization: ${authorization}"`,
        'header = "Content-Type: application/json"',
        'noproxy = "*"',
      ].join('\n'),
      { mode: 0o600 },
    );
    writeFileSync(settings, JSON.stringify(buildHookSettings(curlConfigPath)), { mode: 0o600 });
    const potion = { type: 'http', url: `${url}/mcp`, headers: { Authorization: authorization } };
    writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { potion } }), { mode: 0o600 });
    return { settings, mcpConfig };
  }

  unregister(terminalId: string): void {
    this.#handlers.delete(terminalId);
    for (const extension of ['curl', 'json', 'mcp']) {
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
    const [, terminalId = '', route] = request.url?.split('/') ?? [];
    const handler = this.#handlers.get(terminalId);
    if (!handler || !this.#authorized(request)) {
      response.writeHead(403).end();
      return;
    }
    if (request.method !== 'POST') {
      response.writeHead(405).end();
      return;
    }
    try {
      const body = await readJson(request);
      const result = route === 'mcp' ? await this.#mcp(body) : await this.#runHook(handler, body);
      if (result) {
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
      } else {
        response.writeHead(202).end();
      }
    } catch (error) {
      console.error('Falha ao tratar mensagem do Claude:', error);
      response.writeHead(500).end();
    }
  }

  #runHook(handler: HookHandler, body: unknown): Promise<object> {
    return handler(hookEventSchema.parse(body));
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('Mensagem grande demais');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
