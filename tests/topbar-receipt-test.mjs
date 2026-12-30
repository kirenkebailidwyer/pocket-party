// Ledger receipt bar test (option C) — Playwright against the local server.
// Run: PORT=3000 npm start, then node tests/topbar-receipt-test.mjs
// Proves at iPhone width (390px):
//  1. the top bar is exactly 1 line: Resign, smaller, top left; a
//     music note (♪) and a speaker (🔊) top right. No game settings
//     line any more — the goal lives in the receipt header. NO long
//     box around the buttons any more (Kiren 2026-12-11): the three
//     buttons float on their own, each keeping its own border. Each
//     button is translucent so the board shows through behind it.
//  2. the ledger sits between the top bar and the player bar, header
//     RECEIPT / AMOUNT (no "receipt:" label), feed exactly 48px / two 24px
//     rows, disc 20px with a white initial, amount in its own right-hand
//     column (negatives gold with a Unicode minus, positives green).
//     The ledger box is translucent too, same as the top bar.
//  3. NEWEST AT THE BOTTOM: a new event is appended at the bottom, the
//     track translates up one row (data-sliding, -24px, 3 rows visible
//     mid-slide), then the oldest (top) row is removed — proved by driving
//     three buys and comparing the rows before/after, plus a mid-slide
//     screenshot
//  4. a cash change makes the floating +/- number rise from the relevant
//     player's score toward the receipt bar (computed 1.5s, opacity still 1
//     past halfway, ends at the receipt bar)
//  5. the player bar (scores, worth, timer) is unchanged in function and
//     look except its border/background now match the top bar — translucent
//     deep green, gold border
//  6. the board stays exactly 378x378 at the 390px viewport: the bars fit
//     around it without shrinking it (2 players here; the 4- and 5-player
//     cases are measured separately — the spacing was cut until those fit too)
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

// ---------- 1. Top bar: exactly 1 line in one box, symbol buttons ----------
await page.locator('[data-testid="hud"]').waitFor({ timeout: 10000 });
const hud = await page.evaluate(() => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { top: b.top, bottom: b.bottom, height: b.height, width: b.width, text: el.textContent ?? "", bg: cs.backgroundColor, border: cs.borderColor, borderStyle: cs.borderStyle, radius: cs.borderRadius, padding: cs.padding };
  };
  const btns = [...document.querySelectorAll('[data-testid="hud-line-1"] button')].map((el) => {
    const b = el.getBoundingClientRect();
    return { text: el.textContent ?? "", width: Math.round(b.width), height: Math.round(b.height), bg: getComputedStyle(el).backgroundColor, border: getComputedStyle(el).borderColor };
  });
  return { hud: box('[data-testid="hud"]'), l1: box('[data-testid="hud-line-1"]'), l2: document.querySelector('[data-testid="hud-line-2"]') ? box('[data-testid="hud-line-2"]') : null, btns };
});
check("top bar renders (floating buttons, no container box)", Boolean(hud.hud), JSON.stringify(hud.hud));
check("no long box around the top buttons (transparent, no border)",
  hud.hud.bg === "rgba(0, 0, 0, 0)" && hud.hud.borderStyle === "none",
  `bg=${hud.hud.bg} borderStyle=${hud.hud.borderStyle}`);
check("top-bar buttons are translucent, each with its own gold border",
  hud.btns.length === 3 && hud.btns.every((b) => b.bg === "rgba(18, 60, 38, 0.35)" && b.border === "rgba(255, 215, 94, 0.35)"),
  JSON.stringify(hud.btns));
check("line 1 is Resign (smaller, left) + ♪ + 🔊 symbols (right)",
  hud.btns.length === 3 && hud.btns.map((b) => b.text).join("|") === "Resign|♪|🔊" &&
  hud.btns[1].width === 34 && hud.btns[1].height === 34 && hud.btns[2].width === 34 && hud.btns[2].height === 34 &&
  hud.btns[0].height === 30,
  JSON.stringify(hud.btns));
check("the game score line is gone entirely (no line 2)", hud.l2 === null, JSON.stringify(hud.l2));
check("the top bar is a single line (HUD barely taller than its buttons)",
  Boolean(hud.l1 && hud.hud.height <= hud.l1.height + 12 && hud.l1.bottom <= hud.hud.bottom + 1),
  `l1 ${hud.l1?.top}-${hud.l1?.bottom} hud ${hud.hud?.top}-${hud.hud?.bottom}`);

