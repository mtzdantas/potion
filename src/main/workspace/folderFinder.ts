import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { closest } from '../../shared/matching';

const MAX_DEPTH = 4;
const MAX_FOLDERS = 20_000;
const MIN_SIMILARITY = 0.75;
const IGNORED = new Set(['node_modules', 'vendor', 'venv', 'dist', 'build', 'target', 'snap']);

interface Folder {
  name: string;
  path: string;
}

/** Procura por nome a partir de `root`. Em empate, vale a pasta menos profunda. */
export async function findFolder(root: string, spoken: string): Promise<string | null> {
  const found: Folder[] = [];
  let level: Folder[] = [{ name: '', path: root }];
  for (let depth = 0; depth < MAX_DEPTH && found.length < MAX_FOLDERS; depth += 1) {
    const children = await Promise.all(level.map(({ path }) => listFolders(path)));
    level = children.flat();
    found.push(...level);
  }
  return closest(found, spoken, MIN_SIMILARITY)?.path ?? null;
}

async function listFolders(path: string): Promise<Folder[]> {
  // Pastas sem permissão de leitura são ignoradas.
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isDirectory() && !/^\./.test(entry.name) && !IGNORED.has(entry.name))
    .map(({ name }) => ({ name, path: join(path, name) }));
}
