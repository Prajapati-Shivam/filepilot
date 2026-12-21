import { mkdtemp, appendFile, rm, readFile, writeFile, truncate } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fixture as makeFixture } from './helpers/fixture';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { Journal, type Intent } from '../src/main/journal';

test('legacy history is preserved and a rollback to an older complete prefix is detected', async () => {
  const data = await makeFixture();
  try {
    const path = join(data.base, 'history.jsonl');
    const skip = { type: 'skipped' as const, op: 'one', batch: 'old', root: 'root',
      leaf: 'first.txt', when: 'now', reverse: false, reason: 'Canceled' };
    const payload = JSON.stringify(skip);
    const legacy = JSON.stringify({ seq: 1, payload, sum: createHash('sha256').update(payload).digest('hex') }) + '\n';
    await writeFile(path, legacy);
    const migrated = new Journal(path);
    await migrated.load();
    expect(migrated.healthy).toBe(true);
    expect(await readFile(path, 'utf8')).toBe(legacy);
    await migrated.append({ ...skip, batch: 'new', op: 'two' });
    const restart = new Journal(path);
    await restart.load();
    expect(restart.healthy).toBe(true);
    expect(restart.list().map(b => b.id)).toEqual(['new', 'old']);
    await truncate(path, Buffer.byteLength(legacy));
    const damaged = new Journal(path);
    await damaged.load();
    expect(damaged.healthy).toBe(false);
    expect(await readFile(path, 'utf8')).toBe(legacy);
  } finally { await data.close(); }
});

test('one synced selection ahead of its checkpoint replays without authorizing undo or recovery', async () => {
  const data = await makeFixture();
  try {
    const path = join(data.base, 'history.jsonl');
    const journal = new Journal(path);
    await journal.load();
    const checkpoint = await readFile(path + '.checkpoint');
    await journal.append({ type: 'selection', batch: 'batch', root: 'root', when: 'now',
      reverse: false, rows: [{ op: 'row', leaf: 'test.txt' }] });
    await writeFile(path + '.checkpoint', checkpoint);
    const replay = new Journal(path);
    await replay.load();
    expect(replay.healthy).toBe(true);
    expect(replay.list()).toMatchObject([{ pending: false, undoable: false,
      outcomes: [{ outcome: 'Interrupted before file operation' }] }]);
    expect(await readFile(path + '.checkpoint')).not.toEqual(checkpoint);
  } finally { await data.close(); }
});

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
