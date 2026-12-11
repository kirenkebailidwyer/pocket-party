// TV Mode Party Chest check (dev only): drives a TV room via the API until
// someone lands on Party Chest, then re-attaches a TV tab (as the screen)
// and a phone tab (as the player) and checks the TV shows the board with
// the look-at-phone announcement while the phone shows the chest game.
// Run with the local server up: npm start (port 3000).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const screenId = crypto.randomUUID();
const p1 = crypto.randomUUID();
const p2 = crypto.randomUUID();
const created = await api({ action: "create", playerId: screenId, tv: true });
const code = created.room.code;
await api({ action: "join", code, name: "Kiren", playerId: p1 });
await api({ action: "join", code, name: "Sofia", playerId: p2 });
await api({ action: "act", code, playerId: screenId, command: { type: "start" } });

// Drive the game until a Party Chest opens. Buy/pass, card/auction passes,
// and debt sales are handled so the game keeps moving.
let chestSeen = false;
for (let step = 0; step < 120 && !chestSeen; step += 1) {
  const { room } = await api({ action: "poll", code, playerId: p1 });
  const table = room.table;
  if (table.phase === "chest") { chestSeen = true; break; }
  if (table.phase === "over") break;
  const turnId = table.seats[table.turn]?.id;
  if (!turnId) break;
  if (table.phase === "buy") await api({ action: "act", code, playerId: turnId, command: { type: "pass" } });
  else if (table.phase === "card") await api({ action: "act", code, playerId: turnId, command: { type: "cardPass" } });
  else if (table.phase === "auction") await api({ action: "act", code, playerId: turnId, command: { type: "auctionPass" } });
  else if (table.phase === "debt") {
    const due = table.dues[0];
    if (due) {
      const owned = table.lots.map((lot, index) => ({ lot, index })).filter((item) => item.lot.owner === due.from);
      if (owned.length) await api({ action: "act", code, playerId: due.from, command: { type: "sell", space: owned[0].index } });
      else break;
    }
  } else if (table.phase === "turn") {
    const me = table.seats.find((seat) => seat.id === turnId);
    if (me?.justJailed && me.jail > 0) await api({ action: "act", code, playerId: turnId, command: { type: "jailStay" } });
    else await api({ action: "act", code, playerId: turnId, command: { type: "roll" } });
  }
  await sleep(1200);
}
check("a Party Chest opens in a TV game", chestSeen);

if (chestSeen) {
  const browser = await chromium.launch();
  const errors = [];
  const tv = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const page of [tv, phone]) {
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      // Benign Chrome notice: the game buzzes on your turn before the first
      // tap in a fresh tab (the normal game does the same). Not an app error.
      if (msg.text().includes("navigator.vibrate")) return;
      errors.push(`console: ${msg.text()}`);
    });
  }
  // Re-attach both tabs to the running room with the ids the API used.
  await tv.addInitScript(({ id, roomCode }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${roomCode}`, "TV");
    sessionStorage.setItem(`pp-tv-${roomCode}`, "1");
  }, { id: screenId, roomCode: code });
  await phone.addInitScript(({ id, roomCode }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${roomCode}`, "Kiren");
  }, { id: p1, roomCode: code });
  await tv.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
  await phone.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
  await tv.locator('[data-testid="tv-chest-note"]').waitFor({ timeout: 8000 });
  check("TV shows the board with the look-at-phone announcement", (await tv.locator('[data-testid="tv-chest-note"]').textContent())?.includes("look at your phone"));
  check("TV shows no mini-game on the board", (await tv.locator('[data-testid="board"]').isVisible()) && (await tv.locator('[data-testid="chest-ready"]').count()) === 0);
  await tv.screenshot({ path: `${OUT}/tv-board-chest.png` });
  await phone.locator('[data-testid="controller"]').waitFor({ timeout: 8000 });
  // The controller waits for the token move to play out on the TV before
  // it updates (overnight item 9a), so the chest screen appears a few
  // seconds after the TV note — wait for it instead of counting at once.
  await phone.locator('[data-testid="chest-ready"], [data-testid="chest-wait"]').first().waitFor({ timeout: 10000 });
  const chestReady = await phone.locator('[data-testid="chest-ready"]').count();
  const chestWait = await phone.locator('[data-testid="chest-wait"]').count();
  check("phone controller shows the Party Chest game (ready/waiting)", chestReady + chestWait >= 1, `ready=${chestReady} wait=${chestWait}`);
  // Ready-card contrast (phone-layout batch fix 10): the cream .card
  // inside the dark controller used to inherit the controller's cream
  // text, so the rules and the "Waiting" lines were pale-on-cream.
  // The card now reads in the dark controller ink — both lines must
  // clear 4.5:1 against the card background.
  if (chestReady >= 1) {
    const contrast = await phone.evaluate(() => {
      const card = document.querySelector('[data-testid="chest-ready"]');
      const rules = document.querySelector('[data-testid="game-rules"]');
      const li = document.querySelector('[data-testid="chest-ready"] .plain li');
      if (!card || !rules || !li) return null;
      const bg = getComputedStyle(card).backgroundColor;
      const lum = (rgb) => {
        const m = rgb.match(/[\d.]+/g).map(Number);
        const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
      };
      const ratio = (fg) => {
        const l1 = lum(fg), l2 = lum(bg);
        return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
      };
      return { bg, rules: ratio(getComputedStyle(rules).color), waiting: ratio(getComputedStyle(li).color) };
    });
    check("Ready card rules text reads against the cream card (≥4.5:1)", contrast !== null && contrast.rules >= 4.5, JSON.stringify(contrast));
    check("Ready card Waiting lines read against the cream card (≥4.5:1)", contrast !== null && contrast.waiting >= 4.5, JSON.stringify(contrast));
  }
  await phone.screenshot({ path: `${OUT}/tv-controller-chest.png` });
  check("no console errors or page errors in the chest flow", errors.length === 0, errors.slice(0, 5).join(" | "));
  await browser.close();
}

console.log(`\ntotal: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
