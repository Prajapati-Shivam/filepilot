import { createHash } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import type { Fingerprint } from './windows';
import type { Outcome } from '../shared/contracts';

export type Intent = {
  type: 'intent'; batch: string; op: string; root: string; leaf: string; child: string; parent: string;
  before: Fingerprint; reverse: boolean; original?: string; when: string; directory?: boolean;
};
export type Result = { type: 'result'; op: string; outcome: string; after?: Fingerprint };
type Entry = Intent | Result;
const checksum = (payload: string) => createHash('sha256').update(payload).digest('hex');
export class Journal {
  readonly intents = new Map<string, Intent>();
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
    if (entry.type === 'intent' && !this.intents.has(entry.op) && typeof entry.leaf === 'string' &&
        typeof entry.child === 'string' && typeof entry.root === 'string' && entry.before) {
      this.intents.set(entry.op, entry);
    } else if (entry.type === 'result' && this.intents.has(entry.op) && !this.results.has(entry.op) &&
        typeof entry.outcome === 'string') {
      this.results.set(entry.op, entry);
    } else throw Error('Invalid journal transition');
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
  pending(root: string) { return [...this.intents.values()].filter(i => i.root === root && !this.results.has(i.op)); }
  reversed(op: string) {
    return [...this.intents.values()].some(i => i.original === op &&
      (!this.results.has(i.op) || this.results.get(i.op)?.outcome === 'Moved'));
  }
  list() {
    const batches = new Map<string, { id: string; when: string; reverse: boolean; outcomes: Outcome[]; pending: boolean; undoable: boolean }>();
    for (const entry of this.intents.values()) {
      const batch = batches.get(entry.batch) ?? {
        id: entry.batch, when: entry.when, reverse: entry.reverse, outcomes: [], pending: false, undoable: false,
      };
      const result = this.results.get(entry.op);
      if (!result) batch.pending = true;
      if (!entry.directory || !result) batch.outcomes.push({ id: entry.op, name: entry.leaf, outcome: result?.outcome ?? 'Needs inspection' });
      if (!entry.reverse && result?.outcome === 'Moved' && !this.reversed(entry.op)) batch.undoable = true;
      batches.set(entry.batch, batch);
    }
    return [...batches.values()].reverse();
  }
}
