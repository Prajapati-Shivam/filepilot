import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

export async function fixture() {
  const temp = await realpath(tmpdir());
  const repository = (await realpath(process.cwd())).toLowerCase();
  const tempLower = temp.toLowerCase();
  if (tempLower === repository || tempLower.startsWith(repository + sep)) throw Error('Temporary root overlaps checkout');
  const base = await mkdtemp(join(temp, 'FilePilot-QA-'));
  const root = join(base, 'selected');
  await mkdir(root);
  return {
    base, root,
    async close() {
      if (dirname(base) !== temp || !/^FilePilot-QA-[a-zA-Z0-9]+$/.test(basename(base)) ||
        await realpath(base) !== base || (await lstat(base)).isSymbolicLink()) throw Error('Unverified fixture cleanup');
      await rm(base, { recursive: true, maxRetries: 3 });
    },
  };
}

export async function inventory(root: string) {
  const entries: Record<string, string> = {};
  async function walk(path: string) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const absolute = resolve(path, entry.name);
      const key = relative(root, absolute).split(sep).join('/');
      if (entry.isSymbolicLink()) entries[key] = 'link';
      else if (entry.isDirectory()) {
        entries[key] = 'directory';
        await walk(absolute);
      } else if (entry.isFile()) {
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(absolute)) hash.update(chunk);
        entries[key] = hash.digest('hex');
      }
    }
  }
  await walk(root);
  return entries;
}
