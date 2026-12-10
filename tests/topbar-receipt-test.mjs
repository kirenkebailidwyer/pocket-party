// Top bar + receipt bar test (Part 3) — Playwright against the local server.
// Run: PORT=3000 npm start, then node tests/topbar-receipt-test.mjs
// Proves at iPhone width (390px):
//  1. the in-game HUD is exactly 2 lines in one box: line 1 Resign +
//     Music/Sound, line 2 the game settings (Goal £3,000, rounds left,
//     Overdraft –£500)
//  2. the receipt bar sits between the top bar and the player bar, is
//     labelled "receipt:", is two lines thick, and shows only the last 2
//     events (3+ events driven, newest 2 shown, oldest hidden)
//  3. a cash change makes the floating +/- number rise from the relevant
//     player's score toward the receipt bar, more opaque and slower than
//     the old 1s float (computed duration 1.5s, opacity still 1 past
//     halfway, ends ~86px above where it started, at the receipt bar)
//  4. the player bar (scores, worth, timer) is unchanged
import { chromium } from "playwright";
import { SPACES } from "../src/shared/board.ts";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

// God-mode room via the UI (title tap -> confirm -> name + 1 bot).
await page.goto(BASE, { waitUntil: "networkidle" });
await page.locator('[data-testid="god-mode-title"]').click();
await page.locator('[data-testid="god-confirm"]').click();
await page.locator('[data-testid="player-name"]').fill("Kiren");
await page.locator('[data-testid="bot-count"] button', { hasText: "1" }).click();
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
const ids = await page.evaluate(() => {
  const keys = Object.keys(sessionStorage).filter((k) => k.startsWith("pp-room-"));
  return { playerId: sessionStorage.getItem("pp-player"), code: keys[0]?.replace("pp-room-", "") ?? "" };
});
if (!ids.code || !ids.playerId) throw new Error(`room creation failed: ${JSON.stringify(ids)}`);
const KIREN = ids.playerId;
const pollRoom = async () => (await api({ action: "poll", code: ids.code, playerId: KIREN })).room;

// ---------- 1. Top bar: exactly 2 lines in one box ----------
await page.locator('[data-testid="hud"]').waitFor({ timeout: 10000 });
const hud = await page.evaluate(() => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, height: b.height, text: el.textContent ?? "" };
  };
  return { hud: box('[data-testid="hud"]'), l1: box('[data-testid="hud-line-1"]'), l2: box('[data-testid="hud-line-2"]') };
});
check("top bar renders as one box", Boolean(hud.hud), JSON.stringify(hud.hud));
check("line 1 holds Resign + Music/Sound", /Resign/.test(hud.l1?.text ?? "") && (hud.l1?.text ?? "").length < 40, hud.l1?.text ?? "");
check("line 2 holds the game settings", /Goal £3,000/.test(hud.l2?.text ?? "") && /rounds left/.test(hud.l2?.text ?? "") && /Overdraft\s*−£500/.test(hud.l2?.text ?? ""), hud.l2?.text ?? "");
check("line 1 sits directly above line 2 (two lines, one box)",
  Boolean(hud.l1 && hud.l2 && hud.l1.bottom <= hud.l2.top + 2 && hud.l2.top >= hud.hud.top && hud.l2.bottom <= hud.hud.bottom + 1),
  `l1 ${hud.l1?.top}-${hud.l1?.bottom} l2 ${hud.l2?.top}-${hud.l2?.bottom} hud ${hud.hud?.top}-${hud.hud?.bottom}`);
check("settings are NOT on line 1", !/Goal/.test(hud.l1?.text ?? ""), hud.l1?.text ?? "");

// ---------- 2. Receipt bar: position, label, two lines thick ----------
await page.locator('[data-testid="receipt-bar"]').waitFor({ timeout: 10000 });
const layout = await page.evaluate(() => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height) };
  };
  const rows = [...document.querySelectorAll('[data-testid="receipt-row"]')].map((el) => {
    const b = el.getBoundingClientRect();
    // textContent includes the coloured avatar initial ("K" + "Kiren …");
    // strip that one leading initial so the row reads as the log line.
    const raw = el.textContent ?? "";
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), text: el.querySelector("i") ? raw.slice(1) : raw };
  });
  return { hud: box('[data-testid="hud"]'), receipt: box('[data-testid="receipt-bar"]'), standing: box('[data-testid="standing"]'), rows };
});
check("receipt bar labelled 'receipt:'", (await page.locator('[data-testid="receipt-bar"]').textContent())?.includes("receipt:"), await page.locator('[data-testid="receipt-bar"]').textContent());
check("receipt bar sits between the top bar and the player bar",
  layout.hud.bottom < layout.receipt.top && layout.receipt.bottom < layout.standing.top,
  `hud ${layout.hud.bottom} receipt ${layout.receipt.top}-${layout.receipt.bottom} standing ${layout.standing.top}`);
