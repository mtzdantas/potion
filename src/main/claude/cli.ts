import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { AccountStatus } from '../../shared/types';
import { childEnvironment } from '../terminal/environment';

const run = promisify(execFile);

const authStatusSchema = z.object({
  loggedIn: z.boolean(),
  subscriptionType: z.string().nullish(),
});

/** Aberto pelo menu do sistema, o app pode não herdar o PATH do shell; daí os locais extras. */
export function findClaude(): string | null {
  if (process.env.POTION_CLAUDE_BIN) return process.env.POTION_CLAUDE_BIN;
  const directories = [
    ...(process.env.PATH ?? '').split(delimiter),
    join(homedir(), '.local/bin'),
    '/usr/local/bin',
  ];
  for (const directory of directories.filter(Boolean)) {
    const candidate = join(directory, 'claude');
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Segue para o próximo diretório.
    }
  }
  return null;
}

export async function readAccountStatus(): Promise<AccountStatus> {
  const claude = findClaude();
  if (!claude) return { state: 'missing' };
  // Sem login o comando sai com código 1, mas ainda escreve o JSON na saída padrão.
  const stdout = await run(claude, ['auth', 'status'], {
    env: childEnvironment(),
    timeout: 20_000,
  }).then(
    (result) => result.stdout,
    (error: { stdout?: string }) => error.stdout ?? '',
  );
  try {
    const status = authStatusSchema.parse(JSON.parse(stdout));
    return status.loggedIn
      ? { state: 'connected', plan: status.subscriptionType ?? null }
      : { state: 'disconnected' };
  } catch {
    return { state: 'disconnected' };
  }
}
