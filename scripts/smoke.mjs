import { _electron as electron } from 'playwright';
import binary from 'electron';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const temp = resolve(tmpdir());
const isolated = mkdtempSync(join(temp, 'FilePilot-smoke-'));
const cleanup = new Set([isolated]);
async function start() {
  const app = await electron.launch({
    executablePath: binary, args: ['.', '--user-data-dir=' + join(isolated, 'electron')],
    env: { ...process.env, LOCALAPPDATA: isolated },
  });
  await app.evaluate(({ dialog }) => {
    // Test driver controls confirmation. The production IPC and native helper still run.
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
  });
  return app;
}
function inventory(path) {
  return Object.fromEntries(readdirSync(path, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => {
      const full = join(entry.parentPath, entry.name);
      return [full.slice(path.length + 1).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(full)).digest('hex')];
    }));
}
let app;
try {
  app = await start();
  let page = await app.firstWindow();
  await page.getByRole('heading', { name: 'Folder overview' }).waitFor();
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  assert.equal(await page.evaluate(() => typeof window.filepilot.invoke), 'undefined');
  assert.equal(await page.evaluate(async () => {
    try { await window.filepilot.review('bad', []); return false; } catch { return true; }
  }), true);
  console.log('PASS: Electron shell loaded with isolated preload and rejected malformed review');
  await page.getByRole('button', { name: 'Try demo' }).click();
  await page.getByRole('button', { name: 'Scan folder' }).and(page.locator(':enabled')).waitFor();
  const demoName = await page.locator('.scope span').innerText();
  assert.match(demoName, /^FilePilot-demo-[a-zA-Z0-9]+$/);
  const demo = join(temp, demoName);
  cleanup.add(demo);
  const before = inventory(demo);
  assert.equal(Object.keys(before).length, 13);
  await page.getByRole('button', { name: 'Scan folder' }).click();
  await page.getByText('43 B', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Duplicates', exact: true }).click();
  await page.getByText('2 copies · 4 B each').waitFor();
  await page.getByText('2 copies · 4 B each').click();
  await page.getByText('copy.PDF', { exact: true }).waitFor();
  console.log('PASS: synthetic inventory 13 files, nine inventoried, 43 bytes, one exact duplicate pair');
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await page.getByRole('button', { name: 'Build preview' }).click();
  await page.getByText('7 ready · 7 selected (up to 100)').waitFor();
  await page.getByText('Destination exists', { exact: true }).waitFor();
  assert.deepEqual(inventory(demo), before);
  assert.equal(existsSync(join(demo, 'Work')), false);
  await page.getByRole('checkbox', { name: 'Select setup.exe' }).uncheck();
  if (process.env.FILEPILOT_SCREENSHOT) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: process.env.FILEPILOT_SCREENSHOT });
  }
  console.log('PASS: dry run left fixture unchanged; skipped collision; six selected');
  await page.getByRole('button', { name: 'Review moves' }).click();
  await page.getByText('6 of 6 file operations verified.').waitFor({ timeout: 25000 });
  const after = { ...before };
  for (const [file, folder] of [['copy.PDF', 'Documents'], ['photo.png', 'Images'], ['clip.mp4', 'Videos'],
    ['song.mp3', 'Audio'], ['bundle.zip', 'Archives'], ['notes.txt', 'Work']]) {
    after[folder + '/' + file] = after[file];
    delete after[file];
  }
  assert.deepEqual(inventory(demo), after);
  console.log('PASS: six approved moves preserved all 13 file hashes and collision content');
  await app.close();
  app = await start();
  page = await app.firstWindow();
  // Explicitly reselect the registered synthetic folder after restarting.
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
  }, demo);
  await page.getByRole('button', { name: 'Choose folder' }).click();
  await page.getByRole('button', { name: 'Scan folder' }).and(page.locator(':enabled')).waitFor();
  await page.locator('.scope').getByText('Demo', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('summary').first().click();
  await page.getByRole('button', { name: 'Preview undo' }).click();
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
  });
  await page.getByRole('button', { name: 'Review undo' }).click();
  await page.getByRole('alert').getByText('No changes. Confirmation canceled.').waitFor();
  await page.getByText('No active preview', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Review undo' }).count(), 0);
  assert.deepEqual(inventory(demo), after);
  console.log('PASS: canceling undo cleared the plan and preserved all moved paths and digests');
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
  });
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('summary').first().click();
  await page.getByRole('button', { name: 'Preview undo' }).click();
  await page.getByRole('button', { name: 'Review undo' }).click();
  await page.getByText('6 of 6 file operations verified.').waitFor({ timeout: 25000 });
  assert.deepEqual(inventory(demo), before);
  console.log('PASS: restart loaded history and undo restored all original file paths and hashes');
} finally {
  if (app) await app.close();
  for (const folder of cleanup) {
    if (dirname(folder) === temp && /^(FilePilot-demo-|FilePilot-smoke-)/.test(folder.slice(temp.length + 1))) rmSync(folder, { recursive: true, force: true });
  }
}
