import { contextBridge, ipcRenderer } from 'electron';
import type { Api, Progress } from '../shared/contracts';
const namespace = 'filepilot:v1:';
async function invoke<T>(name: string, ...args: unknown[]): Promise<T> {
  const result = await ipcRenderer.invoke(namespace + name, args) as { error?: string; data: T };
  if (result.error) throw Error(result.error);
  return result.data;
}
const api: Api = {
  chooseRoot: () => invoke('chooseRoot'),
  createDemo: () => invoke('createDemo'),
  startScan: () => invoke('startScan'),
  makePlan: () => invoke('makePlan'),
  cancelJob: () => invoke('cancelJob'),
  review: (id, rows) => invoke('review', id, rows),
  history: () => invoke('history'),
  inspect: id => invoke('inspect', id),
  acknowledge: id => invoke('acknowledge', id),
  undoPlan: id => invoke('undoPlan', id),
  getSettings: () => invoke('getSettings'),
  saveSettings: (revision, options) => invoke('saveSettings', revision, options),
  onProgress(callback) {
    const listener = (_event: unknown, progress: Progress) => callback(progress);
    ipcRenderer.on(namespace + 'progress', listener);
    return () => ipcRenderer.removeListener(namespace + 'progress', listener);
  },
};
contextBridge.exposeInMainWorld('filepilot', Object.freeze(api));
