// Render leaderboard route. The handler is shared with Netlify; this file
// only plugs in the in-memory store and Render's client IP.
import { createLeaderboardHandler } from "./handlers/leaderboard.ts";
import { blobs, clientIp, ipKey, isResponse, json, readJson, updateJson } from "./util.ts";

export default createLeaderboardHandler({ blobs, clientIp, ipKey, isResponse, json, readJson, updateJson });
