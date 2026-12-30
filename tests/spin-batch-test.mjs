// Spin or Cash + TV auction + colours/tails unit tests.
// node --experimental-strip-types tests/spin-batch-test.mjs
import { readFileSync } from "node:fs";
import { emptyTable, addSeat, apply, tick, spinSectionForRoll, spaceBand, rentAmount, SPACES, GROUP_INK, SHOP_COLORS } from "../src/shared/board.ts";

let passed = 0, failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
let clock = 1_700_000_000_000;
const now = () => (clock += 1000);
function game({ tv = false, players = 2, lap = 9 } = {}) {
  const t = tv ? emptyTable("screen", "TV", clock, true) : emptyTable("a", "Kiren", clock);
  if (tv) addSeat(t, "a", "Kiren", clock);
  addSeat(t, "b", "Sofia", clock);
  if (players > 2) addSeat(t, "c", "Maya", clock);
  t.phase = "turn"; t.turn = 0; t.lap = lap; t.settings.goal = 99999;
  t.seats.forEach((s) => { s.cash = 1000; });
  return t;
}
function toChoice(t, pos = 30, die = 4) {
  t.seats[0].pos = pos;
  apply(t, "a", { type: "roll" }, now(), () => 0, () => die);
  return t;
}
function spinTo(t, sectionRoll, gold = 1) {
  t.spin.gold = gold;
  apply(t, "a", { type: "spinSpin" }, now(), () => 0);
  tick(t, clock + 3100, []); clock += 3100;
  apply(t, "a", { type: "spinStop" }, now(), () => sectionRoll);
  tick(t, clock + 2700, []); clock += 2700; // arrow lands
  tick(t, clock + 2600, []); clock += 2600; // 2.5s flash, then result applies
}

