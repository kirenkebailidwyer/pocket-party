// Two-dice + three-doubles tests.
// Server part (rigged dice, no browser): node --experimental-strip-types tests/two-dice-test.mjs
// UI part (needs the dev server): node tests/two-dice-test.mjs --ui
// Run both with: node --experimental-strip-types tests/two-dice-test.mjs --ui
import { emptyTable, apply, addSeat } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

function makeTable(twoDice) {
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now);
  addSeat(t, "rita", "Rita", now);
  t.phase = "turn";
  t.settings.twoDice = twoDice;
  // Own every lot so landings never open a buy, rent or auction.
  for (const lot of t.lots) lot.owner = "host1";
  t.seats[0].cash = 5000;
  return t;
}

function rigged(...values) {
  let i = 0;
  return () => values[i++ % values.length];
}

const rng = () => 0.5;

// The server ignores a roll-again within 1500ms of the turn start (a
// double-tap guard on the Roll button), so each roll uses a later clock.
let clock = Date.now();
function rollAt(t, playerId, ...values) {
  clock += 2000;
  apply(t, playerId, { type: "roll" }, clock, rng, rigged(...values));
}

// --- 1. Two-dice: move by the sum, both faces recorded ---
{
  const t = makeTable(true);
  rollAt(t, "host1", 3, 4);
  const host = t.seats[0];
  check("two-dice moves by the sum (3+4=7)", host.pos === 7, `pos=${host.pos}`);
  check("two-dice move carries both faces", (t.moves.at(-1)?.dice ?? []).join(",") === "3,4", JSON.stringify(t.moves.at(-1)?.dice));
  check("non-double does not hold the turn", t.held === false && t.turn === 1, `held=${t.held} turn=${t.turn}`);
}

// --- 2. Double = roll again; a non-double 6 does NOT roll again ---
{
  const t = makeTable(true);
  rollAt(t, "host1", 3, 3);
  const host = t.seats[0];
  check("double moves by the sum (3+3=6)", host.pos === 6, `pos=${host.pos}`);
  check("double holds the turn", t.held === true && t.turn === 0 && host.doubles === 1, `held=${t.held} turn=${t.turn} doubles=${host.doubles}`);
  check("double leaves both faces on the table", t.die === 3 && t.die2 === 3, `die=${t.die} die2=${t.die2}`);
  rollAt(t, "host1", 5, 1);
  check("non-double 6 moves by the sum (5+1=6)", host.pos === 12, `pos=${host.pos}`);
  check("non-double 6 does not hold the turn (6 rule off in two-dice mode)", t.held === false && t.turn === 1 && host.doubles === 0, `held=${t.held} turn=${t.turn} doubles=${host.doubles}`);
}

// --- 3. Two doubles then a non-double: no jail, counter resets ---
{
  const t = makeTable(true);
  rollAt(t, "host1", 2, 2);
  rollAt(t, "host1", 1, 1);
  const host = t.seats[0];
  check("two doubles in a row counted", host.doubles === 2 && host.pos === 6, `doubles=${host.doubles} pos=${host.pos}`);
  rollAt(t, "host1", 2, 3);
  check("non-double after two doubles: no jail, counter reset", host.doubles === 0 && host.jail === 0 && host.pos === 11 && t.turn === 1, `doubles=${host.doubles} jail=${host.jail} pos=${host.pos} turn=${t.turn}`);
}

// --- 4. Three doubles in a row: straight to Walkies, no move, no salary ---
{
  const t = makeTable(true);
  rollAt(t, "host1", 2, 2);
  rollAt(t, "host1", 1, 1);
  rollAt(t, "host1", 2, 2);
  const host = t.seats[0];
  check("three doubles: sent to Walkies", host.pos === 16 && host.jail === 3 && host.justJailed === true, `pos=${host.pos} jail=${host.jail} justJailed=${host.justJailed}`);
  check("three doubles: no move, no Start salary, counter reset", host.cash === 5000 && host.doubles === 0 && t.held === false, `cash=${host.cash} doubles=${host.doubles} held=${t.held}`);
  check("three doubles: turn stays with the jailed player", t.turn === 0, `turn=${t.turn}`);
  check("three doubles: announced in the log", (t.log ?? []).some((line) => line.includes("three doubles")), (t.log ?? []).slice(-2).join(" | "));
}

