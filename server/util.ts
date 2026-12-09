// Render storage: the in-memory store. Request helpers live in ./http.ts
// and are shared with the Netlify functions.
import { ipKey, isResponse, json, makeUpdateJson, readJson } from "./http.ts";
import { memoryStore, type MemoryStore } from "./store.ts";

export function blobs(name: string): MemoryStore {
  return memoryStore(name);
}

export const updateJson = makeUpdateJson(blobs);

export { ipKey, isResponse, json, readJson };

export function clientIp(req: Request, ip: string | undefined): string {
  return ip || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
