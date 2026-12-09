// Netlify storage: Blobs. Request helpers are shared with the Render server.
import { getStore, type Store } from "@netlify/blobs";
import { ipKey, isResponse, json, makeUpdateJson, readJson } from "../../server/http.ts";

export function blobs(name: string): Store {
  return getStore({ name, consistency: "strong" });
}

export const updateJson = makeUpdateJson(blobs);

export { ipKey, isResponse, json, readJson };

export function clientIp(req: Request, ip: string | undefined): string {
  return ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
