/**
 * Executa o electron-vite em desenvolvimento.
 *
 * Distribuições como o Ubuntu 24.04 bloqueiam o sandbox do Chromium para binários fora de
 * pacotes instalados. Nesse caso, e só em desenvolvimento, o app roda sem o sandbox.
 * O pacote .deb configura o sistema corretamente e não passa por aqui.
 */
import { spawn } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

function sandboxAvailable() {
  if (process.platform !== 'linux') return true;
  try {
    const helper = statSync('node_modules/electron/dist/chrome-sandbox');
    if (helper.uid === 0 && (helper.mode & 0o4000) !== 0) return true;
  } catch {
    // Binário ainda não baixado: decide pela configuração do sistema.
  }
  try {
    const setting = '/proc/sys/kernel/apparmor_restrict_unprivileged_userns';
    return readFileSync(setting, 'utf8').trim() === '0';
  } catch {
    return true;
  }
}

const args = process.argv.slice(2);
if (!sandboxAvailable()) {
  console.warn(
    'Aviso: o sistema bloqueia o sandbox do Chromium em desenvolvimento; seguindo sem ele.',
  );
  // Logo após o subcomando: o que vem depois de "--" é repassado ao Electron.
  args.splice(1, 0, '--noSandbox');
}
spawn('electron-vite', args, { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 1));
