import { _electron as electron } from 'playwright';
import executable from 'electron';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';

const temp = realpathSync(tmpdir());
const repository = realpathSync(process.cwd());
assert.notEqual(temp.toLowerCase(), repository.toLowerCase());
assert.equal(temp.toLowerCase().startsWith(repository.toLowerCase() + sep), false);
const isolated = mkdtempSync(join(temp, 'FilePilot-QA-desktop-'));
const scratch = join(isolated, 'fixtures');
mkdirSync(scratch);
let app;
let page;
let failures = 0;
let passed = 0;

function fingerprints(path) {
  return Object.fromEntries(readdirSync(path, { recursive: true, withFileTypes: true }).flatMap(entry => {
    const full = join(entry.parentPath, entry.name);
    if (entry.isDirectory()) return [[full.slice(path.length + 1), 'directory']];
    if (!entry.isFile()) return [];
    return [[full.slice(path.length + 1), createHash('sha256').update(readFileSync(full)).digest('hex')]];
  }));
}

async function start() {
  app = await electron.launch({
    executablePath: executable, args: ['.', '--user-data-dir=' + join(isolated, 'electron')],
    env: { ...process.env, LOCALAPPDATA: isolated, TEMP: scratch, TMP: scratch }, timeout: 15000,
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(7500);
  await page.getByRole('heading', { name: 'Folder overview' }).waitFor();
}
const button = name => page.getByRole('button', { name, exact: true });
async function ready() { await button('Scan folder').and(page.locator(':enabled')).waitFor(); }
async function check(name, run) {
  try { await run(); passed++; console.log('PASS: ' + name); }
  catch (error) {
    failures++;
    console.log('FAIL: ' + name + ' — ' + String(error.message).split('\n')[0]);
  }
}
async function confirmWith(answer) {
  await app.evaluate(({ dialog }, response) => {
    dialog.showMessageBox = async (_window, config) => {
      globalThis.qaDialog = {
        message: config.message, defaultId: config.defaultId, cancelId: config.cancelId,
        hasSyntheticPair: /notes\.txt.*Work\/notes\.txt/.test(config.detail),
      };
      return { response, checkboxChecked: false };
    };
  }, answer);
}
async function demo() {
  await button('Try demo').click();
  await ready();
  const name = await page.locator('.scope span').innerText();
  assert.match(name, /^FilePilot-demo-[a-zA-Z0-9]+$/);
  return join(scratch, name);
}

try {
  await start();
  await check('sandboxed preload, denied location permission and blocked new window', async () => {
    assert.equal(await app.evaluate(() => process.versions.electron),
      JSON.parse(readFileSync('package.json', 'utf8')).devDependencies.electron);
    const result = await page.evaluate(async () => ({
      node: typeof window.require, raw: typeof window.filepilot.invoke,
      popup: window.open('filepilot://app/index.html') === null,
      location: await new Promise(resolve => navigator.geolocation.getCurrentPosition(
        () => resolve('allowed'), e => resolve(e.code), { timeout: 3000 })),
    }));
    assert.deepEqual(result, { node: 'undefined', raw: 'undefined', popup: true, location: 1 });
    assert.equal(app.windows().length, 1);
  });
  const requests = [];
  page.on('request', request => { if (/^https?:/i.test(request.url())) requests.push(request.url()); });
  await check('placeholder, canceled picker and rejected application-storage selection', async () => {
    assert.equal(await button('Scan folder').isDisabled(), true);
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
    });
    await button('Choose folder').click();
    await button('Choose folder').and(page.locator(':enabled')).waitFor();
    assert.equal(await button('Scan folder').isDisabled(), true);
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
    }, isolated);
    await button('Choose folder').click();
    await page.getByRole('alert').getByText('That folder overlaps application storage.').waitFor();
    assert.equal(await button('Scan folder').isDisabled(), true);
  });
  await confirmWith(1);
  const first = await demo();
  const firstBefore = fingerprints(first);
  const second = await demo();
  await check('generating a second demo preserves all first-demo paths and digests', async () => {
    assert.notEqual(second, first);
    assert.deepEqual(fingerprints(first), firstBefore);
    assert.deepEqual(fingerprints(second), firstBefore);
  });

  await check('scan sends progress, exposes filters, and loads the duplicate view offline', async () => {
    await page.evaluate(() => {
      globalThis.qaProgress = [];
      window.filepilot.onProgress(event => globalThis.qaProgress.push(event.phase));
    });
    await button('Scan folder').click();
    await page.getByText('43 B', { exact: true }).waitFor();
    assert.deepEqual((await page.evaluate(() => globalThis.qaProgress)).filter(name => /folder|finished/.test(name)),
      ['Reading folder', 'Scan finished']);
    await button('Files').click();
    await page.getByRole('textbox', { name: 'Search files' }).fill('copy');
    await page.getByText('copy.PDF', { exact: true }).waitFor();
    assert.equal(await page.getByText('alpha.pdf', { exact: true }).count(), 0);
    await button('Duplicates').click();
    await page.getByText('2 copies · 4 B each').waitFor();
    assert.deepEqual(requests, []);
  });

  await button('Overview').click();
  await button('Build preview').click();
  await page.getByText('7 ready · 7 selected (up to 100)').waitFor();
  const before = fingerprints(second);
  await confirmWith(0);
  await check('canceled review uses a Cancel default and preserves every path and digest', async () => {
    await button('Review moves').click();
    await page.getByRole('alert').getByText('No changes. Confirmation canceled.').waitFor();
    const dialog = await app.evaluate(() => globalThis.qaDialog);
    assert.equal(dialog.defaultId, 0);
    assert.equal(dialog.cancelId, 0);
    assert.equal(dialog.hasSyntheticPair, true);
    assert.deepEqual(fingerprints(second), before);
  });
  await check('canceling review removes the expired apply action', async () => {
    const disabled = await button('Review moves').isDisabled();
    if (process.env.FILEPILOT_QA_CANCEL_SCREENSHOT) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: process.env.FILEPILOT_QA_CANCEL_SCREENSHOT });
    }
    if (!disabled) {
      await button('Review moves').click();
      await page.getByRole('alert').getByText('This preview expired. Build a fresh preview.').waitFor();
      assert.deepEqual(fingerprints(second), before);
    }
    assert.ok(disabled, 'Review moves remained enabled after cancellation. A second attempt returned an expired-preview error.');
    await page.getByText('No active preview', { exact: true }).waitFor();
    await button('Build preview').click();
    await page.getByText('7 ready · 7 selected (up to 100)').waitFor();
    assert.equal(await button('Review moves').isEnabled(), true);
    assert.deepEqual(fingerprints(second), before);
  });

  await check('rules save, keyboard focus is visible, and dark styling fits the minimum window width', async () => {
    await button('Settings').click();
    await page.getByLabel('Appearance').selectOption('dark');
    await button('Add rule').click();
    await page.getByLabel('Rule name').fill('Synthetic notes');
    await page.getByLabel('Value', { exact: true }).fill('txt');
    await page.getByLabel('Destination', { exact: true }).fill('Notes');
    await page.getByLabel('Excluded names, one pattern per line').fill('ignore*');
    await button('Save settings').click();
    await page.getByText('Settings saved.', { exact: true }).waitFor();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(700, 550));
    await page.waitForFunction(() => window.outerWidth <= 710);
    await button('Add rule').focus();
    await page.keyboard.press('Tab');
    const keyboard = await page.evaluate(() => {
      const active = document.activeElement;
      return { name: active?.getAttribute('aria-label') ?? active?.closest('label')?.textContent,
        width: getComputedStyle(active).outlineWidth, style: getComputedStyle(active).outlineStyle };
    });
    assert.equal(keyboard.name, 'Rule name');
    assert.ok(parseFloat(keyboard.width) >= 2 && keyboard.style !== 'none', 'Missing visible keyboard focus');
    const layout = await page.evaluate(() => ({
      dark: document.documentElement.dataset.theme,
      width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
    }));
    assert.equal(layout.dark, 'dark');
    assert.ok(layout.scroll <= layout.width + 1, 'Settings overflow the minimum window width');
    if (process.env.FILEPILOT_QA_SCREENSHOT) await page.screenshot({ path: process.env.FILEPILOT_QA_SCREENSHOT });
  });

  await check('the main window cancels renderer navigation away from the entry page', async () => {
    // Inspect the cancellation event directly. A rejected navigation has no load event.
    await app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      globalThis.qaNavigation = new Promise(resolve => {
        contents.once('will-navigate', event => resolve(event.defaultPrevented));
        setTimeout(() => resolve(false), 3000);
      });
    });
    await page.evaluate(() => { window.location.href = 'filepilot://app/blocked.html'; });
    assert.equal(await app.evaluate(() => globalThis.qaNavigation), true);
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getURL()),
      'filepilot://app/index.html');
  });
  await app.close();
  app = undefined;
  await start();
  await check('restart restores rule, exclusion and dark theme', async () => {
    await button('Settings').click();
    await page.getByLabel('Rule name').waitFor();
    assert.equal(await page.getByLabel('Appearance').inputValue(), 'dark');
    assert.equal(await page.getByLabel('Rule name').inputValue(), 'Synthetic notes');
    assert.equal(await page.getByLabel('Destination', { exact: true }).inputValue(), 'Notes');
    assert.equal(await page.getByLabel('Excluded names, one pattern per line').inputValue(), 'ignore*');
  });
  await check('invalid minimum bytes shows a validation error and preserves saved settings', async () => {
    const saved = await page.evaluate(() => window.filepilot.getSettings());
    await page.getByRole('combobox', { name: 'Match' }).selectOption('size');
    await page.getByLabel('Value', { exact: true }).fill('five');
    await button('Save settings').click();
    await page.getByRole('alert').getByText('Invalid selection or settings. Check the input and try again.').waitFor();
    assert.deepEqual(await page.evaluate(() => window.filepilot.getSettings()), saved);
  });
  const settingsFile = join(isolated, 'FilePilot', 'settings.json');
  await app.close();
  app = undefined;
  const journalPath = join(isolated, 'FilePilot', 'history.jsonl');
  renameSync(journalPath, journalPath + '.preserved');
  await start();
  await check('missing active history displays a persistent warning and leaves demo files untouched', async () => {
    await page.getByRole('alert').filter({ hasText: 'History is incomplete' }).waitFor();
    assert.equal((await page.evaluate(() => window.filepilot.history())).healthy, false);
    assert.deepEqual(fingerprints(second), before);
  });
  await app.close();
  app = undefined;
  renameSync(journalPath + '.preserved', journalPath);
  for (const [kind, content] of [['future schema', '{"schema":99}'], ['malformed', '{'], ['unreadable', null]]) {
    if (app) await app.close();
    app = undefined;
    if (content === null) {
      renameSync(settingsFile, settingsFile + '.original');
      mkdirSync(settingsFile);
    } else writeFileSync(settingsFile, content);
    await start();
    await check(kind + ' settings prevent personal access and preserve storage', async () => {
      await page.getByRole('alert').filter({ hasText: 'Personal folders are paused' }).waitFor();
      assert.equal(await button('Choose folder').isDisabled(), true);
      const rejected = await page.evaluate(async () => {
        const api = window.filepilot;
        const id = '5d3c7dcc-dc34-4263-915e-c4db08c45264';
        const results = await Promise.allSettled([api.chooseRoot(), api.startScan(), api.makePlan(),
          api.review(id, [id]), api.inspect(id), api.acknowledge(id), api.undoPlan(id),
          api.saveSettings(0, { theme: 'system', rules: [], exclusions: [] })]);
        return results.filter(r => r.status === 'rejected' && /settings are unavailable/.test(r.reason.message)).length;
      });
      assert.equal(rejected, 8);
      if (content === null) assert.ok(lstatSync(settingsFile).isDirectory());
      else assert.equal(readFileSync(settingsFile, 'utf8'), content);
      assert.deepEqual(fingerprints(second), before);
      if (kind === 'future schema' && process.env.FILEPILOT_QA_SETTINGS_SCREENSHOT)
        await page.screenshot({ path: process.env.FILEPILOT_QA_SETTINGS_SCREENSHOT });
    });
  }
} finally {
  if (app) await app.close();
  if (dirname(isolated) !== temp || !/^FilePilot-QA-desktop-[A-Za-z0-9]+$/.test(basename(isolated)) ||
    realpathSync(isolated) !== isolated || lstatSync(isolated).isSymbolicLink()) throw Error('Unverified fixture cleanup');
  rmSync(isolated, { recursive: true, maxRetries: 3 });
}
console.log('Desktop checks: ' + passed + ' passed, ' + failures + ' failed, 0 skipped');
process.exitCode = failures ? 1 : 0;
