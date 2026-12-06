// Same helpers as the old Netlify functions util, but backed by the
// in-memory store instead of Netlify Blobs. The request/response
// contract is unchanged.
import { createHash } from "node:crypto";
import { memoryStore, type MemoryStore } from "./store.ts";

export function blobs(name: string): MemoryStore {
  return memoryStore(name);
}

const chains = new Map<string, Promise<unknown>>();

/**
 * Read-modify-write. Uses the store etag when one is present.
 * Writes to the same key are serialized in-process.
 */
export async function updateJson<T>(
  storeName: string,
  key: string,
  update: (current: T | null) => Promise<T | "delete" | "keep"> | T | "delete" | "keep",
): Promise<T | null> {
  const lockKey = `${storeName}:${key}`;
  const previous = chains.get(lockKey) ?? Promise.resolve();
  const run = previous.then(() => write(), () => write());
  chains.set(lockKey, run);
  try {
    return await run;
  } finally {
    if (chains.get(lockKey) === run) chains.delete(lockKey);
  }

  async function write(): Promise<T | null> {
    const store = blobs(storeName);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const current = await store.getWithMetadata(key, { type: "json", consistency: "strong" });
      const data = (current?.data ?? null) as T | null;
      const next = await update(data);
      if (next === "keep") return data;
      if (next === "delete") {
        if (current) await store.delete(key);
        return null;
      }
      if (!current) {
        const created = await store.setJSON(key, next, { onlyIfNew: true });
        if (created.modified) return next;
        continue;
      }
      if (current.etag) {
        const wrote = await store.setJSON(key, next, { onlyIfMatch: current.etag });
        if (wrote.modified) return next;
        continue;
      }
      await store.setJSON(key, next);
      return next;
    }
    throw new Error("Storage was busy.");
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export function clientIp(req: Request, ip: string | undefined): string {
  return ip || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export function ipKey(ip: string): string {
  return createHash("sha256").update(ip).digest("hex").slice(0, 24);
}

export async function readJson(req: Request): Promise<Record<string, unknown> | Response> {
  const raw = await req.text();
  if (raw.length > 4000) return json({ error: "That request was too big." }, 413);
  if (!raw) return {};
  try {
    const body = JSON.parse(raw) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "That request didn't make sense." }, 400);
    return body as Record<string, unknown>;
  } catch {
    return json({ error: "That request didn't make sense." }, 400);
  }
}

export function isResponse(value: unknown): value is Response {
  return value instanceof Response;
}
