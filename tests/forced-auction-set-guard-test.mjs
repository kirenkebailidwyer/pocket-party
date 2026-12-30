// Forced-auction full-set guard: neither side may pick a property that is
// part of a complete set in a forced auction — bot or human, lander or
// partner. Regression test for the bot stealing a property from a full set.
// Server part only (in-process board, simulated clock):
//   node --experimental-strip-types tests/forced-auction-set-guard-test.mjs
import { emptyTable, apply, addSeat, tick, BoardError } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const rng = () => 0.5;
const swapRng = () => 0.55; // CARD_KINDS[floor(0.55 * 8)] is "swap" (Forced auction).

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

function makeTable() {
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now);
  addSeat(t, "rita", "Rita", now);
  t.seats[1].bot = true;
  t.seats[0].cash = 1000;
  t.seats[1].cash = 1000;
  t.phase = "turn";
  t.turnStartedAt = now;
  return { t, now };
}

// Bot Rita draws the swap card: pos 7 (Manchester), a 1 lands on Fortune (8).
function botDrawsSwap(t, now) {
  const rita = t.seats[1];
  rita.pos = 7;
  t.turn = 1;
  const clock = now + 2000;
  apply(t, "rita", { type: "roll" }, clock, swapRng, () => 1);
  return clock;
}

function expectSetPickRejected(t, playerId, space, now, label) {
  let threw = false;
  let message = "";
  try {
    apply(t, playerId, { type: "auctionSelect", space }, now, rng, () => 1);
  } catch (err) {
    threw = err instanceof BoardError;
    message = err?.message ?? "";
  }
  check(label, threw && /complete set/i.test(message), `threw=${threw} message=${message}`);
}

// --- Case 1: bot lander, rival holds a full green set + a non-set city. ---
// The bot must trade for the non-set city, never Brixton or Hackney.
{
  const { t, now } = makeTable();
  // Rita owns Manchester (7, sky — not a set). Kiren owns Brixton (1) + Hackney
  // (3, the full green set) and Leeds (4, sky — not a set).
  t.lots[7].owner = "rita";
  t.lots[1].owner = "host1";
  t.lots[3].owner = "host1";
  t.lots[4].owner = "host1";
  const openedAt = botDrawsSwap(t, now);
  check("bot forced auction opens", t.phase === "auction" && t.auction?.forced === true, `phase=${t.phase} forced=${t.auction?.forced}`);
  const elapsed = driveUntilClosed(t, openedAt);
  console.log(`  (bot forced auction resolved in ${elapsed}ms)`);
  check("bot forced auction resolves well before the 45s expiry", elapsed < 20000, `elapsed=${elapsed}ms phase=${t.phase}`);
  check("bot did NOT take Brixton (full green set)", t.lots[1]?.owner === "host1", `lot1=${t.lots[1]?.owner}`);
  check("bot did NOT take Hackney (full green set)", t.lots[3]?.owner === "host1", `lot3=${t.lots[3]?.owner}`);
  check("bot took Leeds (the non-set city) instead", t.lots[4]?.owner === "rita", `lot4=${t.lots[4]?.owner}`);
  check("bot offered its own Manchester", t.lots[7]?.owner === "host1", `lot7=${t.lots[7]?.owner}`);
}

// --- Case 2: bot lander, rival's only non-set property is a public. ---
// Publics (Aldi/Tesco/Waitrose/M&S) are not sets, so Aldi stays tradeable.
{
  const { t, now } = makeTable();
  t.lots[7].owner = "rita";
  t.lots[1].owner = "host1";
  t.lots[3].owner = "host1";
  t.lots[5].owner = "host1"; // Aldi
  const openedAt = botDrawsSwap(t, now);
  const elapsed = driveUntilClosed(t, openedAt);
  console.log(`  (bot forced auction resolved in ${elapsed}ms)`);
  check("bot took Aldi (a public is not a set)", t.lots[5]?.owner === "rita", `lot5=${t.lots[5]?.owner}`);
  check("bot did NOT take Brixton", t.lots[1]?.owner === "host1", `lot1=${t.lots[1]?.owner}`);
  check("bot did NOT take Hackney", t.lots[3]?.owner === "host1", `lot3=${t.lots[3]?.owner}`);
}

