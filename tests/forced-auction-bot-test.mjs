// Bot draws the Forced Auction fortune card — the bot lander must pick
// both sides and complete the trade promptly, instead of stalling until
// the 45s turn expiry rescues the auction ("Rita passes. The auction
// ends."). Regression test for the bot Forced Auction freeze.
// Server part only (in-process board, simulated clock):
//   node --experimental-strip-types tests/forced-auction-bot-test.mjs
import { emptyTable, apply, addSeat, tick } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const rng = () => 0.5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Drive the simulated clock in 500ms steps until the auction closes or
// the budget runs out. Returns the ms from the auction opening to close.
function driveUntilClosed(t, openedAt, budgetMs = 60000) {
  let clock = openedAt;
  while (t.phase === "auction" && clock - openedAt < budgetMs) {
    clock += 500;
    tick(t, clock);
  }
  return clock - openedAt;
}

function makeTable(tv = false) {
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now, tv);
  addSeat(t, "rita", "Rita", now);
  t.seats[1].bot = true;
  t.seats[0].cash = 1000;
  t.seats[1].cash = 1000;
  // Rita owns Brixton (1); Kiren owns Hackney (3) and Leeds (4).
  t.lots[1].owner = "rita";
  t.lots[3].owner = "host1";
  t.lots[4].owner = "host1";
  t.phase = "turn";
  t.turn = 1;
  t.turnStartedAt = now;
  return { t, now };
}

// --- Case 1: bot draws the Forced Auction fortune card (non-TV). ---
{
  const { t, now } = makeTable();
  const rita = t.seats[1];
  rita.pos = 7; // Manchester; a 1 lands on Fortune (8).
  let clock = now + 2000;
  // Rigged rng: CARD_KINDS[floor(0.55 * 8)] is "swap" (Forced auction).
  apply(t, "rita", { type: "roll" }, clock, () => 0.55, () => 1);
  check("bot draw opens a forced auction", t.phase === "auction" && t.auction?.forced === true, `phase=${t.phase} forced=${t.auction?.forced}`);
  check("forced auction starts at the lander step", t.auction?.step === "lander", `step=${t.auction?.step}`);
  check("no partner is set yet in a forced auction", t.auction?.partnerId == null, `partnerId=${t.auction?.partnerId}`);
  const openedAt = clock;
  const elapsed = driveUntilClosed(t, openedAt);
  console.log(`  (forced auction resolved in ${elapsed}ms)`);
  check("bot forced auction resolves well before the 45s expiry", elapsed < 20000, `elapsed=${elapsed}ms phase=${t.phase}`);
  check("the swap happened (owners traded)", t.lots[1]?.owner === "host1" && t.lots[3]?.owner === "rita", `lot1=${t.lots[1]?.owner} lot3=${t.lots[3]?.owner}`);
  check("trade is logged", (t.log[0] ?? "").includes("trade and each collect"), t.log[0] ?? "");
  check("auction did not end by passing", !(t.log ?? []).some((line) => line.includes("passes. The auction ends.")), t.log[0] ?? "");
}

// --- Case 2: TV mode, bot lands on Auction — the bot partner must accept. ---
// TV Mode makes the auction a forced-style trade where the partner
// (Player B) decides the swap, so the bot partner has to be driven at
// the accept step too.
{
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now, true);
  addSeat(t, "rita", "Rita", now);
  addSeat(t, "arlo", "Arlo", now);
  // A TV room has no host seat: seats[0] is Rita, seats[1] is Arlo.
  t.seats[0].bot = true;
  t.seats[1].bot = true;
  for (const seat of t.seats) seat.cash = 1000;
  // Rita owns Brixton (1); Arlo owns Hackney (3).
  t.lots[1].owner = "rita";
  t.lots[3].owner = "arlo";
  t.phase = "turn";
  t.turn = 0;
  t.turnStartedAt = now;
  const rita = t.seats[0];
  rita.pos = 23; // Essex; a 1 lands on Auction (24).
  let clock = now + 2000;
  apply(t, "rita", { type: "roll" }, clock, rng, () => 1);
  check("TV auction opens forced with partner deciding", t.phase === "auction" && t.auction?.forced === true && t.auction?.acceptBy === "partner", `phase=${t.phase} forced=${t.auction?.forced} acceptBy=${t.auction?.acceptBy}`);
  const openedAt = clock;
  const elapsed = driveUntilClosed(t, openedAt);
  console.log(`  (TV auction resolved in ${elapsed}ms)`);
  check("TV bot auction resolves well before the 45s expiry", elapsed < 20000, `elapsed=${elapsed}ms phase=${t.phase}`);
  check("TV swap happened (owners traded)", t.lots[1]?.owner === "arlo" && t.lots[3]?.owner === "rita", `lot1=${t.lots[1]?.owner} lot3=${t.lots[3]?.owner}`);
  check("TV trade is logged", (t.log[0] ?? "").includes("trade and each collect"), t.log[0] ?? "");
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
