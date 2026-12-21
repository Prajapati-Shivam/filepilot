import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { type Batch, type FileRow, type Options, type Outcome, type PlanRow, type PlanView, type Progress, type Snapshot } from '../shared/contracts';
import { category, destination, exclusion } from './analysis';
import { type Intent, Journal } from './journal';
import { type Fingerprint, type Grant, type NativeRow, nativeOn, same } from './windows';

type FileEntry = FileRow & { fp: Fingerprint };
type InternalRow = PlanRow & { before: Fingerprint; child: string; parent: string; original?: string };
type Plan = { id: string; started: number; reverse: boolean; rows: InternalRow[] };
type Target = { parent: string; occupied: boolean };
const message = (error: unknown) => error instanceof Error ? error.message : 'Operation failed';
const newId = () => randomUUID();

export class Workspace {
  root?: Grant;
  files: FileEntry[] = [];
  complete = false;
  skipped: Snapshot['skipped'] = [];
  plan?: Plan;
  cancel?: AbortController;
  timestamp = 0;
  private lastNotification = 0;
  constructor(readonly journal: Journal, private readonly notify: (progress: Progress) => void) {}
  reset(root = this.root) {
    this.root = root;
    this.files = [];
    this.complete = false;
    this.skipped = [];
    this.plan = undefined;
  }
  private grant() {
    if (!this.root) throw Error('Choose a folder first.');
    return this.root;
  }
  private tick(phase: string, count: number, total?: number) {
    const now = performance.now();
    if (now - this.lastNotification < 100 && count !== total) return;
    this.lastNotification = now;
    this.notify({ phase, count, total });
  }
  async scan(settings: Options): Promise<Snapshot> {
    const root = this.grant();
    this.reset();
    const cancel = new AbortController();
    this.cancel = cancel;
    this.timestamp = Date.now();
    const skipped: Snapshot['skipped'] = [];
    const duplicates: FileRow[][] = [];
    try {
      this.tick('Reading folder', 0);
      const inventory = await nativeOn<{ rows: NativeRow[]; complete: boolean }>('scan', root, [], cancel.signal);
      for (const row of inventory.rows.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))) {
        const reason = exclusion(row.name, settings) ?? row.error;
        if (reason || !row.file) skipped.push({ name: row.name, reason: reason ?? 'Unreadable' });
        else this.files.push({ id: newId(), name: row.name, category: category(row.name), bytes: row.file.bytes, fp: row.file });
      }
      const sizes = new Map<string, FileEntry[]>();
      for (const file of this.files.filter(f => f.category !== 'Other')) {
        const group = sizes.get(file.bytes) ?? [];
        group.push(file);
        sizes.set(file.bytes, group);
      }
      const candidates = [...sizes.values()].filter(group => group.length > 1).flat();
      const hashes = new Map<string, FileEntry[]>();
      for (const [index, file] of candidates.entries()) {
        this.tick('Checking duplicate candidates', index, candidates.length);
        if (cancel.signal.aborted) break;
        try {
          const fp = await nativeOn<Fingerprint>('hash', root, ['', file.name], cancel.signal);
          if (!same(file.fp, fp) || !fp.hash) throw Error('Changed during scan');
          file.fp = fp;
          const key = fp.bytes + ':' + fp.hash;
          const group = hashes.get(key) ?? [];
          group.push(file);
          hashes.set(key, group);
        } catch (error) { if (!cancel.signal.aborted) skipped.push({ name: file.name, reason: message(error) }); }
      }
      duplicates.push(...[...hashes.values()].filter(group => group.length > 1).map(group => group.map(publicFile)));
      this.complete = inventory.complete && !cancel.signal.aborted;
    } catch (error) {
      if (!cancel.signal.aborted) throw error;
    } finally { this.cancel = undefined; }
    this.tick('Scan finished', this.files.length, this.files.length);
    this.skipped = skipped;
    return { rows: this.files.map(publicFile), skipped, duplicates, complete: this.complete };
  }
  async preview(settings: Options): Promise<PlanView> {
    const root = this.grant();
    if (!this.complete) throw Error('Complete a fresh scan first.');
    this.plan = undefined;
    const rows: InternalRow[] = [];
    const targets = new Map<string, InternalRow[]>();
    const cancel = new AbortController();
    this.cancel = cancel;
    try {
      for (const [index, file] of this.files.entries()) {
        if (cancel.signal.aborted) throw Error('Preview canceled.');
        this.tick('Building preview', index, this.files.length);
        const match = destination(file.name, file.bytes, file.fp.modified, this.timestamp, settings);
        const row: InternalRow = { id: file.id, name: file.name, destination: file.name, child: '', parent: '',
          before: file.fp, status: 'skipped', reason: 'Unsupported extension' };
        rows.push(row);
        if (!match) continue;
        row.child = match.folder;
        row.destination = match.folder + '/' + file.name;
        row.reason = match.reason;
        const key = row.destination.toUpperCase();
        const collisions = targets.get(key) ?? [];
        collisions.push(row);
        targets.set(key, collisions);
        try {
          const target = await nativeOn<Target>('probe', root, [row.child, row.name], cancel.signal);
          row.parent = target.parent;
          if (target.occupied) { row.status = 'conflict'; row.reason = 'Destination exists'; continue; }
          const fp = await nativeOn<Fingerprint>('hash', root, ['', row.name], cancel.signal);
          if (!same(row.before, fp)) throw Error('Source changed. Scan again.');
          row.before = fp;
          row.status = 'ready';
        } catch (error) { row.reason = message(error); }
      }
      if (cancel.signal.aborted) throw Error('Preview canceled.');
      for (const group of targets.values()) if (group.length > 1) {
        for (const row of group) { row.status = 'conflict'; row.reason = 'Multiple rows share a destination'; }
      }
      const plan = this.remember(rows, false);
      const names = new Set(rows.map(row => row.name));
      for (const skip of this.skipped) {
        if (!names.has(skip.name)) plan.rows.push({ id: newId(), name: skip.name, reason: skip.reason, destination: '—', status: 'skipped' });
      }
      return plan;
    } finally { this.cancel = undefined; }
  }
  private remember(rows: InternalRow[], reverse: boolean): PlanView {
    this.plan = { id: newId(), started: performance.now(), reverse, rows };
    return { id: this.plan.id, reverse, rows: rows.map(({ id, name, destination, reason, status }) => ({ id, name, destination, reason, status })) };
  }
  selection(id: string, ids: string[]) {
    const root = this.grant();
    const plan = this.plan;
    if (!plan || plan.id !== id || performance.now() - plan.started > 600000) throw Error('This preview expired. Build a fresh preview.');
    if (!this.journal.healthy) throw Error('History is incomplete. File operations are paused.');
    if (this.journal.pending(root.id).length) throw Error('Inspect unresolved history before applying changes.');
    if (new Set(ids).size !== ids.length) throw Error('Repeated selection.');
    const ready = plan.rows.filter(r => ids.includes(r.id) && r.status === 'ready');
    if (ready.length !== ids.length) throw Error('Only ready rows from this preview may be applied.');
    return { plan, ready };
  }
  async apply(id: string, ids: string[]) {
    const { plan, ready } = this.selection(id, ids);
    const root = this.grant();
    this.reset();
    const batch = newId();
    const created = new Map<string, string>();
    const controller = new AbortController();
    this.cancel = controller;
    const outcomes: Outcome[] = [];
    const rows = ready.map(row => ({ op: newId(), leaf: row.name }));
    try {
      try {
        await this.journal.append({ type: 'selection', batch, root: root.id, reverse: plan.reverse,
          when: new Date().toISOString(), rows });
      } catch (error) {
        return ready.map((row, index) => ({ id: row.id, name: row.name,
          outcome: index === 0 ? message(error) : 'Stopped for recovery' }));
      }
      for (const [index, row] of ready.entries()) {
        this.tick(plan.reverse ? 'Restoring files' : 'Moving files', index, ready.length);
        const op = rows[index].op;
        if (controller.signal.aborted || !this.journal.healthy || this.journal.pending(root.id).length) {
          let outcome = controller.signal.aborted ? 'Canceled' : 'Stopped for recovery';
          if (this.journal.healthy) {
            try {
              await this.journal.append({ type: 'skipped', batch, op, root: root.id, leaf: row.name,
                when: new Date().toISOString(), reverse: plan.reverse, reason: outcome });
            } catch (error) { outcome = message(error); }
          }
          outcomes.push({ id: row.id, name: row.name, outcome });
          continue;
        }
        const intent: Intent = { type: 'intent', batch, op, when: new Date().toISOString(), root: root.id,
          before: row.before, leaf: row.name, child: row.child, parent: row.parent, reverse: plan.reverse, original: row.original };
        let phase: 'check' | 'directory' | 'move' = 'check';
        try {
          const key = row.child.toUpperCase();
          if (!intent.parent && !plan.reverse) {
            const parent = created.get(key);
            if (parent) intent.parent = parent;
            else {
              const target = await nativeOn<Target>('probe', root, [row.child, row.name]);
              if (target.parent) throw Error('Destination folder appeared. Review a fresh preview.');
              const current = await nativeOn<Fingerprint>('hash', root, ['', row.name]);
              if (!same(row.before, current)) throw Error('Source changed. Scan again.');
              if (controller.signal.aborted) throw Error('Canceled');
              const directoryIntent = { ...intent, op: newId(), directory: true };
              await this.journal.append(directoryIntent);
              phase = 'directory';
              const result = await nativeOn<{ id: string }>('create', root, [row.child, row.name]);
              await this.journal.append({ type: 'result', op: directoryIntent.op, outcome: 'Folder created' });
              created.set(key, result.id);
              intent.parent = result.id;
              phase = 'check';
            }
          }
          if (controller.signal.aborted) throw Error('Canceled');
          await this.journal.append(intent);
          phase = 'move';
          if (controller.signal.aborted) {
            await this.journal.append({ type: 'result', op: intent.op, outcome: 'Canceled' });
            outcomes.push({ id: row.id, name: row.name, outcome: 'Canceled' });
            continue;
          }
          const fp = row.before;
          const result = await nativeOn<{ file: Fingerprint }>(plan.reverse ? 'undo' : 'move', root,
            [row.child, row.name, intent.parent, fp.id, fp.created, fp.modified, fp.bytes, fp.hash ?? '', String(fp.flags)]);
          await this.journal.append({ type: 'result', op: intent.op, outcome: 'Moved', after: result.file });
          outcomes.push({ id: row.id, name: row.name, outcome: 'Moved' });
        } catch (error) {
          let reason = message(error);
          if (phase === 'check' && this.journal.healthy) {
            // No move started. Persist the refusal in one record so replay cannot infer a pending rename.
            try {
              await this.journal.append({ type: 'skipped', batch, op: intent.op, root: root.id,
                leaf: row.name, when: intent.when, reverse: plan.reverse, reason });
            } catch (journalError) { reason = message(journalError); }
          } else if (phase === 'move' && this.journal.healthy && /^(COLLISION|STALE_\w+|WINDOWS_(2|3|5|32|33|80|183)|CHANGED_FILE)$/.test(reason)) {
            try { await this.journal.append({ type: 'result', op: intent.op, outcome: reason }); }
            catch { /* Unresolved intent is shown in History. */ }
          }
          outcomes.push({ id: row.id, name: row.name, outcome: this.journal.pending(root.id).length ? 'Needs inspection' : reason });
        }
      }
      return outcomes;
    } finally { this.cancel = undefined; }
  }
  history(): Batch[] { return this.journal.list(); }
  async reverse(batch: string, settings: Options) {
    const root = this.grant();
    const entries = this.journal.intents().filter(i =>
      i.batch === batch && i.root === root.id && !i.reverse && !i.directory && !this.journal.reversed(i.op));
    const rows: InternalRow[] = [];
    for (const intent of entries) {
      const after = this.journal.results.get(intent.op)?.after;
      if (!after) continue;
      const row: InternalRow = { id: newId(), name: intent.leaf, destination: intent.leaf, child: intent.child,
        parent: intent.parent, original: intent.op, before: after, reason: 'Restore original location', status: 'ready' };
      try {
        if (exclusion(intent.leaf, settings)) throw Error('Excluded by current settings');
        const target = await nativeOn<{occupied: boolean}>('original', root, ['', intent.leaf]);
        if (target.occupied) { row.status = 'conflict'; row.reason = 'Original name is occupied'; }
        const actual = await nativeOn<Fingerprint>('hash', root, [row.child, row.name, row.parent]);
        if (!same(after, actual)) throw Error('Moved file changed');
      } catch (error) { row.status = 'skipped'; row.reason = message(error); }
      rows.push(row);
    }
    if (!rows.length) throw Error('No eligible recorded moves in this folder.');
    return this.remember(rows, true);
  }
  async inspect(batch: string, settings: Options) {
    const root = this.grant();
    const entries = this.journal.pending(root.id).filter(i => i.batch === batch);
    const observations = await Promise.all(entries.map(async i => {
      const blocked = exclusion(i.leaf, settings) ?? (category(i.leaf) === 'Other' ? 'Unsupported extension' : undefined);
      if (blocked) return { id: i.op, name: i.leaf, outcome: blocked + '. Inspection remains pending.' };
      let outcome = 'Unresolved. Keep all existing files.';
      try {
        const original = await nativeOn<{occupied: boolean}>('original', root, ['', i.leaf]);
        const other = await nativeOn<Target>('probe', root, [i.child, i.leaf]);
        if (i.directory) outcome = other.parent ? 'Folder exists. FilePilot preserved it.' : 'No folder was observed.';
        else if (other.parent === i.parent && original.occupied !== other.occupied) {
          const child = other.occupied ? i.child : '';
          const fp = await nativeOn<Fingerprint>('hash', root, [child, i.leaf, i.parent]);
          if (same(i.before, fp)) outcome = 'Matching file at ' + (child ? 'the child location' : 'the root') + '.';
        }
      } catch { /* Imprecise observations remain unresolved. */ }
      return { id: i.op, name: i.leaf, outcome };
    }));
    return observations;
  }
  async acknowledge(batch: string, settings: Options) {
    const observations = await this.inspect(batch, settings);
    for (const row of observations) {
      if (row.outcome.startsWith('Matching file at ') || row.outcome === 'No folder was observed.' ||
          row.outcome === 'Folder exists. FilePilot preserved it.') {
        await this.journal.append({ type: 'result', op: row.id, outcome: 'Reviewed: ' + row.outcome });
      }
    }
  }
}
function publicFile({ id, name, category, bytes }: FileEntry): FileRow { return { id, name, category, bytes }; }