// --- 5. One-die mode unchanged: 6 = roll again, no doubles tracking ---
{
  const t = makeTable(false);
  rollAt(t, "host1", 6);
  const host = t.seats[0];
  check("one die: 6 moves 6 and holds the turn", host.pos === 6 && t.held === true && t.turn === 0, `pos=${host.pos} held=${t.held} turn=${t.turn}`);
  check("one die: no second face", t.die === 6 && t.die2 === null, `die=${t.die} die2=${t.die2}`);
  check("one die: doubles counter untouched", host.doubles === 0, `doubles=${host.doubles}`);
  rollAt(t, "host1", 3);
  check("one die: non-6 passes the turn", host.pos === 9 && t.held === false && t.turn === 1, `pos=${host.pos} held=${t.held} turn=${t.turn}`);
}

// --- 6. Landing on Walkies resets the doubles counter ---
{
  const t = makeTable(true);
  rollAt(t, "host1", 6, 6);
  const host = t.seats[0];
  check("double to position 12 counted", host.doubles === 1 && host.pos === 12, `doubles=${host.doubles} pos=${host.pos}`);
  rollAt(t, "host1", 2, 2);
  check("landing on Walkies resets the doubles counter", host.pos === 16 && host.jail === 3 && host.doubles === 0, `pos=${host.pos} jail=${host.jail} doubles=${host.doubles}`);
}

console.log(`\nserver: ${passed} passed, ${failed} failed`);

// ---------- UI part: lobby toggle + two dice on the board ----------
if (process.argv.includes("--ui")) {
  const { chromium } = await import("playwright");
  const BASE = "http://127.0.0.1:3000";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="menu-create"]').click();
  await page.locator('[data-testid="player-name"]').fill("Tester");
  await page.locator('[data-testid="bot-count"] button').nth(1).click(); // 1 bot
  await page.locator('[data-testid="create-game"]').click();
  await page.locator('[data-testid="two-dice-off"]').waitFor({ timeout: 5000 });
  check("two-dice defaults to Off in the lobby", (await page.locator('[data-testid="two-dice-off"]').getAttribute("class"))?.includes("is-on") === true);
  await page.locator('[data-testid="two-dice-on"]').click();
  await sleep(300);
  check("two-dice toggles On in the lobby", (await page.locator('[data-testid="two-dice-on"]').getAttribute("class"))?.includes("is-on") === true);
  await page.locator('[data-testid="start-game"]').click();
  // Wait for the human's turn (the bot may go first, and the board loads first).
  let rolled = false;
  for (let i = 0; i < 120; i++) {
    if (await page.locator('[data-testid="roll"]').count()) {
      await page.locator('[data-testid="roll"]').click();
      rolled = true;
      break;
    }
    await sleep(500);
  }
  check("roll button appears on the human turn", rolled);
  if (rolled) {
    await sleep(3000);
    const dice = page.locator(".dice-pair .die");
    const count = await dice.count();
    check("two dice render side by side after a roll", count === 2, `dice=${count}`);
    if (count === 2) {
      const pips0 = await dice.nth(0).locator(".pips i").count();
      const pips1 = await dice.nth(1).locator(".pips i").count();
      check("both dice show 1-6 pips", pips0 >= 1 && pips0 <= 6 && pips1 >= 1 && pips1 <= 6, `pips=${pips0},${pips1}`);
      const bothVisible = (await page.locator('[data-testid="die"]').isVisible()) && (await page.locator('[data-testid="die-2"]').isVisible());
      check("both dice carry their test ids", bothVisible);
    }
    await page.screenshot({ path: "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files/two-dice-board.png" });
  }
  check("no console errors or page errors in the two-dice UI flow", errors.length === 0, errors.slice(0, 5).join(" | "));
  await browser.close();
  console.log(`\ntotal: ${passed} passed, ${failed} failed`);
}

if (failed > 0) process.exit(1);
