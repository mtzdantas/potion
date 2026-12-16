import { z } from 'zod';
import type { WorkspaceCommands } from '../workspace/workspaceCommands';

const PROTOCOL_VERSION = '2025-06-18';

const INSTRUCTIONS =
  'Você está em um terminal do app Potion, e o usuário provavelmente fala por voz. Use estas ' +
  'ferramentas quando ele pedir para abrir pastas ou terminais ou trocar de terminal no app.';

const requestSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.looseObject({}).optional(),
});

interface Tool {
  name: string;
  description: string;
  schema: z.ZodType;
  run: (input: unknown, commands: WorkspaceCommands) => Promise<string> | string;
}

function tool<T>(definition: {
  name: string;
  description: string;
  schema: z.ZodType<T>;
  run: (input: T, commands: WorkspaceCommands) => Promise<string> | string;
}): Tool {
  return {
    ...definition,
    run: (input, commands) => definition.run(definition.schema.parse(input), commands),
  };
}

const TOOLS: Tool[] = [
  tool({
    name: 'list_terminals',
    description: 'Lista os terminais da barra lateral do Potion, com número, projeto e pasta.',
    schema: z.object({}),
    run: (_input, commands) => commands.describe() || 'Nenhum terminal aberto.',
  }),
  tool({
    name: 'open_folder',
    description:
      'Abre uma pasta como projeto no Potion, com um terminal do Claude. Aceita caminho absoluto ' +
      'ou o nome da pasta, que é procurado dentro da pasta pessoal do usuário.',
    schema: z.object({ folder: z.string().min(1) }),
    run: async ({ folder }, commands) => {
      const path = await commands.openFolder(folder);
      return path ? `Pasta aberta: ${path}` : `Pasta não encontrada: ${folder}`;
    },
  }),
  tool({
    name: 'open_terminal',
    description:
      'Abre um novo terminal no Potion: "claude" ou "shell". Sem project, usa o projeto atual.',
    schema: z.object({
      kind: z.enum(['claude', 'shell']).default('claude'),
      project: z.string().optional(),
    }),
    run: ({ kind, project }, commands) => {
      const name = commands.openTerminal(kind, project);
      return name ? `Terminal aberto em ${name}` : 'Projeto não encontrado.';
    },
  }),
  tool({
    name: 'switch_terminal',
    description: 'Mostra outro terminal do Potion, pelo número ou pelo nome de list_terminals.',
    schema: z.object({ target: z.string().min(1) }),
    run: ({ target }, commands) => {
      const label = commands.switchTerminal(target);
      return label ? `Aberto: ${label}` : `Terminal não encontrado: ${target}`;
    },
  }),
];

async function callTool(params: unknown, commands: WorkspaceCommands): Promise<object> {
  const content = (text: string, isError = false) => ({
    content: [{ type: 'text', text }],
    isError,
  });
  const { name, arguments: input } = z
    .object({ name: z.string(), arguments: z.unknown() })
    .parse(params);
  const found = TOOLS.find((candidate) => candidate.name === name);
  if (!found) return content(`Ferramenta desconhecida: ${name}`, true);
  try {
    return content(await found.run(input ?? {}, commands));
  } catch (error) {
    return content(error instanceof Error ? error.message : String(error), true);
  }
}

/**
 * Trata uma mensagem MCP (JSON-RPC) e devolve a resposta, ou null para notificações.
 * É o subconjunto sem estado do protocolo: iniciar, listar e chamar ferramentas.
 */
export async function handleMcp(
  message: unknown,
  commands: WorkspaceCommands,
): Promise<object | null> {
  const { id, method, params } = requestSchema.parse(message);
  if (id === undefined) return null;
  const reply = (result: object) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'potion', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({
        tools: TOOLS.map(({ name, description, schema }) => ({
          name,
          description,
          inputSchema: z.toJSONSchema(schema, { io: 'input' }),
        })),
      });
    case 'tools/call':
      return reply(await callTool(params, commands));
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Método não suportado' } };
  }
}
