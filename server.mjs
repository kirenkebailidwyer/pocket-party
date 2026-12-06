// Render entrypoint: serves the built game from dist/ and answers the
// same /api/* endpoints the Netlify functions used to. Run with
// `node --experimental-strip-types server.mjs` (Node 22+).
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import roomsHandler from "./server/rooms.ts";
import leaderboardHandler from "./server/leaderboard.ts";
import { memoryStore } from "./server/store.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, "dist");
const PORT = Number(process.env.PORT || 3000);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function serveFile(res, filePath) {
  const data = await readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "content-type": MIME[ext] || "application/octet-stream",
    "cache-control": ext === ".html" ? "no-store" : "public, max-age=86400",
  });
  res.end(data);
}

async function serveStatic(req, res, pathname) {
  const decoded = decodeURIComponent(pathname);
  const target = path.resolve(DIST, `.${decoded}`);
  const filePath = target === DIST ? path.join(DIST, "index.html") : target;
  if (!filePath.startsWith(DIST)) {
    res.writeHead(403);
    res.end("forbidden");
    return;
  }
  try {
    await serveFile(res, filePath);
  } catch {
    // SPA fallback: any unknown path opens the game.
    try {
      await serveFile(res, path.join(DIST, "index.html"));
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  }
}

async function handleApi(req, res, pathname, search) {
  const body = await readBody(req);
  const init = { method: req.method, headers: req.headers };
  if (req.method !== "GET" && req.method !== "HEAD" && body) init.body = body;
  const request = new Request(`http://local${pathname}${search}`, init);
  const handler = pathname === "/api/rooms" ? roomsHandler : leaderboardHandler;
  const response = await handler(request, { ip: req.socket.remoteAddress });
  const text = await response.text();
  res.writeHead(response.status, {
    "content-type": response.headers.get("content-type") || "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(text);
}

// Drop rooms past their 4-hour expiry, plus chest scores for rooms
// that no longer exist, so memory does not grow forever.
function sweepExpired() {
  const rooms = memoryStore("rooms");
  const now = Date.now();
  rooms.sweep((key, value) => {
    if (key.includes(":")) return false;
    const room = value;
    return !!room && typeof room === "object" && typeof room.expiresAt === "number" && room.expiresAt < now;
  });
  rooms.sweep((key) => {
    if (!key.includes(":chest:")) return false;
    const code = key.slice(0, key.indexOf(":"));
    return !rooms.has(code);
  });
}
setInterval(sweepExpired, 10 * 60 * 1000).unref();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;
    if (pathname === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
      return;
    }
    if (pathname === "/api/rooms" || pathname === "/api/leaderboard") {
      await handleApi(req, res, pathname, url.search);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      res.end("method not allowed");
      return;
    }
    await serveStatic(req, res, pathname);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500);
    res.end("server error");
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`pocket-party listening on 0.0.0.0:${PORT}`);
});
