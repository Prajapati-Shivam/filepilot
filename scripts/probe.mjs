import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { strict as assert } from 'node:assert';
const temp = resolve(tmpdir());
const fixture = mkdtempSync(join(temp, 'FilePilot-probe-'));
const binary = resolve('build-native/FilePilot.Windows.exe');
function call(action, ...args) {
  try {
    return JSON.parse(execFileSync(binary, [action, fixture, ...args], { encoding: 'utf8', windowsHide: true }));
  } catch (error) {
    throw Error(JSON.parse(error.stdout || '{"error":"HELPER_EXIT"}').error);
  }
}
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
try {
  const { id } = call('root');
  const original = join(fixture, 'sample.txt');
  const moved = join(fixture, 'Documents', 'sample.txt');
  writeFileSync(original, 'synthetic', { flag: 'wx' });
  const before = digest(original);
  const { id: parent } = call('create', id, 'Documents', 'sample.txt');
  const fp = call('hash', id, '', 'sample.txt');
  const args = [id, 'Documents', 'sample.txt', parent, fp.id, fp.created, fp.modified, fp.bytes, fp.hash, String(fp.flags)];
  writeFileSync(join(dirname(moved), 'SAMPLE.TXT'), 'collision', { flag: 'wx' });
  assert.throws(() => call('move', ...args), /COLLISION/);
  assert.equal(digest(original), before);
  assert.equal(readFileSync(moved, 'utf8'), 'collision');
  console.log('PASS: case-insensitive collision preserved both files');
  rmSync(moved);
  const { file: after } = call('move', ...args);
  assert.equal(digest(moved), before);
  assert.throws(() => readFileSync(original), { code: 'ENOENT' });
  console.log('PASS: exclusive move preserved the source digest');
  call('undo', ...args.slice(0, 4), after.id, after.created, after.modified, after.bytes, after.hash, String(after.flags));
  assert.equal(digest(original), before);
  assert.throws(() => readFileSync(moved), { code: 'ENOENT' });
  console.log('PASS: exclusive undo restored the original digest and path');
} finally {
  if (dirname(fixture) === temp && fixture.startsWith(join(temp, 'FilePilot-probe-'))) rmSync(fixture, { recursive: true });
}
