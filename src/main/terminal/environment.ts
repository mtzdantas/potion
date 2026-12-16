/** Variáveis do próprio app, ou de uma sessão do Claude que o tenha aberto. */
const PRIVATE_VARIABLES =
  /^(CLAUDECODE|CLAUDE_CODE_(ENTRYPOINT|SSE_PORT|SESSION_ID|CHILD_SESSION)|ELECTRON_.*|NODE_ENV(_ELECTRON_VITE)?|POTION_.*|APPDIR|APPIMAGE|ARGV0|OWD)$/;

/**
 * Ambiente dos terminais, como se tivessem sido abertos fora do app. Sem isso, rodar o Potion
 * em desenvolvimento dentro do Potion faria um herdar a configuração do outro.
 */
export function childEnvironment(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const environment: Record<string, string> = {};
  const appImage = source.APPDIR;
  for (const [name, value] of Object.entries(source)) {
    if (value === undefined || PRIVATE_VARIABLES.test(name)) continue;
    if (!appImage || !value.includes(appImage)) {
      environment[name] = value;
      continue;
    }
    // O AppImage antepõe as próprias bibliotecas a listas como PATH e LD_LIBRARY_PATH.
    const kept = value.split(':').filter((entry) => entry && !entry.startsWith(appImage));
    if (kept.length > 0) environment[name] = kept.join(':');
  }
  return environment;
}
