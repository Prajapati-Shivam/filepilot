import { open, mkdir, rename, writeFile, readFile, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Workspace } from '../src/main/workspace';
import { Journal } from '../src/main/journal';
import { nativeOn, type Fingerprint } from '../src/main/windows';
import { fixture, inventory } from './helpers/fixture';
import type { Options, Progress } from '../src/shared/contracts';

vi.mock('../src/main/windows', async importOriginal => ({
  ...await importOriginal<typeof import('../src/main/windows')>(), nativeOn: vi.fn(),
}));
vi.mock('node:fs/promises', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return { ...actual, open: vi.fn(actual.open) };
});

const adapter = vi.mocked(nativeOn);
const fileOpen = vi.mocked(open);
const settings: Options = { theme: 'system', exclusions: [], rules: [] };
const fp = (id: string): Fingerprint => ({ id, bytes: '4', created: '0', modified: '0', flags: 32, hash: id });
let data: Awaited<ReturnType<typeof fixture>>;
let workspace: Workspace;
let journal: Journal;
let historyPath: string;
let progress: Progress[];

beforeEach(async () => {
  data = await fixture();
  historyPath = join(data.base, 'history.jsonl');
  journal = new Journal(historyPath);
  progress = [];
  workspace = new Workspace(journal, event => progress.push(event));
  workspace.reset({ demo: false, path: data.root, id: 'selected' });
  for (const name of ['first.txt', 'second.txt']) await writeFile(join(data.root, name), 'file');
  await mkdir(join(data.root, 'Documents'));
  adapter.mockImplementation(async (action, _root, args) => {
    switch (action) {
      case 'scan': return { complete: true, rows: ['first.txt', 'second.txt'].map(name => ({ name, file: fp(name) })) };
      case 'hash': return fp(args?.[1] ?? '');
      case 'probe': return { occupied: false, parent: 'Documents' };
      case 'original': return { occupied: false };
      default: throw Error('Unexpected adapter action ' + action);
    }
  });
});
afterEach(async () => {
  adapter.mockReset();
  fileOpen.mockReset();
  await data?.close();
});
async function plan() {
  await workspace.scan(settings);
  return workspace.preview(settings);
}
const diskFull = () => Object.assign(Error('Synthetic disk full'), { code: 'ENOSPC' });

test('scan permission denial reports an error and prevents preview', async () => {
  const before = await inventory(data.root);
  adapter.mockRejectedValueOnce(Error('WINDOWS_5'));
  await expect(workspace.scan(settings)).rejects.toThrow('WINDOWS_5');
  await expect(workspace.preview(settings)).rejects.toThrow('Complete a fresh scan');
  expect(await inventory(data.root)).toEqual(before);
});

test('scan cancellation aborts a waiting adapter and returns an incomplete snapshot', async () => {
  const before = await inventory(data.root);
  adapter.mockImplementationOnce(async (_action, _root, _args, signal) =>
    new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(Error('Canceled')), { once: true })));
  const scan = workspace.scan(settings);
  workspace.cancel?.abort();
  expect(await scan).toMatchObject({ complete: false, rows: [] });
  expect(progress.map(event => event.phase)).toContain('Reading folder');
  await expect(workspace.preview(settings)).rejects.toThrow('Complete a fresh scan');
  expect(await inventory(data.root)).toEqual(before);
});

test('a file that changes during hashing stays out of the duplicate group', async () => {
  const before = await inventory(data.root);
  adapter.mockImplementation(async (action, _root, args) => {
    if (action === 'scan') return { complete: true, rows: [
      { name: 'first.txt', file: fp('same') },
      { name: 'second.txt', file: fp('same') },
    ] };
    if (args?.[1] === 'second.txt') throw Error('CHANGED_FILE');
    return fp('same');
  });
  const scan = await workspace.scan(settings);
  expect(scan.duplicates).toEqual([]);
  expect(scan.skipped).toContainEqual({ name: 'second.txt', reason: 'CHANGED_FILE' });
  expect(await inventory(data.root)).toEqual(before);
});

