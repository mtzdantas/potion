import { expect, it } from 'vitest';
import { childEnvironment } from '../../src/main/terminal/environment';

it('remove o que pertence ao app e preserva o ambiente do usuário', () => {
  const environment = childEnvironment({
    HOME: '/home/ana',
    ANTHROPIC_MODEL: 'haiku',
    CLAUDECODE: '1',
    ELECTRON_RENDERER_URL: 'http://localhost:5173',
    POTION_USER_DATA: '/tmp/x',
  });
  expect(environment).toEqual({ HOME: '/home/ana', ANTHROPIC_MODEL: 'haiku' });
});

it('desfaz as listas que o AppImage altera', () => {
  const environment = childEnvironment({
    APPDIR: '/tmp/.mount_potion',
    PATH: '/tmp/.mount_potion/usr/bin:/usr/bin:/bin',
    LD_LIBRARY_PATH: '/tmp/.mount_potion/usr/lib:',
  });
  expect(environment).toEqual({ PATH: '/usr/bin:/bin' });
});
