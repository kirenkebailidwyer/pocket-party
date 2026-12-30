// Bot announcement-hold test (items 1+2 batch) — server part, rigged dice.
// Run: node --experimental-strip-types tests/bot-hold-test.mjs
// UI part (name colours in picture announcements + live-room dome timing):
//   PORT=3000 npm start, then node tests/bot-hold-ui-test.mjs
// Proves:
//  2.1 a bot does NOT act while a dome line ("is too poor") is showing —
//      it holds the full 2500ms from when the line was written, and acts
//      once the hold has passed (before the fix it acted after ~1.1s,
//      overwriting the announcement before anyone could read it)
//  2.2 a picture line ("bought ...") still holds the full 3500ms
//  2.3 a dice-roll line ("rolled 3.") holds 0 — the bot buys 1200ms after
//      its own roll, so roll lines never slow bots down
//  2.4 a suppressed roll-again line ("rolls again.") holds 0
//  2.5 a chest line ("Party Chest: ...") holds the bot's Ready for 2500ms
//  2.6 logAt is stamped with the time the latest log line was written
import { emptyTable, addBots, apply, tick } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const rng = () => 0.5;
function rigged(...values) {
  let i = 0;
  return () => values[i++ % values.length];
}

// Host Kiren + bots Rita (yellow) and Omar (green). The host rolls 1 onto
// Brixton and passes, so Rita's turn starts at the returned time.
function makeRoom(T0) {
  const t = emptyTable("host", "Kiren", T0);
  addBots(t, 2, T0);
  apply(t, "host", { type: "start" }, T0, rng, rigged());
  apply(t, "host", { type: "roll" }, T0 + 2000, rng, rigged(1));
  if (t.phase !== "buy") throw new Error(`setup: expected buy phase, got ${t.phase}`);
  apply(t, "host", { type: "pass" }, T0 + 4000, rng, rigged());
  if (t.turn !== 1 || t.phase !== "turn") throw new Error(`setup: expected Rita's turn, got turn=${t.turn} phase=${t.phase}`);
  return t;
}

// --- 2.6: logAt is stamped when the line is written ---
{
  const T0 = 1000000;
  const t = makeRoom(T0);
  t.seats[1].cash = 50; // Rita cannot afford Hackney (£100).
  const T2 = T0 + 6000;
  apply(t, "bot-1", { type: "roll" }, T2, rng, rigged(3)); // Hackney
  check("too-poor line is the latest log", t.log[0] === "Rita is too poor for Hackney.", t.log[0] ?? "");
  check("logAt is stamped with the write time", t.logAt === T2, `logAt=${t.logAt} expected=${T2}`);
  check("turn passed to Omar after the too-poor landing", t.turn === 2 && t.phase === "turn", `turn=${t.turn} phase=${t.phase}`);
}

// --- 2.1: dome line holds the next bot for the full 2500ms ---
{
  const T0 = 2000000;
  const t = makeRoom(T0);
  t.seats[1].cash = 50;
  const T2 = T0 + 6000;
  apply(t, "bot-1", { type: "roll" }, T2, rng, rigged(3)); // Hackney, too poor
  const before = t.log[0];
  check("bot does not act 1200ms after a dome line", tick(t, T2 + 1200, [], rigged(1)) === false && t.log[0] === before, `log=${t.log[0]}`);
  check("bot still holds at 2400ms", tick(t, T2 + 2400, [], rigged(1)) === false && t.log[0] === before, `log=${t.log[0]}`);
  check("bot acts once the 2500ms dome hold has passed", tick(t, T2 + 2500, [], rigged(1)) === true && t.log[0] !== before, `log=${t.log[0]}`);
}

// --- 2.2 + 2.3: picture line holds 3500ms, roll line holds 0 ---
{
  const T0 = 3000000;
  const t = makeRoom(T0);
  const T3 = T0 + 6000;
  apply(t, "bot-1", { type: "roll" }, T3, rng, rigged(3)); // Hackney, buy phase
  check("Rita opens the buy prompt on Hackney", t.phase === "buy", `phase=${t.phase}`);
  // The roll line ("Rita rolled 3.") is suppressed in the bubbles, so it
  // must not hold the bot: she buys 1200ms after her roll.
  const bought = tick(t, T3 + 1200, [], rigged(1));
  check("bot buys 1200ms after its own roll (roll lines hold 0)", bought === true && t.log[0] === "Rita bought Hackney for £100.", `log=${t.log[0]}`);
  const Tbuy = T3 + 1200;
  check("turn passed to Omar after the buy", t.turn === 2, `turn=${t.turn}`);
  check("next bot holds 2000ms after a picture line", tick(t, Tbuy + 2000, [], rigged(1)) === false, `log=${t.log[0]}`);
  check("next bot acts once the 3500ms picture hold has passed", tick(t, Tbuy + 3500, [], rigged(1)) === true, `log=${t.log[0]}`);
}

// --- 2.4: suppressed "rolls again." line holds 0 ---
{
  const T0 = 4000000;
  const t = makeRoom(T0);
  // Rita owns Glasgow and stands on it: a 6 carries her over Start (no buy
  // opens) and the held turn writes "Rita rolls again."
  t.lots[26].owner = "bot-1";
  t.seats[1].pos = 26;
  const T4 = T0 + 6000;
  apply(t, "bot-1", { type: "roll" }, T4, rng, rigged(6));
  check("six writes the roll-again line", t.log[0] === "Rita rolls again.", t.log[0] ?? "");
  const rollsBefore = t.rolls;
  // The roll-again guard ignores a roll within 1500ms of the turn start,
  // so probe at +2000ms: the bot must roll again, not wait out a hold.
  tick(t, T4 + 2000, [], rigged(2));
  check("bot rolls again 2000ms after a suppressed line (holds 0)", t.rolls === rollsBefore + 1, `rolls=${t.rolls} before=${rollsBefore} log=${t.log[0]}`);
}

// --- 2.5: chest line holds the bot's Ready for 2500ms ---
{
  const T0 = 5000000;
  const t = makeRoom(T0);
  const Tc = T0 + 6000;
  apply(t, "bot-1", { type: "roll" }, Tc, rng, rigged(2)); // Party Chest
  check("chest opens with a Party Chest line", t.phase === "chest" && (t.log[0] ?? "").startsWith("Party Chest: "), `phase=${t.phase} log=${t.log[0]}`);
  tick(t, Tc + 1000, [], rigged(1));
  check("bot does not mark Ready 1000ms after the chest line", !t.chest.ready.includes("bot-1"), `ready=${t.chest.ready.join(",")}`);
  tick(t, Tc + 2600, [], rigged(1));
  check("bot marks Ready once the 2500ms chest hold has passed", t.chest.ready.includes("bot-1"), `ready=${t.chest.ready.join(",")}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
