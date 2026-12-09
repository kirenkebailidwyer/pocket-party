// Film the end game screen in a real game (god mode).
// Buys up expensive properties, forces Rita to pay big rent (spike), then
// resigns after a few laps so the winner screen + graph is filmed.
// Run: node tests/film-endgame3.mjs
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
// Expensive city spaces (red group + high price), by index.
const TARGETS = [28, 30, 22, 27, 25, 19, 12, 11, 4, 3];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, recordVideo: { dir: OUT, size: { width: 390, height: 844 } } });
const page = await ctx.newPage();
const KIREN = crypto.randomUUID();
const created = await api({ action: "create", name: "Kiren", playerId: KIREN, bots: 1 });
const code = created.room.code;
await api({ action: "act", code, playerId: KIREN, command: { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: false, chestInstead: "fortune", chestGames: [], chat: true, god: true } });
await api({ action: "act", code, playerId: KIREN, command: { type: "start" } });
await page.goto(BASE, { waitUntil: "networkidle" });
await page.evaluate(({ code, playerId }) => {
  sessionStorage.setItem("pp-player", playerId);
  sessionStorage.setItem(`pp-room-${code}`, "Kiren");
}, { code, playerId: KIREN });
await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });

let over = false;
let targetIdx = 0;
let ritaTurns = 0;
for (let i = 0; i < 1500 && !over; i++) {
  const p = await api({ action: "poll", code, playerId: KIREN });
  const t = p.room?.table; if (!t) break;
  if (t.phase === "over") { over = true; break; }
  // After enough laps, resign to end the game and film the winner screen.
  if (t.lap >= 6) {
    await api({ action: "act", code, playerId: KIREN, command: { type: "forfeit" } }).catch(() => {});
    await sleep(1000);
    const p2 = await api({ action: "poll", code, playerId: KIREN });
    if (p2.room?.table?.phase === "over") { over = true; break; }
  }
  const cur = t.seats[t.turn];
  if (!cur) { await sleep(200); continue; }
  try {
    if (cur.id === KIREN) {
      if (t.phase === "turn") {
        // God-move to the next expensive unowned property and buy it.
        const target = TARGETS[targetIdx % TARGETS.length]; targetIdx++;
        await api({ action: "act", code, playerId: KIREN, command: { type: "godMove", space: target } });
      } else if (t.phase === "buy") {
        await api({ action: "act", code, playerId: KIREN, command: { type: "buy" } });
        // Build a house on it straight away so the rent is big (£420+) and
        // Rita paying it makes a proper spike (and a peach bubble).
        const bought = TARGETS[(targetIdx - 1 + TARGETS.length) % TARGETS.length];
        await api({ action: "act", code, playerId: KIREN, command: { type: "build", space: bought } }).catch(() => {});
      } else if (t.phase === "card") {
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
    } else {
      // Rita's turn: every 3rd turn, god-move her onto my best property so
      // she pays big rent (a spike). Otherwise let her roll normally so she
      // passes Start and the laps (and the graph) advance.
      ritaTurns++;
      if (t.phase === "turn" && ritaTurns % 3 === 0) {
        const myProps = (t.lots || []).map((l, j) => ({ l, j })).filter(({ l }) => l && l.owner === KIREN).map(({ j }) => j);
        if (myProps.length) {
          const dest = myProps[myProps.length - 1];
          await api({ action: "act", code, playerId: KIREN, command: { type: "godMove", space: dest } }).catch(() => {});
        }
      }
      // Otherwise Rita auto-plays via the server; just wait.
    }
  } catch (e) { /* retry next poll */ }
  await sleep(200);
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