// --- Case 3: human lander in a forced auction. ---
// Kiren owns the full green set + Newcastle (9, non-set). Rita owns the full
// sky set (Leeds 4, Liverpool 6, Manchester 7) + Tesco (13, public).
{
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now);
  addSeat(t, "rita", "Rita", now);
  t.seats[0].cash = 1000;
  t.seats[1].cash = 1000;
  t.lots[1].owner = "host1";
  t.lots[3].owner = "host1";
  t.lots[9].owner = "host1";
  t.lots[4].owner = "rita";
  t.lots[6].owner = "rita";
  t.lots[7].owner = "rita";
  t.lots[13].owner = "rita";
  t.phase = "turn";
  t.turn = 0;
  t.turnStartedAt = now;
  const kiren = t.seats[0];
  kiren.pos = 7; // Manchester; a 1 lands on Fortune (8).
  let clock = now + 2000;
  apply(t, "host1", { type: "roll" }, clock, swapRng, () => 1);
  check("human forced auction opens", t.phase === "auction" && t.auction?.forced === true, `phase=${t.phase} forced=${t.auction?.forced}`);
  clock += 2000;
  expectSetPickRejected(t, "host1", 1, clock, "human cannot offer their own set property (Brixton)");
  apply(t, "host1", { type: "auctionSelect", space: 9 }, clock, rng, () => 1);
  check("human can offer a non-set property (Newcastle)", t.auction?.pick === 9, `pick=${t.auction?.pick}`);
  apply(t, "host1", { type: "auctionConfirm" }, clock, rng, () => 1);
  check("forced auction moves to the partner step", t.auction?.step === "partner", `step=${t.auction?.step}`);
  expectSetPickRejected(t, "host1", 4, clock, "human cannot take a rival's set property (Leeds)");
  apply(t, "host1", { type: "auctionSelect", space: 13 }, clock, rng, () => 1);
  check("human can take a rival's public (Tesco)", t.auction?.pick === 13, `pick=${t.auction?.pick}`);
  apply(t, "host1", { type: "auctionConfirm" }, clock, rng, () => 1);
  check("forced auction moves to the accept step", t.auction?.step === "accept", `step=${t.auction?.step}`);
  apply(t, "host1", { type: "auctionConfirm" }, clock, rng, () => 1);
  check("human forced trade completed", t.phase === "turn" && t.auction == null, `phase=${t.phase}`);
  check("human got Tesco, not a set property", t.lots[13]?.owner === "host1", `lot13=${t.lots[13]?.owner}`);
  check("rival got Newcastle", t.lots[9]?.owner === "rita", `lot9=${t.lots[9]?.owner}`);
  check("full sets untouched by the trade", t.lots[1]?.owner === "host1" && t.lots[3]?.owner === "host1" && t.lots[4]?.owner === "rita" && t.lots[6]?.owner === "rita" && t.lots[7]?.owner === "rita", `lots 1/3/4/6/7=${[1, 3, 4, 6, 7].map((i) => t.lots[i]?.owner).join("/")}`);
}