test('preview twice, duplicate selection and selection of an unknown row leave paths and content untouched', async () => {
  const before = await inventory(data.root);
  const first = await plan();
  const second = await workspace.preview(settings);
  expect(second.rows).toEqual(first.rows);
  await expect(workspace.apply(first.id, [first.rows[0].id])).rejects.toThrow('expired');
  await expect(workspace.apply(second.id, [second.rows[0].id, second.rows[0].id])).rejects.toThrow('Repeated selection');
  await expect(workspace.apply(second.id, ['unknown-row'])).rejects.toThrow('Only ready rows');
  expect(adapter.mock.calls.filter(([action]) => ['create', 'move', 'undo'].includes(action))).toEqual([]);
  expect(await inventory(data.root)).toEqual(before);
});

test('ENOSPC before intent stops the adapter before any mutation', async () => {
  const before = await inventory(data.root);
  const preview = await plan();
  fileOpen.mockRejectedValueOnce(diskFull());
  const result = await workspace.apply(preview.id, preview.rows.map(row => row.id));
  expect(result.map(row => row.outcome)).toEqual(['History could not be saved. File operations are paused.', 'Stopped for recovery']);
  expect(adapter.mock.calls.filter(([action]) => ['create', 'move', 'undo'].includes(action))).toEqual([]);
  expect(await inventory(data.root)).toEqual(before);
});

test('restart reconciles a rename when its result append runs out of space', async () => {
  const before = await inventory(data.root);
  const preview = await plan();
  adapter.mockImplementationOnce(async (action, _root, args) => {
    expect(action).toBe('move');
    await rename(join(data.root, args![1]), join(data.root, 'Documents', args![1]));
    fileOpen.mockRejectedValueOnce(diskFull());
    return { file: fp(args![1]) };
  });
  const outcomes = await workspace.apply(preview.id, preview.rows.map(row => row.id));
  expect(outcomes.map(row => row.outcome)).toEqual(['Needs inspection', 'Stopped for recovery']);
  const expected: Record<string, string> = { ...before, 'Documents/first.txt': before['first.txt'] };
  delete expected['first.txt'];
  expect(await inventory(data.root)).toEqual(expected);

  const replay = new Journal(historyPath);
  await replay.load();
  const restarted = new Workspace(replay, () => {});
  restarted.reset(workspace.root);
  const batch = restarted.history()[0];
  expect(batch).toMatchObject({ pending: true, undoable: false });
  expect(batch.outcomes.map(r => r.outcome)).toEqual(['Needs inspection', 'Interrupted before file operation']);
  adapter.mockImplementation(async (action) => {
    if (action === 'original') return { occupied: false };
    if (action === 'probe') return { occupied: true, parent: 'Documents' };
    if (action === 'hash') return fp('first.txt');
    throw Error('Unexpected adapter mutation');
  });
  expect(await restarted.inspect(batch.id, settings)).toMatchObject([{ name: 'first.txt', outcome: 'Matching file at the child location.' }]);
  await restarted.acknowledge(batch.id, settings);
  expect(restarted.history()[0]).toMatchObject({ pending: false, undoable: false });
  expect(await inventory(data.root)).toEqual(expected);
});

test('canceling after the first rename preserves the unstarted row', async () => {
  const before = await inventory(data.root);
  const preview = await plan();
  adapter.mockImplementationOnce(async (action, _root, args) => {
    expect(action).toBe('move');
    await rename(join(data.root, args![1]), join(data.root, 'Documents', args![1]));
    workspace.cancel?.abort();
    return { file: fp(args![1]) };
  });
  const outcomes = await workspace.apply(preview.id, preview.rows.map(row => row.id));
  expect(outcomes.map(row => row.outcome)).toEqual(['Moved', 'Canceled']);
  const replay = new Journal(historyPath);
  await replay.load();
  expect(replay.list()[0].outcomes.map(r => r.outcome)).toEqual(['Moved', 'Canceled']);
  expect(replay.intents()).toHaveLength(1);
  const expected: Record<string, string> = { ...before, 'Documents/first.txt': before['first.txt'] };
  delete expected['first.txt'];
  expect(await inventory(data.root)).toEqual(expected);
});

