// Netlify leaderboard route. Same handler as Render, backed by Netlify Blobs.
import type { Context } from "@netlify/functions";
import { createLeaderboardHandler } from "../../server/handlers/leaderboard.ts";
import { blobs, clientIp, ipKey, isResponse, json, readJson, updateJson } from "./util.ts";

const handle = createLeaderboardHandler({ blobs, clientIp, ipKey, isResponse, json, readJson, updateJson });

export default function handler(req: Request, context: Context): Promise<Response> {
  return handle(req, context);
}
