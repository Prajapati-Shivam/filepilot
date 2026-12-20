import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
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
const entries = [
  ['alpha.pdf', 'AAAA'], ['copy.PDF', 'AAAA'], ['photo.png', 'BBBB'],
  ['clip.mp4', 'CCCCCCCC'], ['song.mp3', 'DDD'], ['bundle.zip', 'EEEEEE'],
  ['setup.exe', 'FFFFFFF'], ['notes.txt', 'GGGGG'], ['mystery.zzz', 'HH'],
  ['private.txt', 'III'], ['partial.crdownload', 'JJ'],
  ['Documents/ALPHA.PDF', 'K'], ['Nested/untouched.txt', 'L'],
];
export async function createDemo() {
  const temp = resolve(tmpdir());
  const repo = resolve(__dirname, '..').toUpperCase();
  if ((temp.toUpperCase() + '\\').startsWith(repo + '\\')) throw Error('Temporary storage points inside the repository.');
  const folder = await mkdtemp(join(temp, 'FilePilot-demo-'));
  await mkdir(join(folder, 'Documents'));
  await mkdir(join(folder, 'Nested'));
  for (const [name, content] of entries) await writeFile(join(folder, name), content, { flag: 'wx' });
  return folder;
}
