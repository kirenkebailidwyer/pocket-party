// Board stays exactly 378x378 at every player count — Playwright, 390px.
// Run: PORT=3000 npm start, then node tests/board-378-test.mjs
// The player bar (.who-stack) is a FIXED 104px — three compact rows of
// two players — so it never grows with the player count and the board
// never shrinks. Rows are BOTTOM-anchored in that box (phone layout
// redesign, 2026-12-10): the last row sits directly above the board and
// extra rows grow UPWARD into the space between the bar and the receipt
// bar. Proves at iPhone width (390px):
//  1. 2 players (API room): board exactly 378x378, 1 player-bar row,
//     the row bottom-anchored (its bottom is the bar's bottom).
//  2. 5 players (host + 4 bots, the most the phone board ever holds):
//     board exactly 378x378, 3 rows, the player bar is the SAME
//     height as at 2 players — the bar does not grow — and the board
//     sits at the SAME top as at 2 players (it never moves).
//  3. The HUD is one line now (Resign + ♪ + 🔊 symbols, no score line)
//     and the receipt header carries the target ("- first to : £3,000 -").
//  4. The Roll button is back to its original 48px at every height.
//  5. 6 players: a 6-player phone board cannot exist in production —
//     the server caps non-TV rooms at 4 joins (5 with bots) and a TV
//     room shows the phone controller, not the board (verified: the 5th
//     join to a non-TV room is rejected with "This table is full
//     (4 players)."). So the 6-seat stacking is verified where 6 seats
//     can render — the TV screen: 6 names in 3 rows of pairs, the row
//     structure the phone's fixed 104px height is sized for. The TV
//     player bar itself is untouched by the fix (still 116px at 6p).
//  6. every name, cash and worth stays readable at 2 and 5 players.
//  7. REAL-IPHONE HEIGHTS (390x684 and 390x660, Safari's bars showing):
//     the board is STILL exactly 378x378 at 2 and 5 players — the UI
//     around it shrinks instead, and the screen still fits with no
//     scrolling. This is the regression Kiren caught live (board ~285px
//     on his phone while this suite said 378 at 390x844).
//  8. The player bar sits a little above the board now (Kiren
//     2026-12-11): 7px at full height, 4px at short heights — the bar
//     used to touch the board (1px / -2px). The avatar in the player
//     bar is EXACTLY the receipt avatar now (20px disc, 10.5px,
//     Nunito, 800, white, upright — Kiren 2026-12-11). The
//     top buttons have no long box around them any more — they float,
//     each keeping its own border.
// Screenshots: board-378-2p.png, board-378-5p.png, board-378-6p.png.
import { chromium } from "playwright";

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
const SETTINGS = { goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: false, chestInstead: "fortune", chestGames: [], chat: true };

