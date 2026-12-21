import { createHash } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import type { Fingerprint } from './windows';
import type { Outcome } from '../shared/contracts';

export type Intent = {
  type: 'intent'; batch: string; op: string; root: string; leaf: string; child: string; parent: string;
  before: Fingerprint; reverse: boolean; original?: string; when: string; directory?: boolean;
};
export type Result = { type: 'result'; op: string; outcome: string; after?: Fingerprint };
type Skipped = Pick<Intent, 'batch' | 'op' | 'root' | 'leaf' | 'when' | 'reverse'> & {
  type: 'skipped'; reason: string;
};
type Entry = Intent | Result | Skipped;
const checksum = (payload: string) => createHash('sha256').update(payload).digest('hex');
export class Journal {
  readonly #operations = new Map<string, Intent | Skipped>();
  readonly results = new Map<string, Result>();
  healthy = true;
  #seq = 0;
  constructor(private readonly path: string) {}
  async load() {
    try {
      const data = await readFile(this.path, 'utf8');
      const records = data.split('\n');
      const tail = records.pop();
      for (const line of records) {
        const lineData = JSON.parse(line) as { seq: number; payload: string; sum: string };
        if (lineData.seq !== this.#seq + 1 || checksum(lineData.payload) !== lineData.sum) throw Error('Invalid journal');
        this.#record(JSON.parse(lineData.payload) as Entry);
        this.#seq++;
      }
      if (tail) throw Error('Torn journal');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.healthy = false;
    }
  }
  #record(entry: Entry) {
    if (entry.type === 'result') {
      if (this.#operations.get(entry.op)?.type !== 'intent' || this.results.has(entry.op) ||
          typeof entry.outcome !== 'string') throw Error('Invalid journal result');
      this.results.set(entry.op, entry);
      return;
    }
    if (this.#operations.has(entry.op) || typeof entry.op !== 'string' || typeof entry.batch !== 'string' ||
        typeof entry.leaf !== 'string' || typeof entry.root !== 'string' || typeof entry.when !== 'string' ||
        typeof entry.reverse !== 'boolean') throw Error('Invalid journal operation');
    if (entry.type === 'skipped') {
      if (typeof entry.reason !== 'string' || !entry.reason || entry.reason === 'Moved') throw Error('Invalid skip reason');
    } else if (entry.type !== 'intent' || typeof entry.child !== 'string' || !entry.before) {
      throw Error('Invalid journal intent');
    }
    this.#operations.set(entry.op, entry);
  }
  async append(entry: Entry) {
    if (!this.healthy) throw Error('History is unavailable.');
    try {
      const payload = JSON.stringify(entry);
      const file = await open(this.path, 'a', 0o600);
      try {
        await file.writeFile(JSON.stringify({ seq: this.#seq + 1, payload, sum: checksum(payload) }) + '\n');
        await file.sync();
      } finally { await file.close(); }
      this.#record(entry);
      this.#seq++;
    } catch {
      this.healthy = false;
      throw Error('History could not be saved. File operations are paused.');
    }
  }
  intents() {
    return [...this.#operations.values()].filter((entry): entry is Intent => entry.type === 'intent');
  }
  pending(root: string) { return this.intents().filter(i => i.root === root && !this.results.has(i.op)); }
  reversed(op: string) {
    return this.intents().some(i => i.original === op &&
      (!this.results.has(i.op) || this.results.get(i.op)?.outcome === 'Moved'));
  }
  list() {
    const batches = new Map<string, { id: string; when: string; reverse: boolean; outcomes: Outcome[]; pending: boolean; undoable: boolean }>();
    for (const entry of this.#operations.values()) {
      const batch = batches.get(entry.batch) ?? {
        id: entry.batch, when: entry.when, reverse: entry.reverse, outcomes: [], pending: false, undoable: false,
      };
      batches.set(entry.batch, batch);
      if (entry.type === 'skipped') {
        batch.outcomes.push({ id: entry.op, name: entry.leaf, outcome: entry.reason });
        continue;
      }
      const result = this.results.get(entry.op);
      if (!result) batch.pending = true;
      if (!entry.directory || !result) batch.outcomes.push({ id: entry.op, name: entry.leaf, outcome: result?.outcome ?? 'Needs inspection' });
      if (!entry.reverse && result?.outcome === 'Moved' && !this.reversed(entry.op)) batch.undoable = true;
    }
    return [...batches.values()].reverse();
  }
}