// Weights distribution
{
  const counts = Array(7).fill(0);
  for (let i = 0; i < 100000; i++) counts[spinSectionForRoll(i / 100000)]++;
  const pct = counts.map((c) => c / 1000);
  check("weights white 15 each", [0, 2, 6].every((i) => Math.abs(pct[i] - 15) < 0.2), pct.join(","));
  check("weights red 13.33 each", [1, 3, 5].every((i) => Math.abs(pct[i] - 13.33) < 0.2), pct.join(","));
  check("weights gold 15", Math.abs(pct[4] - 15) < 0.2, pct.join(","));
}
// Go pause normal round + remaining moves
{
  const t = game({ lap: 0 }); toChoice(t, 30, 4);
  check("go pause phase/stage", t.phase === "spin" && t.spin.stage === "collect" && t.seats[0].pos === 0);
  check("no collect before pause ends", t.seats[0].cash === 1000);
  tick(t, clock + 3700, []); clock += 3700;
  check("collect £200 then remaining 2 to Hackney buy", t.seats[0].cash === 1200 && t.seats[0].pos === 2 || t.seats[0].pos === 3, `${t.seats[0].cash} pos${t.seats[0].pos} phase${t.phase}`);
}
// Round 10 offer once + cash
{
  const t = game(); toChoice(t);
  check("round10 choice offered", t.spin.stage === "choice");
  apply(t, "a", { type: "spinCash" }, now(), () => 0);
  check("cash +200 happy result", t.seats[0].cash === 1200 && t.spin.happy === true);
  tick(t, clock + 3100, []); clock += 3100;
  check("cash remaining moves resolve", t.phase !== "spin" && t.seats[0].pos === 2 || t.seats[0].pos === 3);
  const t2 = game(); t2.seats[0].spinDecade = 1; toChoice(t2);
  check("once per decade", t2.spin.stage === "collect");
  const t3 = game(); t3.settings.spinCash = false; toChoice(t3);
  check("toggle off = collect only", t3.spin.stage === "collect");
}
// White sections
{
  const t = game(); toChoice(t); spinTo(t, 0.1);
  check("white +350", t.seats[0].cash === 1350 && t.spin.happy);
  const t2 = game(); t2.lots[1].owner = "a"; toChoice(t2); spinTo(t2, 0.35);
  check("white x2 rent 3 turns + rent doubled", t2.seats[0].doubleRent === 3 && rentAmount(t2, 1) === 20);
  const t3 = game(); t3.lots[1].owner = "a"; toChoice(t3); spinTo(t3, 0.92);
  tick(t3, clock + 3100, []); clock += 3100;
  check("free build pick stage", t3.spin.stage === "pick");
  apply(t3, "a", { type: "spinPick", space: 1 }, now(), () => 0);
  check("free build applied + resumed", t3.lots[1].buildings === 1 && t3.phase !== "spin");
}
// Red sections
{
  const t = game({ players: 3 }); toChoice(t); spinTo(t, 0.2);
  check("red pay £50 each", t.seats[0].cash === 900 && t.seats[1].cash === 1050 && t.seats[2].cash === 1050 && !t.spin.happy);
  const t2 = game(); toChoice(t2); spinTo(t2, 0.5);
  check("red walkies no salary", t2.seats[0].pos === 16 && t2.seats[0].jail === 3 && t2.seats[0].cash === 1000);
  tick(t2, clock + 3100, []); clock += 3100;
  check("walkies remaining cancelled, just-jailed flow", t2.phase === "turn" && t2.seats[0].justJailed === true);
  const t3 = game(); t3.lots[1].owner = "b"; toChoice(t3, 30, 3); spinTo(t3, 0.78);
  check("red x2 paid armed", t3.seats[0].doublePaid === true);
  tick(t3, clock + 3100, []); clock += 3100; // dest Brixton rent 10 doubled
  check("x2 paid rent charged double", t3.seats[0].cash === 980 && t3.seats[1].cash === 1020, `${t3.seats[0].cash}/${t3.seats[1].cash} pos${t3.seats[0].pos}`);
}
// Gold prizes
{
  const cases = [
    [0, (t) => t.seats[0].rentShield === 5, "gold rent shield"],
    [1, (t) => t.seats[0].cash === 1500, "gold +500"],
    [3, (t) => t.seats[0].stealShield === 5, "gold steal shield"],
    [4, (t) => t.seats[0].cash === 2000, "gold +1000"],
    [5, (t) => t.seats[0].walkiesCards === 1, "gold walkies card"],
  ];
  for (const [gold, fn, name] of cases) {
    const t = game(); toChoice(t); spinTo(t, 0.65, gold);
    check(name, fn(t) && t.spin.happy);
  }
  const t = game(); t.lots[1].owner = "a"; toChoice(t); spinTo(t, 0.65, 2);
  tick(t, clock + 3100, []); clock += 3100;
  apply(t, "a", { type: "spinPick", space: 1 }, now(), () => 0);
  check("gold super extension +250 rent", t.lots[1].super === 1 && rentAmount(t, 1) === 260);
}
// Shields in play + walkies card + expiry
{
  const t = game({ lap: 0 }); t.lots[1].owner = "b"; t.seats[0].rentShield = 2; t.seats[0].pos = 0;
  apply(t, "a", { type: "roll" }, now(), () => 0, () => 1);
  check("rent shield covers rent", t.seats[0].cash === 1000 && t.seats[1].cash === 1000);
  const w = game({ lap: 0 }); w.seats[0].walkiesCards = 1; w.seats[0].pos = 15;
  apply(w, "a", { type: "roll" }, now(), () => 0, () => 1);
  check("walkies card zero cost, no jail", w.seats[0].jail === 0 && w.seats[0].walkiesCards === 0);
}
// Timeout auto-cash + bot choice
{
  const t = game(); toChoice(t);
  tick(t, clock + 46000, []); clock += 46000;
  check("timeout auto-cash", t.seats[0].cash === 1200);
  const b = game(); b.seats[0].bot = true; b.seats[0].cash = 100; toChoice(b);
  tick(b, clock + 9000, []); clock += 9000;
  check("bot behind spins", b.spin.stage === "gold" || b.spin.stage === "wheel", b.spin.stage);
}
// Round 9 announcement
{
  const t = game({ lap: 7 }); t.turn = 1; t.seats[1].pos = 5;
  apply(t, "b", { type: "roll" }, now(), () => 0, () => 3);
  if (t.phase === "buy") apply(t, "b", { type: "pass" }, now(), () => 0);
  check("round9 announcement", t.log.some((l) => l.includes("Spin or Cash next round")), t.log.join("|"));
}
// TV auction flow 2p + 3p, accept/decline/back/full-set
function auctionGame(players = 2) {
  const t = game({ tv: true, players, lap: 0 });
  t.lots[1].owner = "a"; t.lots[4].owner = "b";
  if (players > 2) t.lots[9].owner = "c";
  t.seats[0].pos = 23;
  apply(t, "a", { type: "roll" }, now(), () => 0, () => 1); // Auction 24
  return t;
}
{
  const t = auctionGame(2);
  check("tv auction offer step", t.phase === "auction" && t.auction.step === "offer");
  apply(t, "a", { type: "auctionStart" }, now(), () => 0);
  apply(t, "a", { type: "auctionSelect", space: 1 }, now(), () => 0);
  apply(t, "a", { type: "auctionConfirm" }, now(), () => 0);
  check("tv auction who after own pick", t.auction.step === "who");
  apply(t, "a", { type: "auctionBack" }, now(), () => 0);
  check("tv auction back to lander", t.auction.step === "lander");
  apply(t, "a", { type: "auctionSelect", space: 1 }, now(), () => 0);
  apply(t, "a", { type: "auctionConfirm" }, now(), () => 0);
  apply(t, "a", { type: "auctionPickPartner", playerId: "b", space: 4 }, now(), () => 0);
  check("tv auction accept partner decides", t.auction.step === "accept" && t.auction.acceptBy === "partner");
  apply(t, "b", { type: "auctionConfirm" }, now(), () => 0);
  check("tv auction swap + bonus", t.lots[1].owner === "b" && t.lots[4].owner === "a" && t.seats[0].cash === 1100 && t.seats[1].cash === 1100);
  const d = auctionGame(3);
  apply(d, "a", { type: "auctionStart" }, now(), () => 0);
  apply(d, "a", { type: "auctionSelect", space: 1 }, now(), () => 0);
  apply(d, "a", { type: "auctionConfirm" }, now(), () => 0);
  apply(d, "a", { type: "auctionPickPartner", playerId: "c", space: 9 }, now(), () => 0);
  apply(d, "c", { type: "auctionPass" }, now(), () => 0);
  check("tv auction 3p decline no swap", d.lots[1].owner === "a" && d.phase !== "auction");
  const f = auctionGame(2); f.lots[3].owner = "a"; // green set complete
  let err = "";
  try { apply(f, "a", { type: "auctionStart" }, now(), () => 0); } catch (e) { err = e.message; }
  check("full-set only = nothing to auction", /nothing/.test(err), err);
  const m = game({ lap: 0 }); m.lots[1].owner = "a"; m.lots[4].owner = "b"; m.seats[0].pos = 23;
  apply(m, "a", { type: "roll" }, now(), () => 0, () => 1);
  check("mobile auction unchanged (no offer step)", m.phase === "auction" && m.auction.step !== "offer" && !m.auction.tvFlow);
}
// Colours all match board
{
  let ok = true;
  SPACES.forEach((space) => {
    if (space.kind === "city" && spaceBand(space) !== GROUP_INK[space.group]) ok = false;
    if (space.kind === "public" && spaceBand(space) !== SHOP_COLORS[space.name].c) ok = false;
  });
  check("all card colours = board colours", ok);
  check("Chelsea red not navy", spaceBand(SPACES[31]) === GROUP_INK.red);
  const ctrl = readFileSync(new URL("../src/screens/Controller.tsx", import.meta.url), "utf8");
  check("no navy deed overrides left", !ctrl.includes("#20386e"));
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  check("side bubble tails present", css.includes(".space-bubble.slot-left::after{display:block") && css.includes(".space-bubble.slot-right::after{display:block"));
  check("spin centre bounded by ring with gap", css.includes(".spin-centre{position:absolute;left:14.5%;top:30.5%;width:71%;height:52%") && css.includes(".spin-sign{position:absolute;left:13.8%;top:15.4%;width:73%;height:14.2%"));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
