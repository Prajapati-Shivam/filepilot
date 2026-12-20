import { mkdtemp, appendFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { Journal, type Intent } from '../src/main/journal';

test('an interrupted intent survives restart and a torn append blocks writes', async () => {
  const temp = resolve(tmpdir());
  const fixture = await mkdtemp(join(temp, 'FilePilot-journal-'));
  try {
    const path = join(fixture, 'history.jsonl');
    const journal = new Journal(path);
    const intent: Intent = { type: 'intent', batch: 'batch', op: 'move', root: 'root', leaf: 'example.txt',
      child: 'Documents', parent: 'parent', reverse: false, when: '2026-01-01T00:00:00.000Z',
      before: { id: 'id', bytes: '4', modified: '0', created: '0', flags: 32, hash: 'fixture-hash' } };
    await journal.append(intent);
    const restart = new Journal(path);
    await restart.load();
    expect(restart.pending('root')).toEqual([intent]);
    await appendFile(path, '{"torn":');
    const damaged = new Journal(path);
    await damaged.load();
    expect(damaged.healthy).toBe(false);
    expect(damaged.pending('root')).toEqual([intent]);
    await expect(damaged.append({ type: 'result', op: 'move', outcome: 'Moved' })).rejects.toThrow('History is unavailable');
  } finally {
    if (dirname(fixture) === temp && fixture.startsWith(join(temp, 'FilePilot-journal-'))) await rm(fixture, { recursive: true });
  }
});