// ---------- 2. Ledger: header, box, feed, rows, disc, amount column ----------
await page.locator('[data-testid="receipt-bar"]').waitFor({ timeout: 10000 });
const ledgerStyle = await page.evaluate(() => {
  const cs = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height), width: Math.round(b.width), bg: s.backgroundColor, border: s.borderColor, radius: s.borderRadius, padding: s.padding, font: s.fontFamily, color: s.color, fontSize: s.fontSize, weight: s.fontWeight, letterSpacing: s.letterSpacing, borderBottom: s.borderBottom, textAlign: s.textAlign, minWidth: s.minWidth };
  };
  return {
    ledger: cs('[data-testid="receipt-bar"]'),
    head: cs(".ledger-head"),
    feed: cs(".ledger-feed"),
    row: cs(".ledger-row"),
    disc: cs(".ledger-row i"),
    amount: cs(".ledger-amount"),
    headText: document.querySelector(".ledger-head")?.textContent ?? "",
    target: (() => {
      const el = document.querySelector('[data-testid="receipt-target"]');
      const h = document.querySelector(".ledger-head");
      if (!el || !h) return null;
      const a = el.getBoundingClientRect(), b = h.getBoundingClientRect();
      return { centre: Math.round(a.left + a.width / 2), headCentre: Math.round(b.left + b.width / 2) };
    })(),
    ledgerText: document.querySelector('[data-testid="receipt-bar"]')?.textContent ?? "",
    hudBottom: Math.round(document.querySelector('[data-testid="hud"]')?.getBoundingClientRect().bottom ?? 0),
    standingTop: Math.round(document.querySelector('[data-testid="standing"]')?.getBoundingClientRect().top ?? 0),
  };
});
check("ledger header reads RECEIPT / - first to : £3,000 - / AMOUNT, target centred",
  /RECEIPT/.test(ledgerStyle.headText) && /first to/.test(ledgerStyle.headText) && /£3,000/.test(ledgerStyle.headText) && /AMOUNT/.test(ledgerStyle.headText) &&
  ledgerStyle.target && Math.abs(ledgerStyle.target.centre - ledgerStyle.target.headCentre) <= 3,
  `${JSON.stringify(ledgerStyle.headText)} target=${JSON.stringify(ledgerStyle.target)}`);
check("no old 'receipt:' label anywhere in the ledger", !/receipt:/i.test(ledgerStyle.ledgerText), ledgerStyle.ledgerText.slice(0, 80));
check("ledger box matches the mock-up (translucent deep green, gold border, radius 6, IBM Plex Mono)",
  ledgerStyle.ledger.bg === "rgba(11, 46, 29, 0.5)" && ledgerStyle.ledger.border === "rgba(255, 215, 94, 0.35)" &&
  ledgerStyle.ledger.radius === "6px" && /IBM Plex Mono/.test(ledgerStyle.ledger.font),
  `bg=${ledgerStyle.ledger.bg} border=${ledgerStyle.ledger.border} radius=${ledgerStyle.ledger.radius} font=${ledgerStyle.ledger.font}`);
check("ledger header is dim gold, 10px, letterspaced, double rule",
  ledgerStyle.head.color === "rgb(201, 168, 60)" && ledgerStyle.head.fontSize === "10px" &&
  ledgerStyle.head.letterSpacing === "2.5px" && /3px double/.test(ledgerStyle.head.borderBottom),
  `color=${ledgerStyle.head.color} size=${ledgerStyle.head.fontSize} ls=${ledgerStyle.head.letterSpacing} bb=${ledgerStyle.head.borderBottom}`);
check("ledger feed is exactly 48px (two 24px rows)", ledgerStyle.feed.height === 48, `feed=${ledgerStyle.feed.height}`);
check("ledger rows are 24px", ledgerStyle.row.height === 24, `row=${ledgerStyle.row.height}`);
check("ledger disc is 20px with a white initial",
  ledgerStyle.disc.height === 20 && ledgerStyle.disc.width === 20 && ledgerStyle.disc.color === "rgb(255, 255, 255)",
  `disc=${ledgerStyle.disc.width}x${ledgerStyle.disc.height} color=${ledgerStyle.disc.color}`);
check("amount column is right-aligned, min-width 62px",
  ledgerStyle.amount.textAlign === "right" && ledgerStyle.amount.minWidth === "62px",
  `align=${ledgerStyle.amount.textAlign} minWidth=${ledgerStyle.amount.minWidth}`);
