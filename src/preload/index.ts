import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { EventContract, InvokeContract, PotionApi, SendContract } from '../shared/ipc';

// Os Records obrigam o compilador a acusar qualquer canal novo que falte na lista.
const invokeChannels: Record<keyof InvokeContract, true> = {
  'workspace:get': true,
  'project:add': true,
  'project:rename': true,
  'project:remove': true,
  'terminal:create': true,
  'terminal:rename': true,
  'terminal:remove': true,
  'terminal:activate': true,
  'terminal:start': true,
  'terminal:states': true,
  'account:status': true,
  'folder:open': true,
  'voice:resume': true,
  'voice:start': true,
  'voice:standby': true,
  'voice:stop': true,
  'voice:send': true,
  'voice:interrupt': true,
  'voice:clear-queue': true,
  'voice:release': true,
};
const sendChannels: Record<keyof SendContract, true> = {
  'terminal:input': true,
  'terminal:resize': true,
  'voice:audio': true,
};
const eventChannels: Record<keyof EventContract, true> = {
  'workspace:changed': true,
  'terminal:data': true,
  'terminal:state': true,
  'account:changed': true,
  'voice:status': true,
  'voice:transcript': true,
};

function assertChannel(channels: object, channel: string): void {
  if (!Object.hasOwn(channels, channel)) throw new Error(`Canal desconhecido: ${channel}`);
}

const api: PotionApi = {
  invoke: (channel, ...args) => {
    assertChannel(invokeChannels, channel);
    return ipcRenderer.invoke(channel, ...args);
  },
  send: (channel, ...args) => {
    assertChannel(sendChannels, channel);
    ipcRenderer.send(channel, ...args);
  },
  on: (channel, listener) => {
    assertChannel(eventChannels, channel);
    const handler = (_event: IpcRendererEvent, ...args: unknown[]) => {
      (listener as (...args: unknown[]) => void)(...args);
    };
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.off(channel, handler);
  },
};

contextBridge.exposeInMainWorld('potion', api);