test('recovery preserves both endpoints and keeps ambiguous work pending', async () => {
  await writeFile(join(data.root, 'Documents', 'first.txt'), 'other file');
  const before = await inventory(data.root);
  await journal.append({ type: 'intent', op: 'pending', batch: 'batch', root: 'selected',
    leaf: 'first.txt', child: 'Documents', parent: 'Documents', before: fp('first.txt'),
    reverse: false, when: '2026-01-01T00:00:00.000Z' });
  const replay = new Journal(historyPath);
  await replay.load();
  const restarted = new Workspace(replay, () => {});
  restarted.reset(workspace.root);
  adapter.mockResolvedValueOnce({ occupied: true }).mockResolvedValueOnce({ occupied: true, parent: 'Documents' });
  expect(await restarted.inspect('batch', settings)).toMatchObject([{ outcome: 'Unresolved. Keep all existing files.' }]);
  adapter.mockResolvedValueOnce({ occupied: true }).mockResolvedValueOnce({ occupied: true, parent: 'Documents' });
  await restarted.acknowledge('batch', settings);
  expect(restarted.history()[0]).toMatchObject({ pending: true, undoable: false });
  expect(await inventory(data.root)).toEqual(before);
});

test.each([false, true])('recovery rechecks exclusions even after inspection, reverse=%s', async reverse => {
  const before = await inventory(data.root);
  await journal.append({ type: 'intent', op: 'pending', batch: 'batch', root: 'selected', reverse,
    leaf: 'first.txt', child: 'Documents', parent: 'Documents', before: fp('first.txt'), when: 'now' });
  adapter.mockResolvedValueOnce({ occupied: true }).mockResolvedValueOnce({ occupied: false, parent: 'Documents' });
  expect((await workspace.inspect('batch', settings))[0].outcome).toMatch(/^Matching/);
  adapter.mockClear();
  const excluded = { ...settings, exclusions: ['FIRST.*'] };
  await workspace.acknowledge('batch', excluded);
  expect((await workspace.inspect('batch', excluded))[0].outcome).toContain('Excluded');
  expect(adapter).not.toHaveBeenCalled();
  expect(journal.pending('selected')).toHaveLength(1);
  expect(await inventory(data.root)).toEqual(before);
});

test('unsupported recovery entries never reach the adapter', async () => {
  await journal.append({ type: 'intent', op: 'unknown', batch: 'batch', root: 'selected', reverse: false,
    leaf: 'unknown.zzz', child: 'Documents', parent: 'Documents', before: fp('unknown.zzz'), when: 'now' });
  await workspace.acknowledge('batch', settings);
  expect(adapter).not.toHaveBeenCalled();
  expect(journal.pending('selected')).toHaveLength(1);
});

test('access denied before folder creation leaves a durable per-file outcome', async () => {
  const before = await inventory(data.root);
  await workspace.scan(settings);
  adapter.mockImplementation(async (action, _root, args) => {
    if (action === 'probe') return { occupied: false, parent: '' };
    if (action === 'hash') return fp(args![1]);
    throw Error('Unexpected adapter mutation');
  });
  const preview = await workspace.preview(settings);
  adapter.mockResolvedValueOnce({ occupied: false, parent: '' }).mockRejectedValueOnce(Error('WINDOWS_5'));
  const outcome = await workspace.apply(preview.id, [preview.rows[0].id]);
  expect(outcome[0].outcome).toBe('WINDOWS_5');
  expect(await inventory(data.root)).toEqual(before);
  const restart = new Journal(historyPath);
  await restart.load();
  expect(restart.list()[0]?.outcomes).toMatchObject([{ name: 'first.txt', outcome: 'WINDOWS_5' }]);
  expect(restart.list()).toMatchObject([{ pending: false, undoable: false }]);
  expect(restart.pending('selected')).toEqual([]);
  expect(restart.healthy).toBe(true);
  expect(adapter.mock.calls.filter(([action]) => ['create', 'move', 'undo'].includes(action))).toEqual([]);
});

