// Film the end game screen in a real game (god mode on, 3 rounds).
// Drives the game to "over" via the API, recording the browser the whole
// time, so the winner screen + graph draw is on video.
// Run: node tests/film-endgame.mjs
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, recordVideo: { dir: OUT, size: { width: 390, height: 844 } } });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: "networkidle" });
// God mode via the title tap.
await page.locator('[data-testid="god-mode-title"]').click();
await page.locator('[data-testid="god-confirm"]').click();
await page.locator('[data-testid="player-name"]').fill("Kiren");
await page.locator('[data-testid="bot-count"] button', { hasText: "1" }).click();
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
const ids = await page.evaluate(() => {
  const keys = Object.keys(sessionStorage).filter((k) => k.startsWith("pp-room-"));
  return { playerId: sessionStorage.getItem("pp-player"), code: keys[0]?.replace("pp-room-", "") ?? "" };
});
// Set rounds to 3 via settings (god mode game), then start is already done
// (god mode goes straight in). We'll just play the default 30-round game is
// too long, so instead create a fresh 3-round game via API and point the
// browser at it.
const KIREN2 = crypto.randomUUID();
const created = await api({ action: "create", name: "Kiren", playerId: KIREN2, bots: 1, settings: { goal: 3000, rounds: 3, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: false, chestInstead: "fortune", chestGames: [], chat: true, god: false } });
const code2 = created.room.code;
await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "start" } });
await page.evaluate(({ code, playerId }) => {
  sessionStorage.setItem("pp-player", playerId);
  sessionStorage.setItem(`pp-room-${code}`, "Kiren");
}, { code: code2, playerId: KIREN2 });
await page.goto(`${BASE}?room=${code2}`, { waitUntil: "networkidle" });
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });

// Drive to "over", handling every phase.
let over = false;
let lastPhase = "";
for (let i = 0; i < 1500 && !over; i++) {
  const p = await api({ action: "poll", code: code2, playerId: KIREN2 });
  const t = p.room?.table; if (!t) break;
  if (t.phase === "over") { over = true; break; }
  if (t.phase !== lastPhase) { console.log("phase:", t.phase, "turn:", t.seats[t.turn]?.name, "lap:", t.lap); lastPhase = t.phase; }
  const cur = t.seats[t.turn];
  if (cur?.id === KIREN2) {
    try {
      if (t.phase === "turn") await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "roll" } });
      else if (t.phase === "buy") await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "buy" } });
      else if (t.phase === "card") {
        const ok = await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "cardPass" } }).catch(() => null);
        if (!ok) {
          // Needs a pick: choose a sensible property from the lots.
          const text = t.fortune?.text ?? "";
          const lots = t.lots || [];
          let idx = -1;
          if (/Heist/i.test(text)) idx = lots.findIndex((l) => l && l.owner && l.owner !== KIREN2);
          else if (/Online Shop/i.test(text)) idx = lots.findIndex((l, j) => l && !l.owner && (t.seats.find((s) => s.id === KIREN2)?.cash ?? 0) >= 50);
          else idx = lots.findIndex((l) => l && l.owner === KIREN2);
          if (idx >= 0) await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "cardPick", space: idx } }).catch(() => {});
        }
      } else if (t.phase === "auction") {
        await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "auctionPass" } }).catch(() => {});
      } else if (t.phase === "chest") await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "ready" } });
      else if (t.phase === "debt") await api({ action: "act", code: code2, playerId: KIREN2, command: { type: "pass" } });
    } catch (e) { /* ignore a single failed action; the next poll retries */ }
  }
  await sleep(150);
}
console.log("over:", over);
if (over) {
  await page.locator('[data-testid="winner"]').waitFor({ timeout: 20000 }).catch(() => {});
  // Let the graph draw (slow now) and the bubbles pop in.
  await sleep(9000);
  await page.screenshot({ path: `${OUT}/endgame-screen.png` });
  const p = await api({ action: "poll", code: code2, playerId: KIREN2 });
  for (const s of p.room?.table?.seats ?? []) {
    console.log(s.name, "worthLog:", JSON.stringify(s.worthLog), "worthNote:", JSON.stringify(s.worthNote));
  }
}
await ctx.close();
await browser.close();
console.log("done");
