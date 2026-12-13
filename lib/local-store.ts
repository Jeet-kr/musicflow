import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

type Entry = { value: unknown; expires: number };
/** Single-process development storage. Never used on Vercel or in production. */
export class LocalStore {
  private directory = join(process.cwd(), '.musicflow');
  private file = join(this.directory, 'rooms.json');
  private entries = new Map<string, Entry>();
  readonly secret: string;
  constructor() {
    mkdirSync(this.directory, { recursive: true });
    const secretFile = join(this.directory, 'session-secret');
    if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('hex'), { mode: 0o600 });
    this.secret = readFileSync(secretFile, 'utf8');
    if (existsSync(this.file)) this.entries = new Map(JSON.parse(readFileSync(this.file, 'utf8')));
  }
  private save() {
    for (const [key, entry] of this.entries) if (entry.expires <= Date.now()) this.entries.delete(key);
    writeFileSync(`${this.file}.tmp`, JSON.stringify([...this.entries]), { mode: 0o600 });
    renameSync(`${this.file}.tmp`, this.file);
  }
  async get<T>(key: string): Promise<T | null> {
    const entry = this.entries.get(key);
    return entry && entry.expires > Date.now() ? structuredClone(entry.value) as T : null;
  }
  async set(key: string, value: unknown, options: { ex: number; nx?: boolean }) {
    const old = this.entries.get(key);
    if (options.nx && old && old.expires > Date.now()) return null;
    this.entries.set(key, { value: structuredClone(value), expires: Date.now() + options.ex * 1000 });
    this.save(); return 'OK';
  }
  async increment(key: string, ttl: number): Promise<number> {
    const old = this.entries.get(key); const valid = old && old.expires > Date.now();
    const count = valid ? Number(old.value) + 1 : 1;
    this.entries.set(key, { value: count, expires: valid ? old.expires : Date.now() + ttl * 1000 });
    // Rate counters need not survive a development server restart.
    return count;
  }
  async compareAndSwap(key: string, revision: number, value: unknown, ttl: number) {
    const old = this.entries.get(key);
    if (!old || old.expires <= Date.now() || (old.value as { revision: number }).revision !== revision) return 0;
    this.entries.set(key, { value: structuredClone(value), expires: Date.now() + ttl * 1000 });
    this.save(); return 1;
  }
}
const globalStore = globalThis as typeof globalThis & { musicFlowLocalStore?: LocalStore };
export function localStore() { return globalStore.musicFlowLocalStore ??= new LocalStore(); }
