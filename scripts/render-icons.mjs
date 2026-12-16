/** Gera os PNGs do ícone a partir de logo.svg: node scripts/render-icons.mjs */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { _electron } from 'playwright';

const SIZES = [16, 32, 48, 64, 128, 256, 512, 1024];
const svg = readFileSync('src/renderer/src/assets/logo.svg').toString('base64');

const app = await _electron.launch({
  args: ['--no-sandbox', '--ozone-platform=headless', 'scripts/blank-window.cjs'],
});
const page = await app.firstWindow();
mkdirSync('build/icons', { recursive: true });
for (const size of SIZES) {
  const dataUrl = await page.evaluate(
    async ([source, side]) => {
      const image = new Image(side, side);
      image.src = `data:image/svg+xml;base64,${source}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: side, height: side });
      canvas.getContext('2d').drawImage(image, 0, 0, side, side);
      return canvas.toDataURL('image/png');
    },
    [svg, size],
  );
  writeFileSync(`build/icons/${size}x${size}.png`, Buffer.from(dataUrl.split(',')[1], 'base64'));
}
await app.close();
