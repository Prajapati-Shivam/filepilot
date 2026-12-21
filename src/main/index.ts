import { app, BrowserWindow, dialog, ipcMain, protocol, session } from 'electron';
import { mkdir, open, readFile, realpath, rename, lstat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { commands, options, type Api, type Options } from '../shared/contracts';
import { native } from './windows';
import { Journal } from './journal';
import { Workspace } from './workspace';
import { createDemo, demoOptions } from './demo';

const origin = 'filepilot://app';
const entry = origin + '/index.html';
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: 'filepilot', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const state = join(process.env.LOCALAPPDATA ?? app.getPath('appData'), 'FilePilot');
const isWithin = (parent: string, path: string) =>
  path.toUpperCase() === parent.toUpperCase() || path.toUpperCase().startsWith(parent.toUpperCase() + '\\');
let window: BrowserWindow;
let workspace: Workspace;
let occupied = false;
let sessionEpoch = 0;
let revision = 0;
let value: Options = { theme: 'system', rules: [], exclusions: [] };
let badSettings = false;
let stateWritable = false;
const settingsFile = join(state, 'settings.json');
const effective = () => workspace.root?.demo ? { ...demoOptions, theme: value.theme } : value;

async function select(path: string, createdId?: string) {
  const demo = createdId !== undefined;
  const input = resolve(path);
  if (!/^[A-Z]:\\/i.test(path) || input.toUpperCase() !== path.toUpperCase()) throw Error('Choose a direct local path.');
  if (isWithin(state, input) || isWithin(input, state)) throw Error('That folder overlaps application storage.');
  const isDemoName = dirname(input).toUpperCase() === resolve(tmpdir()).toUpperCase() &&
    /^FilePilot-demo-[a-z0-9]+$/i.test(basename(input));
  const demoRecord = join(state, 'demo-' + createHash('sha256').update(input.toUpperCase()).digest('hex'));
  let previousDemo: string | undefined;
  if (isDemoName && !demo && stateWritable) {
    try {
      const info = await lstat(demoRecord);
      if (info.isFile() && info.nlink === 1 && info.size < 128) previousDemo = await readFile(demoRecord, 'utf8');
    } catch { /* Unregistered folders require normal root validation. */ }
  }
  if (!demo && !previousDemo) {
    const protectedPaths = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'],
      process.env.ProgramData, process.env.LOCALAPPDATA, process.env.APPDATA, process.env.PUBLIC,
      join(app.getPath('home'), 'AppData')].filter((p): p is string => !!p).map(p => resolve(p));
    const home = app.getPath('home');
    const profiles = dirname(home);
    if (isWithin(input, home) || (isWithin(profiles, input) && !isWithin(home, input)) ||
      protectedPaths.some(p => isWithin(p, input) || isWithin(input, p)))
      throw Error('Choose a folder outside system, profile and application storage.');
  }
  const { id } = await native<{ id: string }>('root', input);
  if ((previousDemo && id !== previousDemo) || (demo && id !== createdId)) throw Error('That demo folder has changed.');
  if (demo && stateWritable) {
    const file = await open(demoRecord, 'wx', 0o600);
    try { await file.writeFile(id); await file.sync(); } finally { await file.close(); }
  }
  const isDemo = demo || !!previousDemo;
  workspace.reset({ path: input, id, demo: isDemo });
  return { label: basename(input), demo: isDemo };
}
async function initializeStorage() {
  const parent = dirname(state);
  if ((await realpath(parent)).toUpperCase() !== parent.toUpperCase()) throw Error('Unverified application data path');
  try { await mkdir(state); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  if (!(await lstat(state)).isDirectory() || (await realpath(state)).toUpperCase() !== state.toUpperCase())
    throw Error('Unverified application data directory');
  for (const file of ['settings.json', 'settings.tmp', 'history.jsonl']) {
    try {
      const path = join(state, file);
      const stat = await lstat(path);
      if (!stat.isFile() || stat.nlink !== 1 || (await realpath(path)).toUpperCase() !== path.toUpperCase())
        throw Error('Unverified application data file');
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
}
async function save(next: Options) {
  if (badSettings || !stateWritable) throw Error('Saved settings are unavailable. Existing files were preserved.');
  const file = await open(join(state, 'settings.tmp'), 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify({ schema: 1, revision: revision + 1, value: next }, null, 2));
    await file.sync();
  } finally { await file.close(); }
  await rename(join(state, 'settings.tmp'), settingsFile);
  value = next;
  if (workspace.root && !workspace.root.demo) workspace.reset();
  return ++revision;
}
async function confirm(message: string, detail: string, action: string) {
  const { response } = await dialog.showMessageBox(window, { type: 'question', message, detail,
    buttons: ['Cancel', action], defaultId: 0, cancelId: 0, noLink: true });
  return response === 1;
}
function ensureSession(epoch: number) {
  if (window.isDestroyed() || sessionEpoch !== epoch) throw Error('The window session changed.');
}
const api: Omit<Api, 'onProgress'> = {
  async chooseRoot() {
    const epoch = sessionEpoch;
    const picked = await dialog.showOpenDialog(window, { title: 'Choose a local folder', properties: ['openDirectory'] });
    ensureSession(epoch);
    return picked.canceled || !picked.filePaths[0] ? null : select(picked.filePaths[0]);
  },
  async createDemo() {
    const epoch = sessionEpoch;
    if (!(await confirm('Create synthetic demo files?', 'FilePilot will create a fresh folder in temporary storage.', 'Create demo')))
      throw Error('Demo canceled.');
    ensureSession(epoch);
    if (isWithin(state, resolve(tmpdir()))) throw Error('Temporary storage overlaps application storage.');
    const created = await createDemo();
    ensureSession(epoch);
    return select(created.path, created.id);
  },
  startScan: () => workspace.scan(effective()),
  makePlan: () => workspace.preview(effective()),
  async cancelJob() { workspace.cancel?.abort(); },
  async review(id, ids) {
    const root = workspace.root!;
    const epoch = sessionEpoch;
    const { plan, ready } = workspace.selection(id, ids);
    const direction = plan.reverse ? 'Restore' : 'Move';
    const pages = [];
    for (let i = 0; i < ready.length; i += 8) pages.push(ready.slice(i, i + 8));
    for (const [index, page] of pages.entries()) {
      const detail = root.path + '\n\n' + page.map(row =>
        (plan.reverse ? row.child + '/' + row.name : row.name) + ' → ' + row.destination).join('\n');
      if (!(await confirm(direction + ' ' + ready.length + ' files · ' + (index + 1) + ' of ' + pages.length,
        detail, index + 1 === pages.length ? direction + ' files' : 'Next'))) {
        workspace.plan = undefined;
        throw Error('No changes. Confirmation canceled.');
      }
      ensureSession(epoch);
    }
    return workspace.apply(id, ids);
  },
  async history() { return { batches: workspace.history(), healthy: workspace.journal.healthy }; },
  inspect: batch => workspace.inspect(batch, effective()),
  async acknowledge(batch) {
    if (!(await confirm('Record this recovery review?', 'Existing files will be preserved.', 'Record review'))) return;
    await workspace.acknowledge(batch, effective());
  },
  undoPlan: batch => workspace.reverse(batch, effective()),
  async getSettings() { return { revision, value, unavailable: badSettings, historyHealthy: workspace.journal.healthy }; },
  async saveSettings(expected, settings) {
    if (expected !== revision) throw Error('Settings changed. Reopen Settings.');
    return save(settings);
  },
};

function register() {
  for (const [name, schema] of Object.entries(commands)) {
    ipcMain.handle('filepilot:v1:' + name, async (event, args: unknown) => {
      if (window.isDestroyed() || event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame || event.senderFrame?.url !== entry)
        return { error: 'Unauthorized window.' };
      if (!Array.isArray(args) || args.length > 2 || Buffer.byteLength(JSON.stringify(args)) > 65536)
        return { error: 'Invalid request.' };
      const parsed = schema.safeParse(args);
      if (!parsed.success) return { error: 'Invalid selection or settings. Check the input and try again.' };
      // An unreadable exclusion list must never be replaced by implicit personal-folder defaults.
      if (badSettings && !['getSettings', 'history', 'cancelJob', 'createDemo'].includes(name) &&
          (!workspace.root?.demo || name === 'chooseRoot' || name === 'saveSettings'))
        return { error: 'Saved settings are unavailable. Restore valid settings and restart FilePilot.' };
      const concurrent = name === 'cancelJob';
      if (occupied && !concurrent) return { error: 'FilePilot is already working. Wait or cancel.' };
      if (!concurrent) occupied = true;
      try {
        const method = api[name as keyof typeof api] as (...args: unknown[]) => Promise<unknown>;
        return { data: await method(...parsed.data) };
      } catch (error) {
        const raw = error instanceof Error ? error.message : '';
        return { error: /^[A-Za-z0-9 .,!?'-]{1,130}$/.test(raw) ? raw : 'FilePilot could not complete that operation.' };
      } finally { if (!concurrent) occupied = false; }
    });
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('window-all-closed', () => { if (!occupied) app.quit(); });
  void app.whenReady().then(async () => {
    const journal = new Journal(join(state, 'history.jsonl'));
    try {
      await initializeStorage();
      stateWritable = true;
      await journal.load();
      try {
        const saved = JSON.parse(await readFile(settingsFile, 'utf8'));
        if (saved.schema !== 1 || !Number.isSafeInteger(saved.revision) || saved.revision < 0) throw Error('Schema');
        value = options.parse(saved.value);
        revision = saved.revision;
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') badSettings = true; }
    } catch { journal.healthy = false; badSettings = true; }
    workspace = new Workspace(journal, progress => {
      if (window && !window.isDestroyed()) window.webContents.send('filepilot:v1:progress', progress);
    });
    const assets = await import('node:fs/promises').then(fs => fs.readdir(join(__dirname, 'renderer', 'assets')));
    const allowed = new Map([['/index.html', 'text/html']]);
    for (const asset of assets) {
      if (asset.endsWith('.js')) allowed.set('/assets/' + asset, 'text/javascript');
      if (asset.endsWith('.css')) allowed.set('/assets/' + asset, 'text/css');
    }
    protocol.handle('filepilot', async request => {
      const url = new URL(request.url);
      const mime = allowed.get(url.pathname);
      if (url.host !== 'app' || !mime || url.search || url.hash || request.method !== 'GET')
        return new Response('Unavailable', { status: 404 });
      // The session rejects file: requests. Read only exact bundled asset names.
      const body = await readFile(join(__dirname, 'renderer', url.pathname.slice(1)));
      return new Response(body, { headers: {
        'Content-Type': mime + '; charset=utf-8', 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff',
      } });
    });
    session.defaultSession.webRequest.onBeforeRequest(({ url }, callback) => callback({ cancel: !url.startsWith(origin + '/') }));
    session.defaultSession.setPermissionRequestHandler((_web, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.on('will-download', event => event.preventDefault());
    window = new BrowserWindow({ width: 1180, height: 800, minWidth: 700, minHeight: 550,
      title: 'FilePilot', autoHideMenuBar: true, backgroundColor: '#101923',
      webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true,
        nodeIntegration: false, webSecurity: true, webviewTag: false } });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.webContents.on('will-attach-webview', event => event.preventDefault());
    window.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
      if (!isMainFrame || isInPlace) return;
      sessionEpoch++;
      workspace.cancel?.abort();
      workspace.reset(undefined);
      workspace.root = undefined;
    });
    window.on('close', event => {
      if (occupied) {
        event.preventDefault();
        workspace.cancel?.abort();
      }
    });
    register();
    await window.loadURL(entry);
  }).catch(() => { dialog.showErrorBox('FilePilot', 'FilePilot could not start. Rebuild the application and try again.'); app.exit(1); });
}
