import { execFile } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);
export type Fingerprint = { id: string; bytes: string; created: string; modified: string; flags: number; hash: string | null };
export type Grant = { path: string; id: string; demo: boolean };
export type NativeRow = { name: string; file?: Fingerprint; error?: string };
const bundled = typeof process.resourcesPath === 'string' && basename(dirname(__dirname)) === 'app.asar';
export const nativePath = bundled
  ? join(process.resourcesPath, 'native', 'FilePilot.Windows.exe')
  : join(__dirname, '..', 'build-native', 'FilePilot.Windows.exe');

export async function native<T>(action: string, path: string, args: string[] = [], signal?: AbortSignal): Promise<T> {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 is required.');
  try {
    const result = await execute(nativePath, [action, path, ...args], { windowsHide: true, maxBuffer: 16 * 1024 * 1024, signal });
    return JSON.parse(result.stdout) as T;
  } catch (error) {
    const failure = error as { stdout?: string; code?: string };
    if (signal?.aborted) throw Error('Canceled');
    if (failure.code === 'ENOENT') throw Error(bundled
      ? 'The packaged Windows filesystem helper is missing.'
      : 'Windows filesystem helper is unavailable. Run npm run native.');
    let code: string | undefined;
    try { code = (JSON.parse(failure.stdout ?? '') as { error?: string }).error; } catch { /* helper stopped */ }
    throw Error(code && /^[A-Z0-9_]+$/.test(code) ? code : 'RECOVERY_REQUIRED');
  }
}
export const nativeOn = <T>(action: string, root: Grant, args: string[] = [], signal?: AbortSignal) =>
  native<T>(action, root.path, [root.id, ...args], signal);

export const same = (a: Fingerprint, b: Fingerprint) =>
  a.id === b.id && a.bytes === b.bytes && a.created === b.created && a.modified === b.modified && a.flags === b.flags &&
  (!a.hash || !b.hash || a.hash === b.hash);
