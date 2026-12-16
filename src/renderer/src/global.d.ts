import 'vite/client';
import type { PotionApi } from '../../shared/ipc';

declare global {
  interface Window {
    potion: PotionApi;
  }
}