check("small gap between top bar and receipt bar", layout.receipt.top - layout.hud.bottom <= 24, `gap=${layout.receipt.top - layout.hud.bottom}px`);
check("receipt bar is two lines thick (exactly 2 row slots)", layout.rows.length === 2, `rows=${layout.rows.length}`);
check("receipt bar rows are two distinct lines", layout.rows.length === 2 && layout.rows[0].bottom <= layout.rows[1].top + 1, JSON.stringify(layout.rows));
check("receipt bar shows the latest event at game start",
  await (async () => {
    const t0 = (await pollRoom()).table;
    const exp0 = expectedReceipt(t0.log, t0.seats);
    const norm = (s) => s.replace(/\s+/g, " ").trim();
    return exp0.length === 0 ? /Waiting for the first move/.test(layout.rows[0]?.text ?? "") : norm(layout.rows[0]?.text ?? "") === norm(exp0[0]);
  })(), layout.rows[0]?.text ?? "");
await page.screenshot({ path: `${OUT}/topbar-receipt.png`, clip: { x: 0, y: 0, width: 390, height: 280 } });

// ---------- Driver: keep Kiren's turns moving (bots act themselves) ----------
let scoredSeed = null;
async function actForKiren(t) {
  const me = t.seats.find((s) => s.id === KIREN);
  const myTurn = t.seats[t.turn]?.id === KIREN;
  try {
    if (t.phase === "turn" && myTurn) {
      if (me.jail > 0) return;
      await api({ action: "act", code: ids.code, playerId: KIREN, command: { type: "roll" } });
    } else if (t.phase === "buy" && myTurn) {
      const space = SPACES[me.pos];
      const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 99999;
      await api({ action: "act", code: ids.code, playerId: KIREN, command: me.cash - price >= 100 ? { type: "buy" } : { type: "pass" } });
    } else if (t.phase === "card" && myTurn) {
      await api({ action: "act", code: ids.code, playerId: KIREN, command: { type: "cardPass" } });
    } else if (t.phase === "debt") {
      const due = t.dues[0];
      if (due?.from === KIREN) {
        const owned = t.lots.map((lot, idx) => ({ lot, idx })).filter(({ lot }) => lot.owner === KIREN).map(({ idx }) => idx).sort((a, b) => (SPACES[a]?.price ?? 0) - (SPACES[b]?.price ?? 0));
        if (owned.length) await api({ action: "act", code: ids.code, playerId: KIREN, command: { type: "sell", space: owned[0] } });
      }
    } else if (t.phase === "chest" && t.chest) {
      if (!t.chest.playAt) {
        if (!t.chest.ready?.includes(KIREN)) await api({ action: "act", code: ids.code, playerId: KIREN, command: { type: "ready" } });
      } else if (scoredSeed !== t.chest.seed) {
        scoredSeed = t.chest.seed;
        await api({ action: "score", code: ids.code, playerId: KIREN, native: 0, text: "0" });
      }
    }
  } catch { /* not Kiren's turn / transient — the loop retries */ }
}
// godMove Kiren to the first still-unowned city in `candidates` and buy it.
// Returns the buy log line, or null if none of the candidates was buyable
// (e.g. the bot got there first).
async function buyNextSpace(candidates) {
  const deadline = Date.now() + 90000;
  const excluded = new Set();
  let moved = false;
  let target = -1;
  while (Date.now() < deadline) {
    const t = (await pollRoom()).table;
    if (t.phase === "over") throw new Error("game over before buying");
    const me = t.seats.find((s) => s.id === KIREN);
    const myTurn = t.seats[t.turn]?.id === KIREN;
    if (!moved && t.phase === "turn" && myTurn && me.jail === 0) {
      target = candidates.find((i) => !excluded.has(i) && !t.lots[i]?.owner);
      if (target == null) return null;
      await api({ action: "act", code: ids.code, playerId: KIREN, command: { type: "godMove", space: target } });
      moved = true;
      await sleep(400);
      continue;
    }
    if (moved && t.phase === "buy" && myTurn && me.pos === target) {
      await api({ action: "act", code: ids.code, playerId: KIREN, command: { type: "buy" } });
      await sleep(400);
      const after = (await pollRoom()).table;
      return after.log.find((l) => l.startsWith("Kiren bought ")) ?? `Kiren bought ${SPACES[target].name}`;
    }
    if (moved && t.phase === "turn" && me.pos === target) {
      // Landing resolved with no buy prompt (bot bought it in between, or
      // rent was paid) — rule this one out and try another candidate.
      excluded.add(target);
      moved = false;
    }
    await actForKiren(t);
    await sleep(400);
  }
  throw new Error("timed out buying");
}
const BUY_TARGETS = ["Delhi", "Bangkok", "Grenoble", "Madrid", "Aldi", "Punjab"].map((n) => SPACES.findIndex((s) => s.name === n));
// lines only, plain roll lines out, newest first.
function expectedReceipt(log, seats) {
  return log.filter((line) => {
    const seat = seats.find((item) => line.startsWith(item.name));
    if (!seat) return false;
    if (/^.+ rolled [\d +]+\.$/.test(line)) return false;
    return true;
  }).slice(0, 2);
}
async function receiptRows() {
  return await page.evaluate(() => [...document.querySelectorAll('[data-testid="receipt-row"]')].map((el) => {
    const raw = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    return el.querySelector("i") ? raw.slice(1) : raw;
  }));
}
// Re-poll the API log and the DOM together until they agree (the game keeps
// running, so a snapshot taken once can be stale by the time the DOM is
// read — the bot announcement holds give quiet windows where they agree).
async function waitForReceipt(timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  let last = { rows: [], expected: [], meaningful: [] };
  while (Date.now() < end) {
    const t = (await pollRoom()).table;
    const meaningful = t.log.filter((line) => {
      const seat = t.seats.find((item) => line.startsWith(item.name));
      return seat && !/^.+ rolled [\d +]+\.$/.test(line);
    });
    const expected = expectedReceipt(t.log, t.seats).map((s) => s.replace(/\s+/g, " ").trim());
    const rows = await receiptRows();
    last = { rows, expected, meaningful };
    if (expected.length > 0 && expected.every((line, i) => rows[i] === line)) return last;
    await sleep(300);
  }
  return last;
}

