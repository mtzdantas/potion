/**
 * Ações que sempre exigem confirmação pelo teclado, mesmo que o usuário tenha regras "allow".
 * É uma segunda barreira: o modo "manual" do Claude Code já pergunta sobre o que não é leitura.
 */
const RISKY_COMMANDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(sudo|doas|pkexec|su)\b/, 'usa privilégios de administrador'],
  [/\b(rm|rmdir|shred|unlink|truncate)\b|\bfind\b.*-delete\b/, 'apaga arquivos'],
  [/\b(mkfs(\.\w+)?|fdisk|parted|dd)\b/, 'altera discos'],
  [
    /\bgit\b.*\b(push|reset|clean|rebase|restore|checkout|filter-branch)\b/,
    'altera o histórico ou descarta mudanças do git',
  ],
  [/\bgit\b.*\b(branch\s+(-D|-d|--delete)|stash\s+(drop|clear))\b/, 'remove trabalho do git'],
  [/\b(npm|pnpm|yarn|cargo|twine|gem)\b.*\b(publish|unpublish|upload)\b/, 'publica um pacote'],
  [/\bgh\b.*\b(create|delete|merge|close|edit|api)\b/, 'altera algo no GitHub'],
  [/\b(curl|wget)\b.*\|\s*\w*sh\b/, 'executa código baixado da internet'],
  [
    /\bcurl\b.*(\s-(d|F|T)\b|--data|--form|--upload|-X\s*(POST|PUT|PATCH|DELETE))/,
    'envia dados pela rede',
  ],
  [/\b(ssh|scp|rsync|sftp)\b/, 'acessa outra máquina'],
  [/\b(drop|truncate)\s+(table|database|schema)\b|\bdelete\s+from\b/i, 'apaga dados do banco'],
  [/\b(docker|podman)\b.*\b(rm|rmi|prune|down)\b/, 'remove contêineres ou volumes'],
  [
    /\b(kubectl|helm|terraform|pulumi)\b.*\b(delete|apply|destroy|uninstall|upgrade|up)\b/,
    'altera infraestrutura',
  ],
  [
    /\b(vercel|netlify|fly|flyctl|firebase|railway)\b.*\b(deploy|up|--prod)\b/,
    'publica em produção',
  ],
  [/\b(kill|pkill|killall|shutdown|reboot|systemctl)\b/, 'encerra processos ou serviços'],
  [/\b(chmod|chown)\b/, 'altera permissões de arquivos'],
];

const SENSITIVE_PATH =
  /(^|\/)(\.env(\.[^/]*)?|\.git\/.*|\.ssh\/.*|\.aws\/.*|\.claude\/(settings|hooks).*|\.(bash|zsh)rc|\.npmrc|id_(rsa|ed25519))$/;

const RISKY_MCP_VERB =
  /(^|_|-)(delete|remove|send|publish|create|update|write|merge|pay|deploy|execute|run|upload|invite|share)/i;

/** Devolve o motivo pelo qual a ação é arriscada, ou null. */
export function assessRisk(toolName: string, input: Record<string, unknown>): string | null {
  if (toolName === 'Bash' && typeof input.command === 'string') {
    const command = input.command.replace(/\\?\n/g, ' ');
    return RISKY_COMMANDS.find(([pattern]) => pattern.test(command))?.[1] ?? null;
  }
  const path = input.file_path ?? input.notebook_path;
  if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(toolName) && typeof path === 'string') {
    return SENSITIVE_PATH.test(path) ? 'altera um arquivo sensível' : null;
  }
  if (toolName.startsWith('mcp__')) {
    const action = toolName.split('__').slice(2).join('__');
    return RISKY_MCP_VERB.test(action) ? 'age em um serviço externo' : null;
  }
  return null;
}
