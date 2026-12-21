import { createHash, randomUUID } from 'node:crypto';
import { lstat, open, readFile, rename } from 'node:fs/promises';
import type { BigIntStats } from 'node:fs';

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
function identity(stat: BigIntStats) {
  if (!stat.isFile() || stat.nlink !== 1n || !stat.ino) throw Error('Unverified history file');
  return [stat.dev, stat.ino, stat.birthtimeNs].join(':');
}
const digest = (previous: string, line: string) =>
  createHash('sha256').update(previous).update(line).digest('hex');

// The journal is authoritative. Its checkpoint binds an independently verified
// prefix to one file. A crash can leave one complete, uncheckpointed event.
export class HistoryStore {
  private id = '';
  private size = 0;
  private sum = '';
  private checkpoint = '';
  private modified = 0n;
  constructor(private readonly path: string) {}
  private get marker() { return this.path + '.checkpoint'; }

  private async readCheckpoint() {
    try {
      identity(await lstat(this.marker, { bigint: true }));
      return await readFile(this.marker, 'utf8');
    } catch (error) {
      if (missing(error)) return undefined;
      throw error;
    }
  }
  private async saveCheckpoint() {
    const data = JSON.stringify({ version: 1, id: this.id, size: this.size, sum: this.sum });
    const target = this.checkpoint ? this.marker + '.' + randomUUID() : this.marker;
    const file = await open(target, 'wx', 0o600);
    try { await file.writeFile(data); await file.sync(); }
    finally { await file.close(); }
    if (this.checkpoint) {
      await this.verifyCheckpoint();
      await rename(target, this.marker);
    }
    this.checkpoint = data;
  }
  private async verifyCheckpoint() {
    if (await this.readCheckpoint() !== this.checkpoint) throw Error('History checkpoint changed');
  }
  private check(stat: BigIntStats) {
    if (identity(stat) !== this.id || stat.size !== BigInt(this.size) || stat.mtimeNs !== this.modified)
      throw Error('History changed');
  }
  async load(replay: (record: string) => void) {
    const marker = await this.readCheckpoint();
    const prior = marker === undefined ? undefined : JSON.parse(marker);
    if (marker !== undefined && prior?.version !== 1) throw Error('Invalid checkpoint');
    let stat: BigIntStats;
    try { stat = await lstat(this.path, { bigint: true }); }
    catch (error) {
      if (!missing(error) || prior) throw error;
      const fresh = await open(this.path, 'wx', 0o600);
      try { await fresh.sync(); } finally { await fresh.close(); }
      stat = await lstat(this.path, { bigint: true });
    }
    this.id = identity(stat);
    this.modified = stat.mtimeNs;
    if (prior && prior.id !== this.id) throw Error('Replaced history');
    const records = (await readFile(this.path, 'utf8')).split('\n');
    const tail = records.pop();
    let anchored = prior?.size === 0 && prior.sum === '';
    let extra = 0;
    for (const line of records) {
      if (anchored && ++extra > 1) throw Error('Unexpected history suffix');
      if (!prior && JSON.parse(line).version !== undefined) throw Error('Missing checkpoint');
      replay(line);
      this.size += Buffer.byteLength(line) + 1;
      this.sum = digest(this.sum, line);
      if (prior?.size === this.size && prior.sum === this.sum) anchored = true;
    }
    if (tail || (prior && !anchored)) throw Error('Incomplete history');
    this.check(await lstat(this.path, { bigint: true }));
    this.checkpoint = marker ?? '';
    // Adopt validated legacy logs without rewriting their events.
    if (!prior || extra) await this.saveCheckpoint();
  }
  async append(line: string) {
    await this.verifyCheckpoint();
    this.check(await lstat(this.path, { bigint: true }));
    // r+ cannot silently create a missing active journal.
    const file = await open(this.path, 'r+');
    try {
      this.check(await file.stat({ bigint: true }));
      const bytes = Buffer.from(line + '\n');
      const result = await file.write(bytes, 0, bytes.length, this.size);
      if (result.bytesWritten !== bytes.length) throw Error('Incomplete history write');
      await file.sync();
      this.size += bytes.length;
      this.sum = digest(this.sum, line);
    } finally { await file.close(); }
    const stat = await lstat(this.path, { bigint: true });
    this.modified = stat.mtimeNs;
    this.check(stat);
    await this.saveCheckpoint();
    this.check(await lstat(this.path, { bigint: true }));
  }
}
