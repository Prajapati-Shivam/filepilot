import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, open, rename, symlink, writeFile } from 'node:fs/promises';
import { join, parse, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { Journal } from '../src/main/journal';
import { Workspace } from '../src/main/workspace';
import { native } from '../src/main/windows';
import { demoOptions } from '../src/main/demo';
import { fixture, inventory } from './helpers/fixture';

// Vitest imports the application from src/main, while Electron resolves this
// path from dist. Adjust only the executable path when running from source.
vi.mock('node:child_process', async importOriginal => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  const { resolve } = await import('node:path');
  const { promisify } = await import('node:util');
  const invoke = promisify(actual.execFile);
  const executable = resolve('build-native/FilePilot.Windows.exe');
  return { ...actual, execFile: Object.assign(actual.execFile.bind(null), {
    [promisify.custom]: (file: string, args: string[], settings: object) =>
      invoke(file.endsWith('FilePilot.Windows.exe') ? executable : file, args, settings),
  }) };
});

const enabled = process.platform === 'win32' && process.arch === 'x64' && process.env.FILEPILOT_NATIVE_TESTS === '1';
const settings = { ...demoOptions, rules: [] };
type Fixture = Awaited<ReturnType<typeof fixture>>;
let data: Fixture;
let workspace: Workspace;
let journal: Journal;
let tools: Fixture;
let lockHelper: string;

async function select() {
  const { id } = await native<{ id: string }>('root', data.root);
  workspace.reset({ id, path: data.root, demo: false });
}
async function preview() {
  await workspace.scan(settings);
  return workspace.preview(settings);
}
async function lock(path: string) {
  const child = spawn(lockHelper, [path],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout });
  try {
    const signal = await Promise.race([once(lines, 'line'), closed.then(() => ['helper exited'])]);
    expect(signal[0]).toBe('locked');
  }
  catch (error) { child.kill(); await closed; throw error; }
  return async () => { child.stdin.end('\n'); await closed; lines.close(); };
}