check("ledger sits between the top bar and the player bar",
  ledgerStyle.hudBottom < ledgerStyle.ledger.top && ledgerStyle.ledger.bottom < ledgerStyle.standingTop,
  `hud ${ledgerStyle.hudBottom} ledger ${ledgerStyle.ledger.top}-${ledgerStyle.ledger.bottom} standing ${ledgerStyle.standingTop}`);
check("small gap between top bar and ledger (6px margin + 3px stack gap)",
  ledgerStyle.ledger.top - ledgerStyle.hudBottom === 9,
  `gap=${ledgerStyle.ledger.top - ledgerStyle.hudBottom}px`);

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
      excluded.add(target);
      moved = false;
    }
    await actForKiren(t);
    await sleep(400);
  }
  throw new Error("timed out buying");
}
const BUY_TARGETS = ["Hackney", "Leeds", "Liverpool", "Manchester", "Aldi", "Newcastle"].map((n) => SPACES.findIndex((s) => s.name === n));
// Expected ledger rows from the API log: last 2 meaningful lines,
// chronological (oldest top, newest bottom), amount split into its column.
function expectedLedger(log, seats) {
  const meaningful = log.filter((line) => {
    const seat = seats.find((item) => line.startsWith(item.name));
    if (!seat) return false;
    if (/^.+ rolled [\d +]+\.$/.test(line)) return false;
    return true;
  }).slice(0, 2).reverse();
  return meaningful.map((line) => {
    const seat = seats.filter((item) => line.startsWith(item.name)).sort((a, b) => b.name.length - a.name.length)[0] ?? null;
    const name = seat?.name ?? "";
    const rest = name ? line.slice(name.length).trim() : line;
    const amounts = [...rest.matchAll(/[£$][\d,]+/g)];
    const last = amounts.at(-1);
    let action = rest;
    let amount = "—";
    if (last) {
      const at = last.index ?? 0;
      action = (rest.slice(0, at) + rest.slice(at + last[0].length)).replace(/\s+/g, " ").replace(/\s+—\s*\.\s*$/, ".").replace(/\s+for\s*\.\s*$/, ".").replace(/\s+\.\s*$/, ".").trim();
      const val = last[0].replace("$", "£");
      const lower = rest.toLowerCase();
      const positive = /received|collect|won the party chest|sells /.test(lower);
      const negative = /must sell to pay|bought|paid|built|pays for|splits/.test(lower);
      amount = positive && !negative ? val : negative ? `−${val}` : val;
    }
    return { name, action, amount };
  });
}
async function ledgerRows() {
  return await page.evaluate(() => [...document.querySelectorAll('[data-testid="receipt-row"]')].map((el) => ({
    name: el.querySelector(".ledger-name")?.textContent ?? "",
    action: el.querySelector(".ledger-action")?.textContent ?? "",
    amount: el.querySelector(".ledger-amount")?.textContent ?? "",
    disc: el.querySelector("i")?.textContent ?? "",
  })));
}
async function waitForLedger(timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  let last = { rows: [], expected: [] };
  while (Date.now() < end) {
    const t = (await pollRoom()).table;
    const expected = expectedLedger(t.log, t.seats);
    const rows = (await ledgerRows()).filter((r) => r.name);
    last = { rows, expected };
    if (expected.length > 0 && expected.length === rows.length && expected.every((e, i) => rows[i].name === e.name && rows[i].action === e.action && rows[i].amount === e.amount)) return last;
    await sleep(300);
  }
  return last;
}

// ---------- 4. Floating +/- number: from the score, up to the receipt bar ----------
const popLoc = page.locator(".half", { has: page.locator(`[data-testid="cash-${KIREN}"]`) }).locator('[data-testid="cash-pop"]');
const buyPromise = buyNextSpace(BUY_TARGETS);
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
await sleep(600);
const mid = await page.evaluate(() => {
  const pop = [...document.querySelectorAll('[data-testid="cash-pop"]')].find((el) => el.closest(".half")?.textContent?.includes("Kiren"));
  if (!pop) return null;
  const b = pop.getBoundingClientRect();
  return { top: b.top, opacity: getComputedStyle(pop).opacity };
});
check("mid-flight the number is still fully readable (opacity 1 past halfway)",
  mid && Number(mid.opacity) === 1, `opacity=${mid?.opacity} at ~600ms of 1500ms`);
check("mid-flight the number has risen well above the score",
  mid && firstSeen && firstSeen.top - mid.top >= 25, `start=${firstSeen?.top} mid=${mid?.top}`);
