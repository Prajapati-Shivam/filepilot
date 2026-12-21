import { randomUUID } from 'node:crypto';
import { native } from './windows';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Options } from '../shared/contracts';

export const demoOptions: Options = {
  theme: 'system', exclusions: ['private.txt'],
  rules: [
    { name: 'Work notes', enabled: true, condition: { kind: 'pattern', value: 'notes*' }, destination: 'Work' },
    { name: 'Text files', enabled: true, condition: { kind: 'extension', value: 'txt' }, destination: 'Text' },
  ],
};
export async function createDemo() {
  const temp = resolve(tmpdir());
  const repo = resolve(__dirname, '..').toUpperCase();
  if ((temp.toUpperCase() + '\\').startsWith(repo + '\\')) throw Error('Temporary storage points inside the repository.');
  const name = 'FilePilot-demo-' + randomUUID().replaceAll('-', '');
  const { id } = await native<{ id: string }>('demo', temp, [name]);
  return { path: join(temp, name), id };
}