// ---------- 3. Floating +/- number: from the score, up to the receipt bar ----------
// First buy (Delhi) — watch Kiren's half for the pop the moment it mounts.
const popLoc = page.locator(".half", { has: page.locator(`[data-testid="cash-${KIREN}"]`) }).locator('[data-testid="cash-pop"]');
const buyPromise = buyNextSpace(BUY_TARGETS);
// Poll the DOM every 50ms so the pop is caught near the start of its flight.
let firstSeen = null;
let buyError = null;
buyPromise.catch((e) => { buyError = e; });
const popDeadline = Date.now() + 60000;
while (!firstSeen && Date.now() < popDeadline && !buyError) {
  if (await popLoc.count() > 0) {
    firstSeen = await page.evaluate(() => {
      const pop = [...document.querySelectorAll('[data-testid="cash-pop"]')].find((el) => {
        const half = el.closest(".half");
        return half?.querySelector('[data-testid^="cash-"]')?.textContent != null && half.textContent?.includes("Kiren");
      });
      if (!pop) return null;
      const money = pop.closest(".half")?.querySelector(".money");
      const b = pop.getBoundingClientRect();
      const m = money?.getBoundingClientRect();
      const cs = getComputedStyle(pop);
      return { top: b.top, moneyTop: m?.top ?? null, duration: cs.animationDuration, opacity: cs.opacity };
    });
  }
  if (!firstSeen) await sleep(50);
}
const buyLine1 = await buyPromise.catch(() => null);
check("first buy happened", Boolean(buyLine1), buyError ? `error: ${buyError.message}` : String(buyLine1));
check("floating number appears on a cash change", Boolean(firstSeen), JSON.stringify(firstSeen));
check("float is slower than the old 1s (computed 1.5s)", firstSeen?.duration === "1.5s", `duration=${firstSeen?.duration}`);
check("floating number starts at the player's score",
  firstSeen && firstSeen.moneyTop != null && Math.abs(firstSeen.top - firstSeen.moneyTop) <= 12,
  `popTop=${firstSeen?.top} moneyTop=${firstSeen?.moneyTop}`);
