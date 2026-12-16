import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource-variable/grenze-gotisch';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
import '@xterm/xterm/css/xterm.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root ausente');
// O xterm mede as células ao abrir; com a fonte ainda por carregar, a grade sairia errada.
void document.fonts.load('14px "JetBrains Mono Variable"').finally(() => {
  createRoot(root).render(<App />);
});
