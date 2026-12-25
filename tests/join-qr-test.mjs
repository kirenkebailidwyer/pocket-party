// Join QR beside the room code in the lobby (Kiren 2026-12-25): scan
// with a phone camera -> game opens with the room code prefilled.
// Lobby only, never in game. QR generated client-side, no external service.
// Run: PORT=3100 npm start, then node tests/join-qr-test.mjs
import { chromium } from "playwright";
import { createRequire } from "node:module";
const require = createRequire("/tmp/qrdecode/package.json");
const jsQR = require("jsqr");
const { PNG } = require("pngjs");
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const BASE = "http://127.0.0.1:3100";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (body) => (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();

function decodePng(buffer) {
  const png = PNG.sync.read(buffer);
  const found = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return found?.data ?? null;
}

// TV room + one player already in; TV sits in the lobby.
const SCREEN = crypto.randomUUID(), P1 = crypto.randomUUID();
const created = await api({ action: "create", playerId: SCREEN, tv: true });
const code = created.room.code;
await api({ action: "join", code, name: "Kiren", playerId: P1 });

const browser = await chromium.launch();
const errors = [];
const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); };
async function attach(page, id, tvMode = false) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(([c, i, t]) => {
    sessionStorage.setItem("pp-player", i);
    sessionStorage.setItem(`pp-room-${c}`, t ? "TV" : "Kiren");
    if (t) sessionStorage.setItem(`pp-tv-${c}`, "1");
  }, [code, id, tvMode]);
  await page.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
}

const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
watch(tv);
await attach(tv, SCREEN, true);
await tv.locator('[data-testid="join-qr"]').waitFor({ timeout: 8000 });
await sleep(600);
const qrBox = await tv.locator('[data-testid="join-qr"] svg').boundingBox();
const codeBox = await tv.locator('[data-testid="room-code"]').boundingBox();
const qrUrl = await tv.locator('[data-testid="join-qr"]').getAttribute("data-url");
console.log("TV 720p QR", JSON.stringify(qrBox), "code", JSON.stringify(codeBox), qrUrl);
check("TV lobby QR present beside room code", !!qrBox && !!codeBox && qrBox.x > codeBox.x);
check("TV QR big enough to scan (232px square)", Math.abs(qrBox.width - 232) <= 2 && Math.abs(qrBox.height - 232) <= 2, JSON.stringify(qrBox));
check("QR encodes join link with room code", qrUrl === `${BASE}/?room=${code}`, qrUrl);
check("room code still shown", (await tv.locator('[data-testid="room-code"]').innerText()) === code);
const decoded = decodePng(await tv.locator('[data-testid="join-qr"]').screenshot());
check("QR decodes (camera-style) to the join link", decoded === `${BASE}/?room=${code}`, String(decoded));
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-join-qr-tv-720.png" });

await tv.setViewportSize({ width: 1920, height: 1080 });
await sleep(600);
const qrBox1080 = await tv.locator('[data-testid="join-qr"] svg').boundingBox();
check("1080p QR still 232px square, in viewport", Math.abs(qrBox1080.width - 232) <= 2 && qrBox1080.x + qrBox1080.width <= 1920, JSON.stringify(qrBox1080));
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-join-qr-tv-1080.png" });

// Scan-link landing: fresh phone opens the decoded URL -> Join panel,
// code prefilled, only a name to type.
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(phone);
await phone.goto(decoded, { waitUntil: "networkidle" });
await phone.locator('[data-testid="join-code"]').waitFor({ timeout: 8000 });
check("scan link opens Join with code prefilled", (await phone.locator('[data-testid="join-code"]').inputValue()) === code);
await phone.locator('[data-testid="player-name"]').fill("Sofia");
await phone.locator('[data-testid="join-go"]').click();
await phone.locator('[data-testid="player-list"]').waitFor({ timeout: 8000 });
check("joined straight into lobby, colour picker next", (await phone.locator('[data-testid="color-picker"]').count()) === 1);
check("mobile lobby QR present too", (await phone.locator('[data-testid="join-qr"]').count()) === 1);
const mQr = await phone.locator('[data-testid="join-qr"] svg').boundingBox();
check("mobile QR 118px square, no overflow", Math.abs(mQr.width - 118) <= 2 && mQr.x + mQr.width <= 390, JSON.stringify(mQr));
await phone.screenshot({ path: "/home/hatch/workspace/monoparty-join-qr-mobile-lobby.png" });

// Start the game: QR must NOT appear in game (TV board or controller).
await api({ action: "act", code, playerId: SCREEN, command: { type: "start" } });
await sleep(1800);
check("no QR on TV board in game", (await tv.locator('[data-testid="join-qr"]').count()) === 0);
check("no QR on phone controller in game", (await phone.locator('[data-testid="join-qr"]').count()) === 0);
const board = await tv.locator('[data-testid="board"]').boundingBox().catch(() => null);
console.log("TV board", JSON.stringify(board));

const realErrors = errors.filter((e) => !/vibrate/.test(e));
check("console clean", realErrors.length === 0, realErrors.join(" | "));
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