// --- Case 4: human partner in a normal auction cannot pick a set property. ---
{
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now);
  addSeat(t, "rita", "Rita", now);
  t.seats[0].cash = 1000;
  t.seats[1].cash = 1000;
  t.lots[9].owner = "host1"; // Newcastle
  t.lots[1].owner = "rita";
  t.lots[3].owner = "rita"; // full green set
  t.lots[13].owner = "rita"; // Tesco
  t.phase = "turn";
  t.turn = 0;
  t.turnStartedAt = now;
  const kiren = t.seats[0];
  kiren.pos = 23; // Essex; a 1 lands on Auction (24).
  let clock = now + 2000;
  apply(t, "host1", { type: "roll" }, clock, rng, () => 1);
  check("normal auction opens", t.phase === "auction" && t.auction?.forced !== true, `phase=${t.phase} forced=${t.auction?.forced}`);
  // Only one trader, so openAuction skips the "who" step and sets Rita
  // as partner straight away.
  check("single trader is auto-set as partner at the lander step", t.auction?.partnerId === "rita" && t.auction?.step === "lander", `partner=${t.auction?.partnerId} step=${t.auction?.step}`);
  apply(t, "host1", { type: "auctionSelect", space: 9 }, clock, rng, () => 1);
  apply(t, "host1", { type: "auctionConfirm" }, clock, rng, () => 1);
  check("normal auction moves to the partner step", t.auction?.step === "partner", `step=${t.auction?.step}`);
  expectSetPickRejected(t, "rita", 1, clock, "human partner cannot offer their own set property (Brixton)");
  apply(t, "rita", { type: "auctionSelect", space: 13 }, clock, rng, () => 1);
  check("human partner can offer a non-set property (Tesco)", t.auction?.pick === 13, `pick=${t.auction?.pick}`);
  apply(t, "rita", { type: "auctionConfirm" }, clock, rng, () => 1);
  check("normal auction moves to the accept step", t.auction?.step === "accept", `step=${t.auction?.step}`);
  apply(t, "host1", { type: "auctionConfirm" }, clock, rng, () => 1);
  check("normal trade completed without touching a set", t.phase === "turn" && t.lots[13]?.owner === "host1" && t.lots[9]?.owner === "rita" && t.lots[1]?.owner === "rita" && t.lots[3]?.owner === "rita", `lot13=${t.lots[13]?.owner} lot9=${t.lots[9]?.owner} lot1=${t.lots[1]?.owner} lot3=${t.lots[3]?.owner}`);
}

// --- Case 5: no valid pick at all — the swap card fizzles, no stall. ---
{
  // 5a: the rival owns only a full set.
  const { t, now } = makeTable();
  t.lots[7].owner = "rita";
  t.lots[1].owner = "host1";
  t.lots[3].owner = "host1";
  botDrawsSwap(t, now);
  check("swap fizzles when the rival owns only a full set", t.phase === "turn" && t.auction == null, `phase=${t.phase} auction=${t.auction != null}`);
  check("swap fizzle is announced", (t.log[0] ?? "").includes("nothing to choose"), t.log[0] ?? "");
  // 5b: the lander owns only a full set.
  const second = makeTable();
  second.t.lots[1].owner = "rita";
  second.t.lots[3].owner = "rita";
  second.t.lots[7].owner = "host1";
  botDrawsSwap(second.t, second.now);
  check("swap fizzles when the lander owns only a full set", second.t.phase === "turn" && second.t.auction == null, `phase=${second.t.phase} auction=${second.t.auction != null}`);
  check("lander fizzle is announced", (second.t.log[0] ?? "").includes("nothing to choose"), second.t.log[0] ?? "");
}

// --- Case 6: bot lander in a normal auction owns only a full set. ---
// The bot must pass cleanly instead of stalling until the 45s expiry.
{
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now);
  addSeat(t, "rita", "Rita", now);
  t.seats[1].bot = true;
  t.seats[0].cash = 1000;
  t.seats[1].cash = 1000;
  t.lots[1].owner = "rita";
  t.lots[3].owner = "rita"; // full green set, nothing else
  t.lots[9].owner = "host1";
  t.phase = "turn";
  t.turn = 1;
  t.turnStartedAt = now;
  const rita = t.seats[1];
  rita.pos = 23; // Essex; a 1 lands on Auction (24).
  let clock = now + 2000;
  apply(t, "rita", { type: "roll" }, clock, rng, () => 1);
  check("normal auction opens for the bot lander", t.phase === "auction", `phase=${t.phase}`);
  const openedAt = clock;
  const elapsed = driveUntilClosed(t, openedAt);
  console.log(`  (set-only bot auction resolved in ${elapsed}ms)`);
  check("set-only bot auction ends well before the 45s expiry", elapsed < 20000, `elapsed=${elapsed}ms phase=${t.phase}`);
  check("set-only bot auction ends by passing, no trade", t.phase === "turn" && t.lots[1]?.owner === "rita" && t.lots[3]?.owner === "rita" && t.lots[9]?.owner === "host1", `phase=${t.phase} lot1=${t.lots[1]?.owner} lot3=${t.lots[3]?.owner} lot9=${t.lots[9]?.owner}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
