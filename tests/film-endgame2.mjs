// Film the end game screen in a real game (low goal so it ends fast).
// Creates a game, sets a low goal (£1200) so it ends after ~1 lap, drives
// it to "over", and records the winner screen + graph draw on video.
// Run: node tests/film-endgame2.mjs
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
const KIREN = crypto.randomUUID();
const created = await api({ action: "create", name: "Kiren", playerId: KIREN, bots: 1 });
const code = created.room.code;
// Low goal (£1200) so the game ends after ~1 lap; no Party Chest (fortune
// instead) so no mini-game stalls.
await api({ action: "act", code, playerId: KIREN, command: { type: "settings", goal: 1200, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: false, chestInstead: "fortune", chestGames: [], chat: true, god: false } });
await api({ action: "act", code, playerId: KIREN, command: { type: "start" } });
await page.evaluate(({ code, playerId }) => {
  sessionStorage.setItem("pp-player", playerId);
  sessionStorage.setItem(`pp-room-${code}`, "Kiren");
}, { code, playerId: KIREN });
await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });

let over = false;
for (let i = 0; i < 1200 && !over; i++) {
  const p = await api({ action: "poll", code, playerId: KIREN });
  const t = p.room?.table; if (!t) break;
  if (t.phase === "over") { over = true; break; }
  const cur = t.seats[t.turn];
  if (cur?.id === KIREN) {
    try {
      if (t.phase === "turn") await api({ action: "act", code, playerId: KIREN, command: { type: "roll" } });
      else if (t.phase === "buy") await api({ action: "act", code, playerId: KIREN, command: { type: "buy" } });
      else if (t.phase === "card") {
        const ok = await api({ action: "act", code, playerId: KIREN, command: { type: "cardPass" } }).catch(() => null);
        if (!ok) {
          const text = t.fortune?.text ?? "";
          const lots = t.lots || [];
          let idx = -1;
          if (/Heist/i.test(text)) idx = lots.findIndex((l) => l && l.owner && l.owner !== KIREN);
          else if (/Online Shop/i.test(text)) idx = lots.findIndex((l) => l && !l.owner);
          else idx = lots.findIndex((l) => l && l.owner === KIREN);
          if (idx >= 0) await api({ action: "act", code, playerId: KIREN, command: { type: "cardPick", space: idx } }).catch(() => {});
        }
      } else if (t.phase === "auction") {
        await api({ action: "act", code, playerId: KIREN, command: { type: "auctionPass" } }).catch(() => {});
      } else if (t.phase === "debt") await api({ action: "act", code, playerId: KIREN, command: { type: "pass" } });
    } catch (e) { /* retry next poll */ }
  }
  await sleep(150);
}
console.log("over:", over);
if (over) {
  await page.locator('[data-testid="winner"]').waitFor({ timeout: 20000 }).catch(() => {});
  await sleep(9000);
  await page.screenshot({ path: `${OUT}/endgame-screen.png` });
  const p = await api({ action: "poll", code, playerId: KIREN });
  for (const s of p.room?.table?.seats ?? []) {
    console.log(s.name, "worthLog:", JSON.stringify(s.worthLog), "worthNote:", JSON.stringify(s.worthNote));
  }
}
await ctx.close();
await browser.close();
console.log("done");
