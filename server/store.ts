// In-memory stand-in for the blob store the Netlify functions used.
// Rooms, chest scores and leaderboard entries live only while this
// process runs. That is fine for this game: rooms last 4 hours at most
// and the leaderboard resets when the service restarts.

type Entry = { value: unknown; etag: string };

export class MemoryStore {
  private entries = new Map<string, Entry>();
  private counter = 0;

  private nextEtag(): string {
    this.counter += 1;
    return `v${this.counter}`;
  }

  async get(
    key: string,
    _opts?: { type?: string; consistency?: string },
  ): Promise<unknown> {
    return this.entries.get(key)?.value ?? null;
  }

  async getWithMetadata(
    key: string,
    _opts?: { type?: string; consistency?: string },
  ): Promise<{ data: unknown; etag: string } | null> {
    const entry = this.entries.get(key);
    if (!entry) return null;
    return { data: entry.value, etag: entry.etag };
  }

  async setJSON(
    key: string,
    value: unknown,
    opts?: { onlyIfNew?: boolean; onlyIfMatch?: string },
  ): Promise<{ modified: boolean }> {
    const existing = this.entries.get(key);
    if (opts?.onlyIfNew && existing) return { modified: false };
    if (opts?.onlyIfMatch && (!existing || existing.etag !== opts.onlyIfMatch)) {
      return { modified: false };
    }
    this.entries.set(key, { value, etag: this.nextEtag() });
    return { modified: true };
  }

  async delete(key: string): Promise<void> {
    this.entries.delete(key);
  }

  async list(opts?: { prefix?: string }): Promise<{ blobs: { key: string }[] }> {
    const prefix = opts?.prefix ?? "";
    const blobs: { key: string }[] = [];
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) blobs.push({ key });
    }
    return { blobs };
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  sweep(predicate: (key: string, value: unknown) => boolean): void {
    for (const [key, entry] of this.entries) {
      if (predicate(key, entry.value)) this.entries.delete(key);
    }
  }
}

const stores = new Map<string, MemoryStore>();

export function memoryStore(name: string): MemoryStore {
  let store = stores.get(name);
  if (!store) {
    store = new MemoryStore();
    stores.set(name, store);
  }
  return store;
}
