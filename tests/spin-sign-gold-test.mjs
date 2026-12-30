// Cash or Spin gold symbol + sign coverage + every-round test setting.
// node --experimental-strip-types tests/spin-sign-gold-test.mjs
import { readFileSync } from "node:fs";
import { emptyTable, addSeat, apply } from "../src/shared/board.ts";

let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
let clock = 1_700_000_000_000;
const now = () => (clock += 1000);
function game(lap = 0) {
  const t = emptyTable("a", "Kiren", clock);
  addSeat(t, "b", "Sofia", clock);
  t.phase = "turn"; t.turn = 0; t.lap = lap; t.settings.goal = 99999;
  t.seats.forEach((s) => { s.cash = 1000; });
  return t;
}
function rollPastGo(t) {
  t.seats[0].pos = 30;
  apply(t, "a", { type: "roll" }, now(), () => 0, () => 4);
  return t.spin?.stage;
}
// Default off: round 1 = collect only; round 10 = choice.
check("every-round default off", game().settings.spinEveryRound === false);
check("default round1 collect only", rollPastGo(game(0)) === "collect");
check("default round10 choice", rollPastGo(game(9)) === "choice");
// Every round on: choice in round 1, once per player per round, again next round.
{
  const t = game(0); t.settings.spinEveryRound = true;
  check("every-round round1 choice", rollPastGo(t) === "choice");
  t.phase = "turn"; t.spin = null;
  check("every-round once per round", rollPastGo(t) === "collect");
  t.lap = 1; t.phase = "turn"; t.spin = null;
  check("every-round again round2", rollPastGo(t) === "choice");
}
// Master off wins over every-round.
{
  const t = game(0); t.settings.spinEveryRound = true; t.settings.spinCash = false;
  check("master off beats every-round", rollPastGo(t) === "collect");
}
// Settings command round-trips the toggle.
{
  const t = emptyTable("a", "Kiren", clock); addSeat(t, "b", "Sofia", clock);
  apply(t, "a", { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, spinCash: true, spinEveryRound: true }, now(), () => 0);
  check("settings command sets every-round", t.settings.spinEveryRound === true);
}
// Gold face symbols for all six prizes in source.
{
  const src = readFileSync(new URL("../src/components/spin.tsx", import.meta.url), "utf8");
  for (const [id, sym, label] of [
    ["rentShield", "🛡", '["RENT", "SHIELD 5"]'], ["cash500", "+£500", '["GOLD", "CASH"]'],
    ["super", "★+250", '["SUPER", "EXT."]'], ["stealShield", "🛡", '["STEAL", "SHIELD 5"]'],
    ["cash1000", "+£1,000", '["GOLD", "CASH"]'], ["walkiesCard", "🗝", '["GET OUT", "OF JAIL"]'],
  ]) check(`gold face ${id}`, src.includes(`${id}: { symbol: "${sym}", label: ${label} }`));
  check("gold section testid + prize attr", src.includes('data-testid={section.kind === "gold" ? "gold-section"') && src.includes("data-gold-prize"));
}
// Sign coverage: baked MONOPARTY red bbox 15.43-85.06 x 16.48-28.83.
{
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  const grab = (re) => { const m = css.match(re); return m ? m.slice(1).map(Number) : null; };
  const spin = grab(/\.spin-sign\{position:absolute;left:([\d.]+)%;top:([\d.]+)%;width:([\d.]+)%;height:([\d.]+)%/);
  const auc = grab(/\.auction-sign-img \{\s+position: absolute;\s+left: ([\d.]+)%; top: ([\d.]+)%;\s+width: ([\d.]+)%; height: ([\d.]+)%/);
  const covers = (g) => g && g[0] <= 15.43 && g[1] <= 16.48 && g[0] + g[2] >= 85.06 && g[1] + g[3] >= 28.83;
  check("cash-or-spin sign fully covers baked sign", covers(spin), JSON.stringify(spin));
  check("auction sign fully covers baked sign", covers(auc), JSON.stringify(auc));
  check("signs moved down (centre below old 22.1%)", spin[1] + spin[3] / 2 > 22.1 && auc[1] + auc[3] / 2 > 22.1);
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