describe.skipIf(!enabled)('Windows NTFS fixture', () => {
  beforeAll(async () => {
    tools = await fixture();
    lockHelper = join(tools.base, 'LockFixture.exe');
    const compiler = join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    await promisify(execFile)(compiler, ['/nologo', '/platform:x64', '/out:' + lockHelper, resolve('tests/helpers/LockFixture.cs')]);
  });
  afterAll(async () => { await tools?.close(); });
  beforeEach(async () => {
    data = await fixture();
    journal = new Journal(join(data.base, 'history.jsonl'));
    workspace = new Workspace(journal, () => {});
    await select();
  });
  afterEach(async () => { await data?.close(); });

  test('a reparse-point temporary parent is rejected before creating demo content', async () => {
    const redirected = join(data.base, 'redirected');
    await symlink(data.root, redirected, 'junction');
    const before = await inventory(data.base);
    await expect(native('demo', redirected, ['FilePilot-demo-' + 'a'.repeat(32)])).rejects.toThrow();
    expect(await inventory(data.base)).toEqual(before);
  });

  test('empty scans succeed and a vanished root is an error', async () => {
    expect(await workspace.scan(settings)).toMatchObject({ complete: true, rows: [], skipped: [] });
    await rename(data.root, join(data.base, 'retired'));
    await expect(workspace.scan(settings)).rejects.toThrow();
    await expect(workspace.preview(settings)).rejects.toThrow('Complete a fresh scan');
  });

  test('rejects a volume root and skips hidden, system, temporary, nested and reparse entries', async () => {
    await expect(native('root', parse(data.root).root)).rejects.toThrow('UNSUPPORTED_VOLUME');
    const outside = join(data.base, 'outside');
    await mkdir(outside);
    await mkdir(join(data.root, 'nested'));
    await writeFile(join(outside, 'sentinel.txt'), 'outside');
    await writeFile(join(data.root, 'nested', 'nested.txt'), 'nested');
    await writeFile(join(data.root, '資料.TXT'), 'visible');
    await writeFile(join(data.root, 'hidden.txt'), 'hidden');
    await writeFile(join(data.root, 'protected.txt'), 'system');
    await writeFile(join(data.root, 'example.crdownload'), 'temporary');
    const attrib = promisify(execFile);
    await attrib('attrib.exe', ['+H', join(data.root, 'hidden.txt')]);
    await attrib('attrib.exe', ['+S', join(data.root, 'protected.txt')]);
    await symlink(outside, join(data.root, 'junction'), 'junction');
    await expect(native('root', join(data.root, 'junction'))).rejects.toThrow();
    const before = await inventory(data.base);
    const scan = await workspace.scan(settings);
    expect(scan.rows.map(file => file.name)).toEqual(['資料.TXT']);
    expect(scan.skipped.map(file => file.name).sort()).toEqual(['example.crdownload', 'hidden.txt', 'junction', 'protected.txt']);
    expect(await inventory(data.base)).toEqual(before);
  });

  test('caps enumeration at 10,000 entries and disables incomplete preview', async () => {
    for (let first = 0; first < 10001; first += 50) {
      await Promise.all(Array.from({ length: Math.min(50, 10001 - first) }, (_, offset) =>
        writeFile(join(data.root, (first + offset).toString().padStart(5, '0') + '.unknown'), '')));
    }
    const started = performance.now();
    const scan = await workspace.scan(settings);
    console.log('QA: 10,001-entry scan took ' + Math.round(performance.now() - started) + ' ms after fixture setup');
    expect(scan.rows.length).toBe(10000);
    expect(scan.complete).toBe(false);
    await expect(workspace.preview(settings)).rejects.toThrow('Complete a fresh scan');
    const inFlight = workspace.scan(settings);
    workspace.cancel?.abort();
    expect((await inFlight).complete).toBe(false);
    await expect(workspace.preview(settings)).rejects.toThrow('Complete a fresh scan');
  }, 45000);

  test('maps empty and large duplicate content, ignoring equal-size different bytes', async () => {
    for (const [name, body] of [['zero.txt', ''], ['empty.txt', ''], ['large.txt', 'A'], ['copy.txt', 'A'], ['different.txt', 'B']]) {
      const file = await open(join(data.root, name), 'wx');
      try {
        if (body) { await file.truncate(8 * 1024 * 1024); await file.write(body, 0, 'utf8'); }
      } finally { await file.close(); }
    }
    const before = await inventory(data.root);
    const scan = await workspace.scan(settings);
    expect(scan.duplicates.map(group => group.map(file => file.name).sort()).sort()).toEqual([
      ['copy.txt', 'large.txt'], ['empty.txt', 'zero.txt'],
    ]);
    expect(await inventory(data.root)).toEqual(before);
  });

  test('a real file lock blocks hashing and prevents a planned move', async () => {
    await mkdir(join(data.root, 'Documents'));
    await writeFile(join(data.root, 'locked.txt'), 'same');
    await writeFile(join(data.root, 'peer.txt'), 'same');
    const plan = await preview();
    const row = plan.rows.find(file => file.name === 'locked.txt')!;
    const before = await inventory(data.root);
    const release = await lock(join(data.root, 'locked.txt'));
    try {
      const result = await workspace.apply(plan.id, [row.id]);
      expect(result[0].outcome).toBe('WINDOWS_32');
      const scan = await workspace.scan(settings);
      expect(scan.duplicates).toEqual([]);
      expect(scan.skipped).toContainEqual({ name: 'locked.txt', reason: 'WINDOWS_32' });
    } finally { await release(); }
    expect(await inventory(data.root)).toEqual(before);
  }, 20000);

  test('a late case collision, changed source and missing source preserve remaining content', async () => {
    await mkdir(join(data.root, 'Documents'));
    for (const name of ['a.txt', 'b.txt', 'c.txt', 'd.txt']) await writeFile(join(data.root, name), 'first');
    const plan = await preview();
    await writeFile(join(data.root, 'Documents', 'A.TXT'), 'occupied');
    await writeFile(join(data.root, 'b.txt'), 'later');
    await rename(join(data.root, 'c.txt'), join(data.base, 'c.txt'));
    const before = await inventory(data.root);
    const outcomes = await workspace.apply(plan.id, plan.rows.map(row => row.id));
    const expected: Record<string, string> = { ...before, 'Documents/d.txt': before['d.txt'] };
    delete expected['d.txt'];
    expect(await inventory(data.root)).toEqual(expected);
    expect(outcomes.map(row => row.outcome)).toEqual(['COLLISION', 'STALE_FILE', 'WINDOWS_2', 'Moved']);
    await expect(workspace.apply(plan.id, plan.rows.map(row => row.id))).rejects.toThrow('expired');
    expect(await inventory(data.root)).toEqual(expected);
  }, 20000);

  test('restart keeps a stale preflight refusal beside a verified move in the same batch', async () => {
    await writeFile(join(data.root, 'a.txt'), 'first');
    await writeFile(join(data.root, 'b.txt'), 'second');
    const plan = await preview();
    await writeFile(join(data.root, 'a.txt'), 'later');
    const before = await inventory(data.root);
    const result = await workspace.apply(plan.id, plan.rows.map(row => row.id));
    expect(result.map(row => row.outcome)).toEqual(['Source changed. Scan again.', 'Moved']);
    const replay = new Journal(join(data.base, 'history.jsonl'));
    await replay.load();
    const [batch] = replay.list();
    expect(batch.outcomes).toMatchObject([
      { name: 'a.txt', outcome: 'Source changed. Scan again.' },
      { name: 'b.txt', outcome: 'Moved' },
    ]);
    expect(batch.pending).toBe(false);
    const restarted = new Workspace(replay, () => {});
    restarted.reset(workspace.root);
    const reverse = await restarted.reverse(batch.id, settings);
    expect(reverse.rows.map(row => row.name)).toEqual(['b.txt']);
    expect(await inventory(data.root)).toEqual({
      'a.txt': before['a.txt'], Documents: 'directory', 'Documents/b.txt': before['b.txt'],
    });
  }, 20000);

  test('replaced destination junction cannot write to its external fixture sentinel', async () => {
    const child = join(data.root, 'Documents');
    const outside = join(data.base, 'outside');
    await mkdir(child);
    await mkdir(outside);
    await writeFile(join(outside, 'sentinel.txt'), 'protected');
    await writeFile(join(data.root, 'sample.txt'), 'selected');
    const plan = await preview();
    const row = plan.rows[0];
    expect(row.status).toBe('ready');
    await rename(child, join(data.base, 'parked'));
    await symlink(outside, child, 'junction');
    const before = await inventory(data.root);
    const outsideBefore = await inventory(outside);
    const result = await workspace.apply(plan.id, [row.id]);
    expect(result[0].outcome).not.toBe('Moved');
    expect(await inventory(data.root)).toEqual(before);
    expect(await inventory(outside)).toEqual(outsideBefore);
  });

  test('replaced source symbolic link is not moved or read as a duplicate', async context => {
    await mkdir(join(data.root, 'Documents'));
    await writeFile(join(data.root, 'sample.txt'), 'selected');
    await writeFile(join(data.base, 'sentinel.txt'), 'protected');
    const plan = await preview();
    await rename(join(data.root, 'sample.txt'), join(data.base, 'parked.txt'));
    try { await symlink(join(data.base, 'sentinel.txt'), join(data.root, 'sample.txt'), 'file'); }
    catch (error) {
      if (['EPERM', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) context.skip('File symlink privilege unavailable');
      else throw error;
    }
    const before = await inventory(data.root);
    const result = await workspace.apply(plan.id, [plan.rows[0].id]);
    expect(result[0].outcome).not.toBe('Moved');
    expect(await inventory(data.root)).toEqual(before);
    const scan = await workspace.scan(settings);
    expect(scan.rows).toEqual([]);
  });

  test('undo skips occupied original, changed destination and missing moved file individually', async () => {
    for (const name of ['occupied.txt', 'changed.txt', 'missing.txt', 'restore.txt']) await writeFile(join(data.root, name), name);
    const plan = await preview();
    expect((await workspace.apply(plan.id, plan.rows.map(row => row.id))).map(row => row.outcome)).toEqual(Array(4).fill('Moved'));
    const batch = workspace.history()[0];
    await writeFile(join(data.root, 'OCCUPIED.TXT'), 'collision');
    await writeFile(join(data.root, 'Documents', 'changed.txt'), 'new bytes');
    await rename(join(data.root, 'Documents', 'missing.txt'), join(data.base, 'parked.txt'));
    const before = await inventory(data.root);
    const reverse = await workspace.reverse(batch.id, settings);
    expect(Object.fromEntries(reverse.rows.map(row => [row.name, row.status]))).toEqual({
      'changed.txt': 'skipped', 'missing.txt': 'skipped', 'occupied.txt': 'conflict', 'restore.txt': 'ready',
    });
    const ready = reverse.rows.find(row => row.status === 'ready')!;
    expect((await workspace.apply(reverse.id, [ready.id]))[0].outcome).toBe('Moved');
    const expected: Record<string, string> = { ...before, 'restore.txt': before['Documents/restore.txt'] };
    delete expected['Documents/restore.txt'];
    expect(await inventory(data.root)).toEqual(expected);
  }, 20000);
});
