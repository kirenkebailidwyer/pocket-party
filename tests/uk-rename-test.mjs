// UK rename + Jail + set-complete announcements (Kiren 2026-12-30).
// node --experimental-strip-types tests/uk-rename-test.mjs
import { readFileSync, readdirSync } from "node:fs";
import { emptyTable, addSeat, apply, SPACES, GROUP_REGION } from "../src/shared/board.ts";

let passed = 0, failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
let clock = 1_700_000_000_000;
const now = () => (clock += 1000);
function game() {
  const t = emptyTable("a", "Kiren", clock);
  addSeat(t, "b", "Sofia", clock);
  t.phase = "turn"; t.turn = 0; t.settings.goal = 99999;
  t.seats.forEach((s) => { s.cash = 5000; });
  return t;
}

// Board order, names, prices, groups unchanged positions.
{
  const expect = [
    ["Start"], ["Brixton", "green", 100], ["Party Chest"], ["Hackney", "green", 100],
    ["Leeds", "sky", 130], ["Aldi", null, 100], ["Liverpool", "sky", 150], ["Manchester", "sky", 150],
    ["Fortune"], ["Newcastle", "pink", 170], ["Tax"], ["York", "pink", 180],
    ["Newport", "orange", 200], ["Tesco", null, 150], ["Swansea", "orange", 200], ["Cardiff", "orange", 200],
    ["Jail"], ["Birmingham", "teal", 250], ["Party Chest"], ["Stoke", "teal", 250],
    ["Watford", "brown", 300], ["Waitrose", null, 200], ["Surrey", "brown", 300], ["Essex", "brown", 300],
    ["Auction"], ["Glasgow", "purple", 350], ["Tax"], ["Edinburgh", "purple", 350],
    ["Fulham", "red", 420], ["M&S", null, 250], ["Richmond", "red", 420], ["Chelsea", "red", 450],
  ];
  check("32 spaces", SPACES.length === 32);
  expect.forEach(([name, group, price], i) => {
    const s = SPACES[i];
    check(`space ${i} ${name}`, s.name === name && (group === undefined || (s.group ?? null) === group) && (price === undefined || s.price === price), JSON.stringify(s));
  });
  check("jail kind at 16", SPACES[16].kind === "jail");
}

// Region names.
check("regions", JSON.stringify(GROUP_REGION) === JSON.stringify({
  green: "London", sky: "The North West", pink: "The North East", orange: "Wales",
  teal: "The Midlands", brown: "Greater London", purple: "Scotland", red: "West London",
}), JSON.stringify(GROUP_REGION));

// Set announcement on completing buy, every colour.
for (const [group, region] of Object.entries(GROUP_REGION)) {
  const t = game();
  const idx = SPACES.map((s, i) => (s.kind === "city" && s.group === group ? i : -1)).filter((i) => i >= 0);
  const last = idx[idx.length - 1];
  idx.slice(0, -1).forEach((i) => { t.lots[i].owner = "a"; });
  t.seats[0].pos = last; t.phase = "buy";
  apply(t, "a", { type: "buy" }, now(), () => 0);
  check(`buy completes ${group}: has built ${region}`, t.log[0] === `Kiren has built ${region}!`, t.log[0]);
  check(`buy line kept in feed ${group}`, t.log[1]?.startsWith("Kiren bought ") ?? false, t.log[1]);
}

// No announcement when buy does not complete a set.
{
  const t = game();
  t.seats[0].pos = 1; t.phase = "buy";
  apply(t, "a", { type: "buy" }, now(), () => 0);
  check("non-completing buy: no has-built", !t.log.some((l) => l.includes("has built")), t.log[0]);
}

// Set announcement via auction trade accept (both sides can complete).
{
  const t = game();
  // Kiren owns Brixton, Sofia owns Hackney + Leeds; swap Leeds for Hackney
  // completes Kiren's green set.
  t.lots[1].owner = "a"; t.lots[3].owner = "b"; t.lots[4].owner = "b";
  t.phase = "auction";
  t.auction = { landerId: "a", partnerId: "b", step: "accept", pick: null, landerSpace: 1, partnerSpace: 3, forced: true, acceptBy: "partner", tvFlow: true };
  // landerSpace must be Kiren's offered property; use a spare instead:
  t.lots[5].owner = "a"; t.auction.landerSpace = 5;
  apply(t, "b", { type: "auctionConfirm" }, now(), () => 0);
  check("trade completes green: has built London", t.log[0] === "Kiren has built London!", t.log.join(" | "));
}

// Jail landing, stay, pay, card.
{
  const t = game();
  t.seats[0].pos = 15;
  apply(t, "a", { type: "roll" }, now(), () => 0, () => 1);
  check("land on Jail", t.seats[0].pos === 16 && t.seats[0].jail === 3 && t.seats[0].justJailed, `pos=${t.seats[0].pos} jail=${t.seats[0].jail}`);
  apply(t, "a", { type: "jailStay" }, now(), () => 0);
  check("stay in jail log", t.log[0] === "Kiren stays in jail.", t.log[0]);
}
{
  const t = game();
  t.seats[0].pos = 16; t.seats[0].jail = 3; t.seats[0].justJailed = true;
  const cash = t.seats[0].cash;
  apply(t, "a", { type: "jailPay" }, now(), () => 0);
  check("pay to get out", t.seats[0].jail === 0 && t.seats[0].cash === cash - 150 && t.log[0] === "Kiren pays £150 to get out of jail.", t.log[0]);
}
{
  const t = game();
  t.seats[0].pos = 15; t.seats[0].walkiesCards = 1;
  apply(t, "a", { type: "roll" }, now(), () => 0, () => 1);
  check("get out of jail card auto-used", t.seats[0].jail === 0 && t.seats[0].walkiesCards === 0 && t.log[0] === "Kiren uses a Get Out of Jail card — no cost.", t.log[0]);
}

// No old city names / Walkies user-facing in source (quiz/spelling banks are
// general knowledge, not board locations; internal ids walkiesCards etc stay).
{
  const old = ["Delhi", "Bangkok", "Grenoble", "Madrid", "Punjab", "Berlin", "Moscow", "Toronto", "Istanbul", "Wapping", "Sydney", "Beijing", "Dubai", "Paris", "Hong Kong", "Tokyo", "Radlett"];
  const files = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = `${dir}/${e.name}`; if (e.isDirectory()) walk(p); else if (/\.(ts|tsx|css|html|md)$/.test(e.name)) files.push(p); } };
  walk(new URL("../src", import.meta.url).pathname);
  files.push(new URL("../README.md", import.meta.url).pathname, new URL("../index.html", import.meta.url).pathname);
  const hits = [];
  for (const f of files) {
    if (f.includes("quiz-bank") || f.includes("spelling-bank")) continue;
    const src = readFileSync(f, "utf8");
    for (const name of old) if (src.includes(name)) hits.push(`${f.split("/").pop()}:${name}`);
    if (/Walkies|dog walker|takes Arlo|space-dog/.test(src)) hits.push(`${f.split("/").pop()}:Walkies`);
  }
  check("no old names/Walkies user-facing", hits.length === 0, hits.join(", "));
  const art = readFileSync(new URL("../src/components/board-art.tsx", import.meta.url), "utf8");
  check("jail bars icon", art.includes("JailBars") && art.includes("space-jail") && !art.includes("arlo.webp"));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
