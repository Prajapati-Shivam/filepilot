import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDown, ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight, CircleAlert, Copy, FileArchive, FileText,
  FolderOpen, History, Image, LayoutDashboard, ListFilter, Music, Package, ScanLine, Settings2, ShieldCheck, Video,
} from 'lucide-react';
import { categories, type Api, type Batch, type Category, type Options, type Outcome, type PlanView, type Progress, type Snapshot } from '../shared/contracts';
import './style.css';

declare global { interface Window { filepilot: Api } }
const api = window.filepilot;
const tabs = [
  ['Overview', LayoutDashboard], ['Files', FileText], ['Preview', ListFilter], ['Duplicates', Copy],
  ['History', History], ['Settings', Settings2],
] as const;
type Tab = typeof tabs[number][0];
type Rule = Options['rules'][number];
const icons = { Documents: FileText, Images: Image, Videos: Video, Audio: Music, Archives: FileArchive, Installers: Package, Other: FolderOpen };
function bytes(input: bigint | string) {
  const size = Number(input);
  if (size < 1024) return size + ' B';
  const power = Math.min(4, Math.floor(Math.log(size) / Math.log(1024)));
  return new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(size / 1024 ** power) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][power];
}
function App() {
  const [tab, setTab] = useState<Tab>('Overview');
  const [folder, setFolder] = useState('');
  const [demo, setDemo] = useState(false);
  const [scan, setScan] = useState<Snapshot>();
  const [plan, setPlan] = useState<PlanView>();
  const [selection, setSelection] = useState<string[]>([]);
  const [history, setHistory] = useState<Batch[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [observations, setObservations] = useState<{ batch: string; rows: Outcome[] }>();
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<Progress>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Category | 'All' | 'Skipped'>('All');
  const [settings, setSettings] = useState<Options>({ theme: 'system', rules: [], exclusions: [] });
  const [revision, setRevision] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [historyHealthy, setHistoryHealthy] = useState(true);
  const [page, setPage] = useState(0);

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label); setError(''); setNotice(''); setProgress(undefined);
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(''); setProgress(undefined); }
  }
  useEffect(() => {
    const stop = api.onProgress(setProgress);
    api.getSettings().then(saved => {
      setSettings(saved.value); setRevision(saved.revision);
      setUnavailable(saved.unavailable); setHistoryHealthy(saved.historyHealthy);
    }).catch(() => setUnavailable(true));
    return stop;
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = settings.theme; }, [settings.theme]);

  async function loadHistory() {
    const result = await api.history();
    setHistory(result.batches); setHistoryHealthy(result.healthy);
  }
  function switchTab(next: Tab) {
    setTab(next); setPage(0);
    if (next === 'History') void run('Loading history', loadHistory);
  }
  function adopt({ label, demo: isDemo }: { label: string; demo: boolean }) {
    setFolder(label); setDemo(isDemo); setScan(undefined); setPlan(undefined); setOutcomes([]); setObservations(undefined); setTab('Overview');
  }
  function scanFolder() {
    void run('Scanning folder', async () => {
      setPlan(undefined); setScan(undefined);
      const result = await api.startScan();
      setScan(result);
      if (!result.complete) setNotice('Partial scan. Scan again to create a preview.');
    });
  }
  function loadPlan(next: PlanView) {
    setPlan(next); setSelection(next.rows.filter(row => row.status === 'ready').slice(0, 100).map(row => row.id));
    setPage(0); setTab('Preview');
  }
  function apply() {
    if (!plan) return;
    void run(plan.reverse ? 'Restoring files' : 'Moving files', async () => {
      const result = await api.review(plan.id, selection).finally(() => {
        // A submitted move or undo preview is single-use, including canceled confirmations.
        setPlan(undefined);
        setSelection([]);
      });
      setOutcomes(result); setScan(undefined);
      setTab('History'); await loadHistory();
      setNotice(result.filter(row => row.outcome === 'Moved').length + ' of ' + result.length + ' file operations verified.');
    });
  }

  const total = scan?.rows.reduce((sum, f) => sum + BigInt(f.bytes), 0n) ?? 0n;
  const groups = Object.keys(categories) as Category[];
  const potential = scan?.duplicates.reduce((sum, group) => sum + BigInt(group[0].bytes) * BigInt(group.length - 1), 0n) ?? 0n;
  const files = scan?.rows.filter(f => f.name.toLowerCase().includes(query.toLowerCase()) && (filter === 'All' || f.category === filter)) ?? [];
  const skips = scan?.skipped.filter(f => f.name.toLowerCase().includes(query.toLowerCase())) ?? [];
  const shown = filter === 'Skipped' ? skips.length : files.length;
  const ready = plan?.rows.filter(row => row.status === 'ready').length ?? 0;
  const pagination = (length: number) => length > 100 && <div className="pager">
    <button aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft /></button>
    <span>Page {page + 1} of {Math.ceil(length / 100)}</span>
    <button aria-label="Next page" disabled={(page + 1) * 100 >= length} onClick={() => setPage(page + 1)}><ChevronRight /></button>
  </div>;

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><ScanLine size={22} /></span><span>FilePilot<small>Folder organizer</small></span></div>
      <nav aria-label="Workspace">
        {tabs.map(([name, Icon]) => <button key={name} className={tab === name ? 'nav active' : 'nav'}
          aria-current={tab === name ? 'page' : undefined} disabled={!!busy} onClick={() => switchTab(name)}><Icon size={17} />{name}</button>)}
      </nav>
      <div className="sidebar-foot"><ShieldCheck size={17} />Local workspace</div>
    </aside>
    <main>
      <header className="top"><div className="scope"><FolderOpen size={16} /> <span>{folder || 'No folder selected'}</span>{demo && <small>Demo</small>}</div>
        <div className="actions"><button disabled={!!busy} onClick={() => void run('Creating demo', async () => adopt(await api.createDemo()))}>Try demo</button>
          <button className="primary" disabled={!!busy || unavailable} onClick={() => void run('Choosing folder', async () => {
            const selected = await api.chooseRoot();
            if (selected) adopt(selected);
          })}><FolderOpen size={16} />Choose folder</button></div></header>
      <section className="content">
        <div className="heading"><div><h1>{tab === 'Overview' ? 'Folder overview' : tab}</h1>
          <p>{({ Overview: 'See what’s in your folder and decide where it belongs.', Files: 'Browse the direct files in your selected folder.',
            Preview: 'Review destinations and conflicts before applying changes.', Duplicates: 'Compare files with matching contents.',
            History: 'Review verified file operations and restore eligible moves.', Settings: 'Choose how FilePilot categorizes and displays files.' })[tab]}</p></div>
          {(tab === 'Overview' || tab === 'Files') && <button className="primary" disabled={!folder || !!busy} onClick={scanFolder}><ScanLine size={16} />Scan folder</button>}</div>
        {busy && <div className="banner" role="status"><span>{progress?.phase ?? busy}{progress?.total ? ' · ' + progress.count + ' / ' + progress.total : ''}</span>
          {['Scanning folder', 'Building preview', 'Moving files', 'Restoring files'].includes(busy) && <button onClick={() => void api.cancelJob()}>Cancel</button>}</div>}
        {unavailable && <div className="banner error" role="alert">Personal folders are paused. Restore valid saved settings and restart FilePilot. Your settings were preserved.</div>}
        {!historyHealthy && <div className="banner error" role="alert">History is incomplete. Moves and undo are paused. Preserve existing files and history for recovery.</div>}
        {error && <div className="banner error" role="alert"><CircleAlert size={17} />{error}</div>}
        {notice && <div className="banner" role="status"><Check size={17} />{notice}</div>}
        {tab === 'Overview' && <>
          <div className="statistics">
            <Stat icon={<FileText />} title="Files found" value={scan ? String(scan.rows.length) : '—'} />
            <Stat icon={<FolderOpen />} title="Total size" value={scan ? bytes(total) : '—'} />
            <Stat icon={<Copy />} title="Duplicate groups" value={scan ? String(scan.duplicates.length) : '—'} />
            <Stat icon={<ShieldCheck />} title="Skipped entries" value={scan ? String(scan.skipped.length) : '—'} />
          </div>
          <section className="panel">
            <div className="panel-head"><div><h2>File categories</h2><p>Breakdown by file type</p></div>
              <button disabled={!scan?.complete || !!busy} onClick={() => void run('Building preview', async () => loadPlan(await api.makePlan()))}>Build preview<ArrowRight size={15} /></button></div>
            {scan ? <div className="categories">{groups.map(category => {
              const Icon = icons[category];
              const items = scan.rows.filter(row => row.category === category);
              return <button className="category-row" key={category} onClick={() => { setFilter(category); switchTab('Files'); }}>
                <span><Icon size={17} />{category}</span><span>{items.length} files</span><strong>{bytes(items.reduce((sum, file) => sum + BigInt(file.bytes), 0n))}</strong><ChevronRight size={16} /></button>;
            })}</div> : <Empty icon={<FolderOpen />} title={folder ? 'Ready to scan' : 'Choose a folder to get started'}
              text={folder ? 'Scan the folder to see its files, categories and duplicates.' : 'Use a local folder or try the synthetic demo.'} />}
          </section>
        </>}
        {tab === 'Files' && <section className="panel">
          <div className="panel-head"><input aria-label="Search files" placeholder="Search files…" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
            <select aria-label="Category" value={filter} onChange={event => { setFilter(event.target.value as typeof filter); setPage(0); }}>
              {['All', ...groups, 'Skipped'].map(group => <option key={group}>{group}</option>)}</select></div>
          {shown ? <table><thead><tr><th>Name</th><th>{filter === 'Skipped' ? 'Reason' : 'Category'}</th><th>Size</th></tr></thead>
            <tbody>{filter === 'Skipped' ? skips.slice(page * 100, page * 100 + 100).map((row, i) => <tr key={i}><td>{row.name}</td><td>{row.reason}</td><td>—</td></tr>)
              : files.slice(page * 100, page * 100 + 100).map(row => <tr key={row.id}><td>{row.name}</td><td>{row.category}</td><td>{bytes(row.bytes)}</td></tr>)}</tbody></table>
            : <Empty icon={<FileText />} title="No matching files" text={scan ? 'Try a different search or category.' : 'Scan a folder to populate the inventory.'} />}
          {pagination(shown)}
        </section>}
        {tab === 'Preview' && <section className="panel">
          <div className="panel-head"><div><h2>{plan?.reverse ? 'Undo plan' : 'Organization plan'}</h2><p>{plan ? ready + ' ready · ' + selection.length + ' selected (up to 100)' : 'Generate a dry run from a complete scan.'}</p></div>
            <div className="actions"><button disabled={!scan?.complete || !!busy} onClick={() => void run('Building preview', async () => loadPlan(await api.makePlan()))}>Build preview</button>
              <button className="primary" disabled={!historyHealthy || !selection.length || !plan || !!busy} onClick={apply}>{plan?.reverse ? 'Review undo' : 'Review moves'}<ArrowRight size={15} /></button></div></div>
          {plan ? <><table><thead><tr><th>Pick</th><th>Source</th><th>Destination</th><th>Status</th></tr></thead>
            <tbody>{plan.rows.slice(page * 100, page * 100 + 100).map(row => <tr key={row.id}>
              <td><input type="checkbox" aria-label={'Select ' + row.name} checked={selection.includes(row.id)}
                disabled={!!busy || row.status !== 'ready' || (selection.length >= 100 && !selection.includes(row.id))}
                onChange={event => setSelection(old => event.target.checked ? [...old, row.id] : old.filter(id => id !== row.id))} /></td>
              <td>{row.name}</td><td>{row.destination}</td><td><span className={'status ' + row.status}>{row.status}</span><small className="reason">{row.reason}</small></td></tr>)}</tbody></table>
            {pagination(plan.rows.length)}</> : <Empty icon={<ListFilter />} title="No active preview" text="You can build a plan after scanning a folder." />}
        </section>}
        {tab === 'Duplicates' && <section className="panel">
          <div className="panel-head"><div><h2>Exact duplicate groups</h2><p>{bytes(potential)} potentially reclaimable. FilePilot leaves these files in place.</p></div></div>
          {scan?.duplicates.length ? scan.duplicates.slice(page * 100, page * 100 + 100).map(group => <details key={group[0].id}>
            <summary>{group.length} copies · {bytes(group[0].bytes)} each</summary><ul>{group.map(row => <li key={row.id}>{row.name}</li>)}</ul></details>)
            : <Empty icon={<Copy />} title={scan ? 'No exact duplicates found' : 'Scan to check for duplicates'} text="Matching groups require the same size and content hash." />}
          {pagination(scan?.duplicates.length ?? 0)}
        </section>}
        {tab === 'History' && <section className="panel">
          {outcomes.length > 0 && <div className="outcomes"><h2>Latest results</h2>{outcomes.map(row => <p key={row.id}>{row.name} · {row.outcome}</p>)}</div>}
          {history.length ? history.map(batch => <details key={batch.id}>
            <summary>{batch.reverse ? 'Undo' : 'Organization'} · {new Date(batch.when).toLocaleString()}{batch.pending ? ' · Needs inspection' : ''}</summary>
            <ul>{batch.outcomes.map(row => <li key={row.id}>{row.name} · {row.outcome}</li>)}</ul>
            <div className="actions detail-actions">{batch.undoable && <button disabled={!folder || !!busy}
              onClick={() => void run('Checking undo eligibility', async () => loadPlan(await api.undoPlan(batch.id)))}>Preview undo</button>}
              {batch.pending && <button disabled={!folder || !!busy} onClick={() => void run('Inspecting history', async () => {
                const rows = await api.inspect(batch.id);
                setObservations({ batch: batch.id, rows });
                if (!rows.length) setNotice('Reselect the original folder to inspect this operation.');
              })}>Inspect selected folder</button>}</div>
            {observations?.batch === batch.id && observations.rows.length > 0 && <div className="outcomes">
              {observations.rows.map(row => <p key={row.id}>{row.name} · {row.outcome}</p>)}
              <button disabled={!!busy} onClick={() => void run('Recording recovery review', async () => {
                await api.acknowledge(batch.id); await loadHistory(); setObservations(undefined);
              })}>Acknowledge observed state</button></div>}
          </details>) : <Empty icon={<History />} title="No file operations yet" text="Confirmed moves and undo results will appear here." />}
        </section>}
        {tab === 'Settings' && <Settings value={settings} setValue={setSettings} busy={!!busy || unavailable} demo={demo}
          save={() => void run('Saving settings', async () => {
            const cleaned = { ...settings, exclusions: settings.exclusions.map(p => p.trim()).filter(Boolean) };
            setRevision(await api.saveSettings(revision, cleaned));
            setSettings(cleaned);
            if (!demo) { setScan(undefined); setPlan(undefined); }
            setNotice('Settings saved.');
          })} />}
      </section>
    </main>
  </div>;
}
function Stat({ title, value, icon }: { title: string; value: string; icon: React.ReactNode }) {
  return <div className="stat"><span className="stat-icon">{icon}</span><span>{title}</span><strong>{value}</strong></div>;
}
function Empty({ title, text, icon }: { title: string; text: string; icon: React.ReactNode }) {
  return <div className="empty"><div>{icon}</div><strong>{title}</strong><p>{text}</p></div>;
}
function Settings({ value, setValue, busy, save, demo }: {
  value: Options; setValue: (value: Options) => void; busy: boolean; save: () => void; demo: boolean;
}) {
  const edit = (index: number, row: Rule) => setValue({ ...value, rules: value.rules.map((rule, i) => i === index ? row : rule) });
  function reorder(index: number, delta: number) {
    const rules = [...value.rules];
    [rules[index], rules[index + delta]] = [rules[index + delta], rules[index]];
    setValue({ ...value, rules });
  }
  return <section className="panel settings">
    <div className="panel-head"><div><h2>Preferences</h2><p>{demo ? 'The demo uses its own example rules and exclusions.' : 'Rules run in order. The first match wins after exclusions.'}</p></div>
      <button className="primary" disabled={busy} onClick={save}>Save settings</button></div>
    <div className="settings-body">
      <label>Appearance <select value={value.theme} onChange={event => setValue({ ...value, theme: event.target.value as Options['theme'] })}>
        <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
      <label>Excluded names, one pattern per line<textarea placeholder="*.tmp" rows={3} value={value.exclusions.join('\n')}
        onChange={event => setValue({ ...value, exclusions: event.target.value.split('\n') })} /></label>
      <div className="panel-head rules-title"><h2>Organization rules</h2><button disabled={value.rules.length >= 100} onClick={() => setValue({ ...value,
        rules: [...value.rules, { name: '', enabled: true, condition: { kind: 'extension', value: '' }, destination: '' }],
      })}>Add rule</button></div>
      {value.rules.map((rule, index) => <div key={index} className="rule">
        <label>Rule name<input value={rule.name} onChange={e => edit(index, { ...rule, name: e.target.value })} /></label>
        <label>Match<select value={rule.condition.kind} onChange={e => {
          const kind = e.target.value as Rule['condition']['kind'];
          edit(index, { ...rule, condition: kind === 'age' ? { kind, value: 0 } : { kind, value: '' } });
        }}><option value="extension">Extension</option><option value="pattern">Name wildcard</option><option value="size">Minimum bytes</option><option value="age">Minimum days</option></select></label>
        <label>Value<input value={rule.condition.value} onChange={e => edit(index, { ...rule,
          condition: rule.condition.kind === 'age' ? { kind: 'age', value: Number(e.target.value) } : { ...rule.condition, value: e.target.value },
        })} /></label>
        <label>Destination<input value={rule.destination} onChange={e => edit(index, { ...rule, destination: e.target.value })} /></label>
        <div className="actions"><label><input type="checkbox" checked={rule.enabled} onChange={e => edit(index, { ...rule, enabled: e.target.checked })} /> Enabled</label>
          <button disabled={index === 0} aria-label="Move rule up" onClick={() => reorder(index, -1)}><ArrowUp size={15} /></button>
          <button disabled={index === value.rules.length - 1} aria-label="Move rule down" onClick={() => reorder(index, 1)}><ArrowDown size={15} /></button>
          <button onClick={() => setValue({ ...value, rules: value.rules.filter((_, i) => i !== index) })}>Remove</button></div>
      </div>)}
      <p className="muted">Scheduled reports are disabled.</p>
    </div>
  </section>;
}
createRoot(document.getElementById('root')!).render(<App />);
