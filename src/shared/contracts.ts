import { z } from 'zod';

export const categories = {
  Documents: 'pdf txt doc docx xls xlsx ppt pptx csv',
  Images: 'png jpg jpeg gif webp bmp',
  Videos: 'mp4 mov mkv webm',
  Audio: 'mp3 wav flac m4a',
  Archives: 'zip 7z rar tar gz',
  Installers: 'exe msi msix',
  Other: '',
} as const;
export type Category = keyof typeof categories;
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const folder = z.string().regex(/^[a-z\d][a-z\d _-]{0,63}$/i).refine(s => !s.endsWith(' ') && !reserved.test(s));
const pattern = z.string().min(1).max(128).regex(/^[^\\/:<>"|\x00-\x1f]+$/u);
const extension = z.string().regex(/^\.?[a-z\d]{1,16}$/i);
const minimumBytes = z.string().refine(value =>
  /^(0|[1-9]\d{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n);
export const rule = z.object({
  name: z.string().trim().min(1).max(64),
  enabled: z.boolean(),
  destination: folder,
  condition: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('extension'), value: extension }).strict(),
    z.object({ kind: z.literal('pattern'), value: pattern }).strict(),
    z.object({ kind: z.literal('size'), value: minimumBytes }).strict(),
    z.object({ kind: z.literal('age'), value: z.number().int().min(0).max(36500) }).strict(),
  ]),
}).strict();
export const options = z.object({
  theme: z.enum(['system', 'light', 'dark']),
  rules: z.array(rule).max(100).refine(rows => new Set(rows.map(r => r.name.toUpperCase())).size === rows.length),
  exclusions: z.array(pattern).max(100),
}).strict();
export type Options = z.infer<typeof options>;
export type FileRow = { id: string; name: string; category: Category; bytes: string };
export type Skip = { name: string; reason: string };
export type Snapshot = { rows: FileRow[]; skipped: Skip[]; duplicates: FileRow[][]; complete: boolean };
export type PlanRow = { id: string; name: string; destination: string; reason: string; status: 'ready' | 'conflict' | 'skipped' };
export type PlanView = { id: string; rows: PlanRow[]; reverse: boolean };
export type Outcome = { id: string; name: string; outcome: string };
export type Batch = { id: string; when: string; reverse: boolean; outcomes: Outcome[]; pending: boolean; undoable: boolean };
export type Progress = { phase: string; count: number; total?: number };
const id = z.uuid();
const empty = z.tuple([]);
export const commands = {
  chooseRoot: empty, createDemo: empty, startScan: empty, makePlan: empty, cancelJob: empty,
  review: z.tuple([id, z.array(id).min(1).max(100)]),
  history: empty, inspect: z.tuple([id]), acknowledge: z.tuple([id]), undoPlan: z.tuple([id]), getSettings: empty,
  saveSettings: z.tuple([z.number().int().nonnegative(), options]),
};
export type Api = {
  chooseRoot(): Promise<{ label: string; demo: boolean } | null>;
  createDemo(): Promise<{ label: string; demo: boolean }>;
  startScan(): Promise<Snapshot>;
  makePlan(): Promise<PlanView>;
  cancelJob(): Promise<void>;
  review(id: string, rows: string[]): Promise<Outcome[]>;
  history(): Promise<{ batches: Batch[]; healthy: boolean }>;
  inspect(id: string): Promise<Outcome[]>;
  acknowledge(id: string): Promise<void>;
  undoPlan(id: string): Promise<PlanView>;
  getSettings(): Promise<{ revision: number; value: Options; unavailable: boolean; historyHealthy: boolean }>;
  saveSettings(revision: number, value: Options): Promise<number>;
  onProgress(callback: (progress: Progress) => void): () => void;
};