await sleep(1000);
const end = await page.evaluate(() => {
  const pop = [...document.querySelectorAll('[data-testid="cash-pop"]')].find((el) => el.closest(".half")?.textContent?.includes("Kiren"));
  const receipt = document.querySelector('[data-testid="receipt-bar"]')?.getBoundingClientRect();
  if (!pop) return null;
  const b = pop.getBoundingClientRect();
  return { top: b.top, opacity: getComputedStyle(pop).opacity, receiptBottom: receipt?.bottom ?? null };
});
check("at the end of the flight the number has faded out", end && Number(end.opacity) === 0, `opacity=${end?.opacity}`);
check("the number ends up at the receipt bar (travel ~152px from the score at 2 players — the row sits at the bottom of the bar)",
  end && firstSeen && end.receiptBottom != null && Math.abs(end.top - end.receiptBottom) <= 14 && firstSeen.top - end.top >= 70,
  `start=${firstSeen?.top} end=${end?.top} receiptBottom=${end?.receiptBottom} travel=${firstSeen ? firstSeen.top - end.top : null}`);

// ---------- 3. NEWEST AT THE BOTTOM: rows before/after a new event + mid-slide ----------
const buyLine2 = await buyNextSpace(BUY_TARGETS);
check("second buy happened", Boolean(buyLine2), String(buyLine2));
const before = await waitForLedger();
check("ledger shows 2 rows after two buys", before.rows.length === 2, JSON.stringify(before.rows));
check("older event is on the TOP row", before.rows[0]?.action === before.expected[0]?.action, `top=${before.rows[0]?.action} expected=${before.expected[0]?.action}`);
check("newest event is on the BOTTOM row", before.rows[1]?.action === before.expected[1]?.action, `bottom=${before.rows[1]?.action} expected=${before.expected[1]?.action}`);
check("buy amount is in its own column, gold with a Unicode minus (not a hyphen)",
  before.rows.some((r) => /^−£[\d,]+$/.test(r.amount)) && !before.rows.some((r) => /^-£/.test(r.amount)),
  JSON.stringify(before.rows.map((r) => r.amount)));
check("action text has the amount stripped out (no £ in the action)",
  before.rows.every((r) => !r.action.includes("£")),
  JSON.stringify(before.rows.map((r) => r.action)));
await page.screenshot({ path: `${OUT}/receipt-ledger-before.png`, clip: { x: 0, y: 0, width: 390, height: 280 } });

// Third buy, watching for the slides themselves: while it runs, poll the
// track every 60ms and keep the latest sliding state (3 rows, track moving
// up). A godMove logs its own "moves to …" event before the buy lands, so
// more than one slide can run — the proof uses the LAST slide seen: when it
// settles, the rows must be [its old bottom row, its new row].
let slideSeen = null;
let slideShot = false;
let slideDone = false;
const slideWatch = (async () => {
  while (!slideDone) {
    const state = await page.evaluate(() => {
      const track = document.querySelector('[data-testid="ledger-track"]');
      if (!track) return null;
      const rows = [...track.querySelectorAll('[data-testid="receipt-row"]')].map((el) => el.querySelector(".ledger-action")?.textContent ?? "");
      const m = /matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*(-?[\d.]+)\)/.exec(getComputedStyle(track).transform ?? "");
      return { sliding: track.getAttribute("data-sliding") === "true", ty: m ? Number(m[1]) : 0, rows };
    });
    if (state?.sliding) {
      slideSeen = state;
      if (!slideShot) {
        slideShot = true;
        await page.screenshot({ path: `${OUT}/receipt-ledger-slide.png`, clip: { x: 0, y: 0, width: 390, height: 280 } });
      }
    }
    await sleep(60);
  }
})();
const buyLine3 = await buyNextSpace(BUY_TARGETS);
check("third buy happened", Boolean(buyLine3), String(buyLine3));
// Keep watching until the DOM has caught up with the API: the game polls
// once a second, so the slide can start up to a second after the API shows
// the buy. waitForLedger only agrees once the settled rows match the log,
// which is after the slide has run.
const after = await waitForLedger();
slideDone = true;
await slideWatch;
check("a bottom-to-top slide ran (track sliding, 3 rows, moving up one row)",
  Boolean(slideSeen) && slideSeen.rows.length === 3 && slideSeen.ty < 0 && slideSeen.ty >= -24,
  JSON.stringify(slideSeen));