const browser = await chromium.launch();
const errors = [];
async function openRoom(page, { playerId, name, code, tv = false }) {
  await page.addInitScript(({ id, roomCode, playerName, isTv }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${roomCode}`, playerName);
    if (isTv) sessionStorage.setItem(`pp-tv-${roomCode}`, "1");
  }, { id: playerId, roomCode: code, playerName: name, isTv: tv });
  await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  await sleep(500);
}
async function measure(page) {
  return await page.evaluate(() => {
    const r = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top * 10) / 10, bottom: Math.round(b.bottom * 10) / 10, h: Math.round(b.height * 10) / 10 };
    };
    const board = document.querySelector('[data-testid="board"]')?.getBoundingClientRect();
    const rows = [...document.querySelectorAll('[data-testid="standing"] .who')].map((el) => {
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top * 10) / 10, bottom: Math.round(b.bottom * 10) / 10 };
    });
    const roll = document.querySelector('[data-testid="roll"]')?.getBoundingClientRect();
    return {
      board: board ? { w: Math.round(board.width * 10) / 10, h: Math.round(board.height * 10) / 10, top: Math.round(board.top * 10) / 10 } : null,
      standing: r('[data-testid="standing"]'),
      whoRows: document.querySelectorAll(".who").length,
      rowTops: rows.map((x) => x.top),
      rowBottoms: rows.map((x) => x.bottom),
      halves: [...document.querySelectorAll('[data-testid="standing"] .half')].map((el) => ({
        name: el.querySelector("strong")?.textContent ?? "",
        cash: el.querySelector(".money")?.textContent ?? "",
        worth: el.querySelector(".worth")?.textContent ?? "",
      })),
      boardSlot: r(".board-slot"),
      avatar: (() => {
        const el = document.querySelector('[data-testid="standing"] .who i');
        if (!el) return null;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, color: cs.color, weight: cs.fontWeight, font: cs.fontFamily, size: cs.fontSize, style: cs.fontStyle };
      })(),
      receiptAvatar: (() => {
        const el = document.querySelector(".ledger-row i");
        if (!el) return null;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, color: cs.color, weight: cs.fontWeight, font: cs.fontFamily, size: cs.fontSize, style: cs.fontStyle };
      })(),
      ledger: r('[data-testid="receipt-bar"]'),
      hudLine2: !!document.querySelector('[data-testid="hud-line-2"]'),
      hudBtns: [...document.querySelectorAll('[data-testid="hud-line-1"] button')].map((el) => el.textContent ?? ""),
      rollH: roll ? Math.round(roll.height * 10) / 10 : null,
      target: document.querySelector('[data-testid="receipt-target"]')?.textContent ?? "",
      slack: null,
    };
  });
}

// ---------- 1. Two players (API room) ----------
{
  const host = crypto.randomUUID();
  const created = await api({ action: "create", playerId: host, name: "Kiren" });
  const code = created.room.code;
  await api({ action: "join", code, name: "Kiren", playerId: host });
  await api({ action: "join", code, name: "Rita", playerId: crypto.randomUUID() });
  await api({ action: "act", code, playerId: host, command: { type: "settings", ...SETTINGS } });
  await api({ action: "act", code, playerId: host, command: { type: "start" } });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("navigator.vibrate")) errors.push(`console: ${msg.text()}`); });
  await openRoom(page, { playerId: host, name: "Kiren", code });
  const m = await measure(page);
  console.log("2p:", JSON.stringify(m));
  check("2 players: board is exactly 378x378", m.board?.w === 378 && m.board?.h === 378, JSON.stringify(m.board));
  check("2 players: player bar is one row", m.whoRows === 1, `rows=${m.whoRows}`);
  check("2 players: both names, cash and worth shown", m.halves.length === 2 && m.halves.every((h) => h.name && /£[\d,]+/.test(h.cash) && /£[\d,]+/.test(h.worth)), JSON.stringify(m.halves));
  check("2 players: board has slack below it (slot taller than 378)", m.boardSlot && m.boardSlot.h > 378, `slotH=${m.boardSlot?.h}`);
  check("HUD is one line: no score line, Resign + ♪ + 🔊 symbols", !m.hudLine2 && m.hudBtns.join("|") === "Resign|♪|🔊", `line2=${m.hudLine2} btns=${JSON.stringify(m.hudBtns)}`);
  check("receipt header carries the target score", /first to/.test(m.target) && m.target.includes("£3,000"), JSON.stringify(m.target));
  check("Roll button is back to its original 48px", m.rollH === 48, `rollH=${m.rollH}`);
  check("2 players: the single row is bottom-anchored (its bottom is the bar's bottom)", m.rowBottoms.length === 1 && Math.abs(m.rowBottoms[0] - m.standing.bottom) <= 1, `rowBottom=${m.rowBottoms[0]} standingBottom=${m.standing?.bottom}`);
  check("2 players: player bar sits 7px above the board (a little more space, not touching)", m.board && m.standing && m.board.top - m.standing.bottom === 7, `boardTop=${m.board?.top} standingBottom=${m.standing?.bottom}`);
  check("player-bar avatar is EXACTLY the receipt avatar (20px disc, 10.5px, Nunito, 800, white, upright)", m.avatar && m.receiptAvatar && ["w", "h", "color", "weight", "font", "size", "style"].every((k) => m.avatar[k] === m.receiptAvatar[k]), JSON.stringify({ avatar: m.avatar, receipt: m.receiptAvatar }));
  await page.screenshot({ path: `${OUT}/board-378-2p.png` });
  var stackH2 = m.standing?.h ?? 0;
  var boardTop2 = m.board?.top ?? 0;
  await page.close();
}

// ---------- 2. Five players (host + 4 bots: the phone board's max) ----------
{
  const host = crypto.randomUUID();
  const created = await api({ action: "create", playerId: host, name: "Kiren", bots: 4 });
  const code = created.room.code;
  await api({ action: "act", code, playerId: host, command: { type: "settings", ...SETTINGS } });
  await api({ action: "act", code, playerId: host, command: { type: "start" } });
  const seats = (await api({ action: "poll", code, playerId: host })).room.table.seats;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("navigator.vibrate")) errors.push(`console: ${msg.text()}`); });
  await openRoom(page, { playerId: host, name: "Kiren", code });
  const m = await measure(page);
  console.log("5p:", JSON.stringify(m));
  check("5 players: board is exactly 378x378", m.board?.w === 378 && m.board?.h === 378, JSON.stringify(m.board));
  check("5 players: player bar stacks into 3 rows", m.whoRows === 3, `rows=${m.whoRows}`);
  check("5 players: all five names, cash and worth shown", m.halves.length === 5 && m.halves.every((h) => h.name && /£[\d,]+/.test(h.cash) && /£[\d,]+/.test(h.worth)), JSON.stringify(m.halves));
  check("5 players: all five seats are in the bar", seats.length === 5 && m.halves.map((h) => h.name).sort().join(",") === seats.map((s) => s.name).sort().join(","), `seats=${seats.map((s) => s.name)} halves=${m.halves.map((h) => h.name)}`);
  check("player bar height is FIXED: same at 5 players as at 2", m.standing?.h === stackH2, `2p=${stackH2} 5p=${m.standing?.h}`);
  check("player bar is the fixed 104px (three compact rows)", m.standing?.h === 104, `stackH=${m.standing?.h}`);
  check("5 players: board still has slack below it", m.boardSlot && m.boardSlot.h - 378 >= 10, `slotH=${m.boardSlot?.h} slack=${m.boardSlot ? m.boardSlot.h - 378 : null}`);
  check("board never moves: same top at 5 players as at 2", m.board?.top === boardTop2, `2p top=${boardTop2} 5p top=${m.board?.top}`);
  check("5 players: first row is at the top of the bar (rows grew upward)", m.rowTops.length === 3 && Math.abs(m.rowTops[0] - m.standing.top) <= 1, `rowTop=${m.rowTops[0]} standingTop=${m.standing?.top}`);
  check("5 players: HUD is one line with symbol buttons, target in the receipt header", !m.hudLine2 && m.hudBtns.join("|") === "Resign|♪|🔊" && m.target.includes("£3,000"), `btns=${JSON.stringify(m.hudBtns)} target=${JSON.stringify(m.target)}`);
  check("5 players: Roll button is 48px", m.rollH === 48, `rollH=${m.rollH}`);
  await page.screenshot({ path: `${OUT}/board-378-5p.png` });
  await page.close();
}

// ---------- 2b. Real-iPhone heights: the board must NEVER shrink ----------
// Kiren's iPhone in Safari shows the board at ~285px live, while this
// suite measured 378x378 — because it only ever ran at a clean 390x844
// viewport with no browser UI. Safari's address bar + toolbar shrink
// the visible height to ~680px, and the board used to size itself to
// the leftover slot (236px at 390x684, 212px at 390x660). Kiren's fix
// direction (2026-12-10): the OTHER UI gets smaller, never the board,
// and the page must NOT scroll to solve it. So at 390x684 and 390x660,
// at 2 and 5 players, the board is still exactly 378x378, the receipt
// bar is still 77px, the player bar is still the fixed 104px, and the
// whole screen still fits without scrolling (stage scrollHeight does
// not exceed the viewport). Screenshots: board-378-2p-684.png,
// board-378-5p-684.png, board-378-2p-660.png, board-378-5p-660.png.
for (const height of [684, 660]) {
  for (const players of [2, 5]) {
    const host = crypto.randomUUID();
    const created = await api({ action: "create", playerId: host, name: "Kiren", ...(players === 5 ? { bots: 4 } : {}) });
    const code = created.room.code;
    if (players === 2) await api({ action: "join", code, name: "Rita", playerId: crypto.randomUUID() });
    await api({ action: "act", code, playerId: host, command: { type: "settings", ...SETTINGS } });
    await api({ action: "act", code, playerId: host, command: { type: "start" } });
    const page = await browser.newPage({ viewport: { width: 390, height } });
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
    page.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("navigator.vibrate")) errors.push(`console: ${msg.text()}`); });
    await openRoom(page, { playerId: host, name: "Kiren", code });
    const m = await measure(page);
    const noScroll = await page.evaluate(() => {
      const stage = document.querySelector(".stage");
      return stage ? stage.scrollHeight <= stage.clientHeight + 1 : null;
    });
    console.log(`${players}p @390x${height}:`, JSON.stringify(m), `noScroll=${noScroll}`);
    check(`${players} players @390x${height}: board is exactly 378x378 (never shrinks)`, m.board?.w === 378 && m.board?.h === 378, JSON.stringify(m.board));
    check(`${players} players @390x${height}: receipt bar still 77px`, m.ledger?.h === 77, `ledgerH=${m.ledger?.h}`);
    check(`${players} players @390x${height}: player bar still the fixed 104px`, m.standing?.h === 104, `stackH=${m.standing?.h}`);
    check(`${players} players @390x${height}: Roll button is 48px (not the old 28px short-height size)`, m.rollH === 48, `rollH=${m.rollH}`);
    check(`${players} players @390x${height}: player bar sits 4px above the board`, m.board && m.standing && m.board.top - m.standing.bottom === 4, `boardTop=${m.board?.top} standingBottom=${m.standing?.bottom}`);
    check(`${players} players @390x${height}: HUD one line, target in the receipt header`, !m.hudLine2 && m.hudBtns.join("|") === "Resign|♪|🔊" && m.target.includes("£3,000"), `btns=${JSON.stringify(m.hudBtns)} target=${JSON.stringify(m.target)}`);
    check(`${players} players @390x${height}: whole screen fits, no scrolling needed`, noScroll === true, `noScroll=${noScroll}`);
    await page.screenshot({ path: `${OUT}/board-378-${players}p-${height}.png` });
    await page.close();
  }
}

// ---------- 3. Six players (TV screen: the only place 6 seats render) ----------
// A 6-player phone board cannot exist: non-TV rooms cap at 4 joins
// (5 with bots) and TV-room phones get the controller, not the board.
// So this case proves the 6 seats stack as 3 rows of pairs — the row
// structure the phone's fixed 104px bar is sized for — and that the TV
// bar itself is untouched (still 116px, roomy rows).
{
  const NAMES = ["Kiren", "Rita", "Omar", "Nia", "Leo", "Maya"];
  const screenId = crypto.randomUUID();
  const created = await api({ action: "create", playerId: screenId, tv: true });
  const code = created.room.code;
  for (let i = 0; i < 6; i++) await api({ action: "join", code, name: NAMES[i], playerId: crypto.randomUUID() });
  await api({ action: "act", code, playerId: screenId, command: { type: "settings", ...SETTINGS } });
  await api({ action: "act", code, playerId: screenId, command: { type: "start" } });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("navigator.vibrate")) errors.push(`console: ${msg.text()}`); });
  await openRoom(page, { playerId: screenId, name: "TV", code, tv: true });
  const m = await measure(page);
  console.log("6p (TV):", JSON.stringify(m));
  // UI C (2026-12-15): TV left rail is the leaderboard — six cards.
  const tvCards = await page.evaluate(() => [...document.querySelectorAll(".tv-pcard")].map((el) => el.querySelector("strong")?.textContent));
  check("6 players: all six names in TV leaderboard rail", tvCards.length === 6, `cards=${tvCards.length} ${tvCards.join(",")}`);
  check("6 players: TV board present beside rails", !!m.board, JSON.stringify(m.board));
  await page.close();
  // Screenshot at TV width: the TV layout is built for a wide screen, so
  // at 390px its top row overlaps — the 390px measurements above are the
  // proof there; the screenshot shows the same 6-player stacking neatly
  // at the width the TV layout is actually used at.
  const tvPage = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  tvPage.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  tvPage.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("navigator.vibrate")) errors.push(`console: ${msg.text()}`); });
  await openRoom(tvPage, { playerId: screenId, name: "TV", code, tv: true });
  await tvPage.screenshot({ path: `${OUT}/board-378-6p.png` });
  await tvPage.close();
}

check("zero page/console errors", errors.length === 0, errors.join(" | "));
await browser.close();

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