test('a failed refusal append stops later rows without touching either source', async () => {
  const before = await inventory(data.root);
  await workspace.scan(settings);
  adapter.mockImplementation(async (action, _root, args) => {
    if (action === 'probe') return { occupied: false, parent: '' };
    if (action === 'hash') return fp(args![1]);
    throw Error('Unexpected adapter mutation');
  });
  const preview = await workspace.preview(settings);
  adapter.mockImplementationOnce(async () => {
    fileOpen.mockRejectedValueOnce(diskFull());
    throw Error('WINDOWS_5');
  });
  const outcomes = await workspace.apply(preview.id, preview.rows.map(row => row.id));
  expect(outcomes.map(row => row.outcome)).toEqual([
    'History could not be saved. File operations are paused.', 'Stopped for recovery',
  ]);
  expect(journal.healthy).toBe(false);
  expect(await inventory(data.root)).toEqual(before);
  expect(adapter.mock.calls.filter(([action]) => ['create', 'move', 'undo'].includes(action))).toEqual([]);
});

test('cancellation while syncing selection records every row without a file intent', async () => {
  const before = await inventory(data.root);
  const preview = await plan();
  const running = workspace.apply(preview.id, preview.rows.map(row => row.id));
  workspace.cancel?.abort();
  await running;
  const replay = new Journal(historyPath);
  await replay.load();
  expect(replay.list()[0].outcomes.map(r => r.outcome)).toEqual(['Canceled', 'Canceled']);
  expect(replay.intents()).toEqual([]);
  expect(await inventory(data.root)).toEqual(before);
});

test.each(['missing', 'replaced', 'shortened', 'missing checkpoint'])('%s active history blocks writes and restart', async fault => {
  const before = await inventory(data.root);
  await journal.append({ type: 'skipped', batch: 'previous', op: 'previous', root: 'selected',
    when: 'now', leaf: 'old.txt', reverse: false, reason: 'Canceled' });
  const preview = await plan();
  const marker = historyPath + '.checkpoint';
  if (fault === 'missing checkpoint') await rename(marker, marker + '.old');
  else if (fault === 'shortened') await truncate(historyPath, 0);
  else {
    await rename(historyPath, historyPath + '.old');
    if (fault === 'replaced') await writeFile(historyPath, await readFile(historyPath + '.old'));
  }
  const outcomes = await workspace.apply(preview.id, preview.rows.map(row => row.id));
  expect(outcomes[0].outcome).toContain('paused');
  expect(journal.healthy).toBe(false);
  expect(adapter.mock.calls.some(([action]) => ['create', 'move', 'undo'].includes(action))).toBe(false);
  const replay = new Journal(historyPath);
  await replay.load();
  expect(replay.healthy).toBe(false);
  if (fault === 'missing') await expect(readFile(historyPath)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await inventory(data.root)).toEqual(before);
});

test('loss between intent and result blocks success and later rows', async () => {
  const before = await inventory(data.root);
  const preview = await plan();
  adapter.mockImplementationOnce(async action => {
    expect(action).toBe('move');
    await rename(historyPath, historyPath + '.old');
    return { file: fp('first.txt') };
  });
  const result = await workspace.apply(preview.id, preview.rows.map(row => row.id));
  expect(result.map(r => r.outcome)).toEqual(['Needs inspection', 'Stopped for recovery']);
  expect(journal.healthy).toBe(false);
  expect(await inventory(data.root)).toEqual(before);
});