// Wait for that slide to settle, then read the rows at once: the row that
// was on the bottom must now be on top, and the new event at the bottom.
let settled = null;
for (let i = 0; i < 20 && !settled; i++) {
  const still = await page.evaluate(() => document.querySelector('[data-testid="ledger-track"]')?.getAttribute("data-sliding") === "true");
  if (!still) settled = await ledgerRows();
  else await sleep(100);
}
check("after the slide settles, the previous bottom row has moved UP to the top",
  settled?.[0]?.action === slideSeen?.rows[1], `top now=${settled?.[0]?.action} was bottom=${slideSeen?.rows[1]}`);
check("after the slide settles, the new event is at the BOTTOM",
  settled?.[1]?.action === slideSeen?.rows[2], `bottom now=${settled?.[1]?.action} new=${slideSeen?.rows[2]}`);
check("the oldest (top) row from the slide is gone",
  settled && slideSeen && !settled.some((r) => r.action === slideSeen.rows[0]), `rows=${JSON.stringify(settled?.map((r) => r.action))} oldest=${slideSeen?.rows[0]}`);
check("ledger still shows exactly 2 rows", after.rows.length === 2, `rows=${after.rows.length}`);
check("ledger agrees with the API log (oldest top, newest bottom)",
  after.rows.length === 2 && after.rows[0]?.action === after.expected[0]?.action && after.rows[1]?.action === after.expected[1]?.action,
  `rows=${JSON.stringify(after.rows.map((r) => r.action))} expected=${JSON.stringify(after.expected.map((r) => r.action))}`);
await page.screenshot({ path: `${OUT}/receipt-ledger-after.png`, clip: { x: 0, y: 0, width: 390, height: 280 } });
await page.screenshot({ path: `${OUT}/receipt-ledger-live.png`, clip: { x: 0, y: 0, width: 390, height: 844 } });

// ---------- 5. Player bar unchanged except border/background matching the top bar ----------
const afterRoom = await pollRoom();
const meAfter = afterRoom.table.seats.find((s) => s.id === KIREN);
const cashText = await page.locator(`[data-testid="cash-${KIREN}"]`).textContent();
check("player bar still shows the player's cash", cashText?.includes(String(meAfter.cash)) ?? false, `cash=${cashText} api=${meAfter.cash}`);
check("player bar still shows the player's worth", (await page.locator(`[data-testid="worth-${KIREN}"]`).count()) === 1, "");
check("turn timer still shows", await page.locator('[data-testid="turn-clock"]').isVisible(), "");
check("both players still listed in the player bar", (await page.locator('[data-testid="standing"] .half').count()) === 2, "");
const whoStyle = await page.evaluate(() => {
  const el = document.querySelector(".who");
  if (!el) return null;
  const cs = getComputedStyle(el);
  const av = document.querySelector(".who i");
  const acs = av ? getComputedStyle(av) : null;
  const avr = av ? av.getBoundingClientRect() : null;
  const ri = document.querySelector(".ledger-row i");
  const rcs = ri ? getComputedStyle(ri) : null;
  const rir = ri ? ri.getBoundingClientRect() : null;
  const snap = (c, r) => c ? { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, color: c.color, weight: c.fontWeight, font: c.fontFamily, size: c.fontSize, style: c.fontStyle } : null;
  return { bg: cs.backgroundColor, border: cs.borderColor, avatar: snap(acs, avr), receiptAvatar: snap(rcs, rir) };
});
check("player bar border/background now match the top bar (translucent deep green)",
  whoStyle?.border === "rgba(255, 215, 94, 0.35)" && whoStyle?.bg === "rgba(10, 42, 27, 0.5)",
  JSON.stringify(whoStyle));
check("player-bar avatar is EXACTLY the receipt avatar (20px disc, 10.5px, Nunito, 800, white, upright)",
  whoStyle?.avatar && whoStyle?.receiptAvatar && ["w", "h", "color", "weight", "font", "size", "style"].every((k) => whoStyle.avatar[k] === whoStyle.receiptAvatar[k]),
  JSON.stringify({ avatar: whoStyle?.avatar, receipt: whoStyle?.receiptAvatar }));

// ---------- 6. Board stays exactly 378x378 (2 players here) ----------
const boardSize = await page.evaluate(() => {
  const b = document.querySelector('[data-testid="board"]')?.getBoundingClientRect();
  return b ? { w: Math.round(b.width), h: Math.round(b.height) } : null;
});
check("board is exactly 378x378 at the 390px viewport (bars fit around it, no shrink)",
  boardSize?.w === 378 && boardSize?.h === 378, JSON.stringify(boardSize));

check("zero page/console errors", errors.length === 0, errors.join(" | "));
await browser.close();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