// Mid-flight (~800ms in): still fully opaque, well on its way up.
await sleep(800);
const mid = await page.evaluate(() => {
  const pop = [...document.querySelectorAll('[data-testid="cash-pop"]')].find((el) => el.closest(".half")?.textContent?.includes("Kiren"));
  if (!pop) return null;
  const b = pop.getBoundingClientRect();
  return { top: b.top, opacity: getComputedStyle(pop).opacity };
});
check("mid-flight the number is still fully readable (opacity 1 past halfway)",
  mid && Number(mid.opacity) === 1, `opacity=${mid?.opacity} at ~800ms of 1500ms`);
check("mid-flight the number has risen well above the score",
  mid && firstSeen && firstSeen.top - mid.top >= 25, `start=${firstSeen?.top} mid=${mid?.top}`);
await page.screenshot({ path: `${OUT}/float-up.png`, clip: { x: 0, y: 0, width: 390, height: 280 } });
// End of flight: at the receipt bar, faded out.
await sleep(1000);
const end = await page.evaluate(() => {
  const pop = [...document.querySelectorAll('[data-testid="cash-pop"]')].find((el) => el.closest(".half")?.textContent?.includes("Kiren"));
  const receipt = document.querySelector('[data-testid="receipt-bar"]')?.getBoundingClientRect();
  if (!pop) return null;
  const b = pop.getBoundingClientRect();
  return { top: b.top, opacity: getComputedStyle(pop).opacity, receiptBottom: receipt?.bottom ?? null };
});
check("at the end of the flight the number has faded out", end && Number(end.opacity) === 0, `opacity=${end?.opacity}`);
check("the number ends up at the receipt bar (travel ~86px from the score)",
  end && firstSeen && end.receiptBottom != null && Math.abs(end.top - end.receiptBottom) <= 14 && firstSeen.top - end.top >= 70,
  `start=${firstSeen?.top} end=${end?.top} receiptBottom=${end?.receiptBottom} travel=${firstSeen ? firstSeen.top - end.top : null}`);

// ---------- 2 (cont). Receipt bar shows only the last 2 events ----------
const buyLine2 = await buyNextSpace(BUY_TARGETS);
check("second buy happened", Boolean(buyLine2), String(buyLine2));
const buyLine3 = await buyNextSpace(BUY_TARGETS);
check("third buy happened", Boolean(buyLine3), String(buyLine3));
const { rows, expected, meaningful } = await waitForReceipt();
check("3+ meaningful events have happened", meaningful.length >= 3, `meaningful=${meaningful.length} log=${JSON.stringify(meaningful.slice(0, 4))}`);
check("receipt bar still shows exactly 2 rows", rows.length === 2, `rows=${JSON.stringify(rows)}`);
check("receipt bar shows the newest event", expected[0] ? rows[0] === expected[0] : false, `row0=${rows[0]} expected=${expected[0]}`);
check("receipt bar shows the second-newest event", expected[1] ? rows[1] === expected[1] : false, `row1=${rows[1]} expected=${expected[1]}`);
const oldestShown = rows.some((r) => meaningful[2] && r === meaningful[2]);
check("the oldest event is NOT in the receipt bar", !oldestShown && meaningful.length >= 3, `rows=${JSON.stringify(rows)} oldest=${meaningful[2]}`);
await page.screenshot({ path: `${OUT}/receipt-last2.png`, clip: { x: 0, y: 0, width: 390, height: 280 } });

// ---------- 4. Player bar unchanged: scores, worth, timer ----------
const after = await pollRoom();
const meAfter = after.table.seats.find((s) => s.id === KIREN);
const cashText = await page.locator(`[data-testid="cash-${KIREN}"]`).textContent();
check("player bar still shows the player's cash", cashText?.includes(String(meAfter.cash)) ?? false, `cash=${cashText} api=${meAfter.cash}`);
check("player bar still shows the player's worth", (await page.locator(`[data-testid="worth-${KIREN}"]`).count()) === 1, "");
check("turn timer still shows", await page.locator('[data-testid="turn-clock"]').isVisible(), "");
check("both players still listed in the player bar", (await page.locator('[data-testid="standing"] .half').count()) === 2, "");

check("zero page/console errors", errors.length === 0, errors.join(" | "));
await browser.close();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
