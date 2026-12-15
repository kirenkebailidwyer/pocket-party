// TV tokens stay circular in the player's chosen colour, even on an
// older TV browser with no aspect-ratio support (Kiren 2026-12-15:
// tokens squished, colour not visible between the white borders).
// Run: PORT=3100 npm start, then node tests/tv-token-circle-test.mjs
import { chromium } from "playwright";
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const BASE = "http://127.0.0.1:3100";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (body) => (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
const browser = await chromium.launch();

// Old TV browser: aspect-ratio unsupported -> strip it from served CSS.
async function oldTvPage(viewport) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  // Simulate no aspect-ratio support (old Hisense browser): force it off.
  page.on("load", () => page.addStyleTag({ content: ".token,.fly-token{aspect-ratio:auto !important}" }).catch(() => {}));
  return page;
}
async function tvRoom(names) {
  const screen = crypto.randomUUID();
  const created = await api({ action: "create", playerId: screen, tv: true });
  const code = created.room.code;
  for (const name of names) await api({ action: "join", code, name, playerId: crypto.randomUUID() });
  return { screen, code };
}
async function openTv(page, { screen, code }) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(([c, i]) => { sessionStorage.setItem("pp-player", i); sessionStorage.setItem(`pp-room-${c}`, "TV"); sessionStorage.setItem(`pp-tv-${c}`, "1"); }, [code, screen]);
  await page.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
  await sleep(700);
  await api({ action: "act", code, playerId: screen, command: { type: "start" } });
  await sleep(1800);
}
const measure = (page) => page.evaluate(() => {
  const board = document.querySelector('[data-testid="board"]')?.getBoundingClientRect();
  const tokens = [...document.querySelectorAll(".token")].map((el) => {
    const b = el.getBoundingClientRect();
    return { w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10, x: Math.round(b.x), y: Math.round(b.y), bg: getComputedStyle(el).backgroundColor, radius: getComputedStyle(el).borderRadius };
  });
  return { board: board ? { w: Math.round(board.width), h: Math.round(board.height) } : null, tokens };
});
const circular = (t) => Math.abs(t.w - t.h) <= 1 && t.w >= 14;

// 2 players, old TV browser, 720p then 1080p (same room, resize)
{
  const room = await tvRoom(["Kiren", "Sofia"]);
  const tv = await oldTvPage({ width: 1280, height: 720 });
  await openTv(tv, room);
  let m = await measure(tv);
  console.log("720p", JSON.stringify(m));
  check("720p board square 662", m.board && Math.abs(m.board.w - 662) <= 4 && Math.abs(m.board.h - 662) <= 4, JSON.stringify(m.board));
  check("720p both tokens present", m.tokens.length === 2, JSON.stringify(m.tokens));
  check("720p tokens circular without aspect-ratio", m.tokens.every(circular), JSON.stringify(m.tokens));
  check("720p token colours are chosen red/yellow", m.tokens[0]?.bg === "rgb(229, 57, 53)" && m.tokens[1]?.bg === "rgb(245, 196, 0)", JSON.stringify(m.tokens));
  await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tv-token-720p.png" });
  const start = tv.locator('[data-testid="space-0"]');
  await start.screenshot({ path: "/home/hatch/workspace/monoparty-tv-token-closeup.png" }).catch(() => {});
  await tv.setViewportSize({ width: 1920, height: 1080 });
  await sleep(700);
  m = await measure(tv);
  console.log("1080p", JSON.stringify(m));
  check("1080p board square 994", m.board && Math.abs(m.board.w - 994) <= 4 && Math.abs(m.board.h - 994) <= 4, JSON.stringify(m.board));
  check("1080p tokens circular without aspect-ratio", m.tokens.length === 2 && m.tokens.every(circular), JSON.stringify(m.tokens));
  await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tv-token-1080p.png" });
  await tv.close();
}
// 6 players all on Start: every token circular, distinct spot, own colour
{
  const room = await tvRoom(["Kiren", "Sofia", "Maya", "Leo", "Ana", "Tom"]);
  const tv = await oldTvPage({ width: 1280, height: 720 });
  await openTv(tv, room);
  const m = await measure(tv);
  console.log("6p", JSON.stringify(m));
  check("6p all six tokens present", m.tokens.length === 6, JSON.stringify(m.tokens));
  check("6p tokens circular", m.tokens.every(circular), JSON.stringify(m.tokens));
  check("6p tokens in distinct spots", new Set(m.tokens.map((t) => `${t.x},${t.y}`)).size === 6, JSON.stringify(m.tokens));
  check("6p six distinct chosen colours", new Set(m.tokens.map((t) => t.bg)).size === 6, JSON.stringify(m.tokens));
  await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tv-token-6p.png" });
  await tv.close();
}
// Mobile regression: normal phone board, tokens circular, board 378
{
  const host = crypto.randomUUID(), guest = crypto.randomUUID();
  const created = await api({ action: "create", playerId: host, name: "Kiren" });
  const code = created.room.code;
  await api({ action: "join", code, name: "Sofia", playerId: guest });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await phone.addInitScript(({ id, c }) => { sessionStorage.setItem("pp-player", id); sessionStorage.setItem(`pp-room-${c}`, "Kiren"); }, { id: host, c: code });
  await phone.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
  await sleep(700);
  await api({ action: "act", code, playerId: host, command: { type: "start" } });
  await sleep(1800);
  const m = await measure(phone);
  console.log("mobile", JSON.stringify(m));
  check("mobile board 378 square", m.board && Math.abs(m.board.w - 378) <= 2 && Math.abs(m.board.h - 378) <= 2, JSON.stringify(m.board));
  check("mobile tokens circular", m.tokens.length === 2 && m.tokens.every(circular), JSON.stringify(m.tokens));
  await phone.screenshot({ path: "/home/hatch/workspace/monoparty-tv-token-mobile.png" });
  await phone.close();
}
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
