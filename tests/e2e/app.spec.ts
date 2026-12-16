import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron, expect, test, type ElectronApplication, type Page } from 'playwright/test';
import type { PotionApi } from '../../src/shared/ipc';

const CLAUDE_A = '00000000-0000-4000-8000-000000000001';
const SHELL_A = '00000000-0000-4000-8000-000000000002';
const CLAUDE_B = '00000000-0000-4000-8000-000000000003';

const packagedApp = process.env.POTION_E2E_APP;

let app: ElectronApplication;

interface LaunchOptions {
  env?: Record<string, string>;
  args?: string[];
  empty?: boolean;
  voiceStandby?: boolean;
}

async function launch(options: LaunchOptions = {}) {
  const root = mkdtempSync(join(tmpdir(), 'potion-e2e-'));
  const userData = join(root, 'dados');
  mkdirSync(userData);
  const terminal = (id: string, kind: string, name: string) => ({ id, kind, name });
  writeFileSync(
    join(userData, 'workspace.json'),
    JSON.stringify({
      version: 1,
      voiceStandby: options.voiceStandby ?? false,
      activeTerminalId: options.empty ? null : CLAUDE_A,
      projects: options.empty
        ? []
        : [
            {
              id: '00000000-0000-4000-8000-00000000000a',
              name: 'Loja',
              path: root,
              terminals: [
                terminal(CLAUDE_A, 'claude', 'Claude'),
                terminal(SHELL_A, 'shell', 'Servidor'),
              ],
            },
            {
              id: '00000000-0000-4000-8000-00000000000b',
              name: 'Site',
              path: root,
              terminals: [terminal(CLAUDE_B, 'claude', 'Claude')],
            },
          ],
    }),
  );
  app = await _electron.launch({
    // POTION_E2E_APP aponta para um app empacotado; sem ela, testa o build em out/.
    ...(packagedApp ? { executablePath: packagedApp } : {}),
    args: [
      ...(packagedApp ? [] : ['.']),
      '--no-sandbox',
      '--ozone-platform=headless',
      ...(options.args ?? []),
    ],
    env: {
      ...(process.env as Record<string, string>),
      SHELL: '/bin/bash',
      POTION_USER_DATA: userData,
      POTION_MODELS: resolve('node_modules/.cache/potion-models'),
      POTION_CLAUDE_BIN: resolve('tests/e2e/fake-claude.mjs'),
      ...options.env,
    },
  });
  return app.firstWindow();
}

const rows = (page: Page, id: string) => page.locator(`[data-terminal="${id}"] .xterm-rows`);

/** Entrega um texto à rota da voz, como se tivesse sido transcrito. */
const speak = (page: Page, id: string, text: string) =>
  page.evaluate(
    ([terminalId, spoken]) =>
      (window as unknown as { potion: PotionApi }).potion.invoke('voice:send', terminalId, spoken),
    [id, text] as const,
  );

test.afterEach(() => app.close());

test('agrupa terminais por projeto e navega entre eles', async () => {
  const page = await launch();
  await expect(rows(page, CLAUDE_A)).toContainText('PRONTO');
  await expect(page.getByText('Claude conectado, plano teste')).toBeVisible();

  const shop = page.getByRole('region', { name: 'Loja' });
  await shop
    .getByRole('button', { name: /Servidor/ })
    .first()
    .click();
  await expect(rows(page, SHELL_A)).toBeVisible();
  await page.keyboard.type('echo $((40+2))\n');
  await expect(rows(page, SHELL_A)).toContainText('42');

  await page.keyboard.press('Control+PageDown');
  await expect(rows(page, CLAUDE_B)).toContainText('PRONTO');
  await expect(rows(page, SHELL_A)).toBeHidden();
});

test('a voz conversa com o Claude, mas não aprova ações', async () => {
  const page = await launch();
  await expect(rows(page, CLAUDE_A)).toContainText('PRONTO');

  await speak(page, CLAUDE_A, 'apague os dados');
  await expect(rows(page, CLAUDE_A)).toContainText('DECISAO<ask>');
  await expect(page.getByText('Confirme pelo teclado', { exact: true })).toBeVisible();

  expect(await speak(page, CLAUDE_A, 'sim, pode aprovar')).toBe('needsKeyboard');
  expect(await speak(page, CLAUDE_A, 'depois rode os testes')).toBe('queued');
  await page.waitForTimeout(1000);
  await expect(rows(page, CLAUDE_A)).not.toContainText('APROVADO');

  await page.locator(`[data-terminal="${CLAUDE_A}"]`).click();
  await page.keyboard.press('Enter');
  await expect(rows(page, CLAUDE_A)).toContainText('APROVADO');
  await expect(rows(page, CLAUDE_A)).toContainText('RECEBIDO<depois rode os testes>');
});

test('a voz nunca escreve em um shell', async () => {
  const page = await launch();
  await page
    .getByRole('button', { name: /Servidor/ })
    .first()
    .click();
  await expect(rows(page, SHELL_A)).toContainText('$');
  expect(await speak(page, SHELL_A, 'echo invadido')).toBe('rejected');
  await expect(rows(page, SHELL_A)).not.toContainText('invadido');
});

test('sem login, a voz fica indisponível e o app oferece conexão', async () => {
  const page = await launch({ env: { FAKE_CLAUDE_LOGGED_OUT: '1' } });
  await expect(page.getByRole('button', { name: 'Ativar voz' })).toBeDisabled();
  await page.getByRole('button', { name: 'Conectar conta do Claude' }).click();
  await expect(page.getByRole('heading', { name: 'Conectar conta do Claude' })).toBeVisible();
});

// Baixa cerca de 240 MB na primeira vez: POTION_E2E_VOICE=1 npm run test:e2e
test('sem nenhuma pasta, ativar a voz já abre um Claude para conversar', async () => {
  const page = await launch({ empty: true });
  await page.getByRole('button', { name: 'Ativar voz' }).click();
  const home = page.getByRole('region', { name: 'Início' });
  await expect(home.getByText('Claude', { exact: true })).toBeVisible();
  await expect(page.locator('.xterm-rows')).toContainText('PRONTO');
});

test('"Ei, assistente" ativa, "câmbio" encerra, com o modelo real', async () => {
  test.skip(process.env.POTION_E2E_VOICE !== '1', 'defina POTION_E2E_VOICE=1');
  test.setTimeout(600_000);
  const page = await launch({
    voiceStandby: true,
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${resolve('tests/e2e/comandos.wav')}`,
    ],
  });
  await expect(rows(page, CLAUDE_A)).toContainText('PRONTO');
  const bar = page.locator('.voice-text');
  await expect(bar).toContainText('Em espera', { timeout: 500_000 });

  // Áudio em laço: "Que dia bonito hoje.", "Ei, assistente, crie uma função que valida o CPF.",
  // "Próximo terminal." e "Rode os testes do projeto, câmbio."
  await expect(bar).toContainText(/CPF.*Enviado ao Claude/, { timeout: 120_000 });
  await expect(bar).toContainText(/Próximo terminal.*Aberto: Loja \/ Servidor/i, {
    timeout: 60_000,
  });
  await expect(bar).toContainText(/Em espera.*testes do projeto/, { timeout: 60_000 });
  await page.getByRole('button', { name: '1 Claude' }).click();
  await expect(rows(page, CLAUDE_A)).toContainText(/RECEBIDO<.*CPF/);
  await expect(rows(page, CLAUDE_A)).not.toContainText('bonito');
});
