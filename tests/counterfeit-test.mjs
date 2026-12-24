// Counterfeit Drop fix + Direction Swipe pause tests.
// Server part (no browser): node --experimental-strip-types tests/counterfeit-test.mjs
// UI part (needs the local server): node tests/counterfeit-test.mjs --ui
// Run both with: node --experimental-strip-types tests/counterfeit-test.mjs --ui
import { ACTIVE_IDS, ACTIVE_LIST, GAMES, billPlan, bugPoints, bugTune, isActiveId } from "../src/shared/party.ts";
import { botChestScore } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

// ---------- Server: Direction Swipe is paused ----------
check("swipe is parked", GAMES.swipe.parked === true);
check("ACTIVE_IDS excludes swipe", !ACTIVE_IDS.includes("swipe"));
check("ACTIVE_LIST excludes swipe", !ACTIVE_LIST.some((g) => g.id === "swipe"));
check("isActiveId('swipe') is false", isActiveId("swipe") === false);
check("13 games remain active (12 + Change Counter C4)", ACTIVE_IDS.length === 13, `got ${ACTIVE_IDS.length}`);

// ---------- Server: Counterfeit Drop rules ----------
check("bugs how text describes the new values", GAMES.bugs.how.includes("£20") && GAMES.bugs.how.includes("£10") && GAMES.bugs.how.includes("£5"));
check("bugs is still 30 seconds", GAMES.bugs.durationMs.medium === 30000, String(GAMES.bugs.durationMs.medium));
check("bugs still better= higher", GAMES.bugs.better === "higher");

// billPlan distribution (fixed seeds, medium tune).
{
  const tune = bugTune("medium");
  const bills = [11, 22, 33, 44, 55].flatMap((seed) => billPlan(seed, tune));
  const green = bills.filter((b) => b.green);
  const red = bills.filter((b) => !b.green);
  const pct = (list, pred) => (list.length ? list.filter(pred).length / list.length : 0);
  const g10 = pct(green, (b) => b.value === 10 && !b.coin);
  const g5 = pct(green, (b) => b.value === 5 && b.coin);
  const g20 = pct(green, (b) => b.value === 20);
  const r10 = pct(red, (b) => b.value === 10);
  const r20 = pct(red, (b) => b.value === 20);
  check("green bills: mostly £10s", g10 > 0.4 && g10 < 0.62, `£10=${g10.toFixed(2)}`);
  check("green bills: £5 coins in the middle", g5 > 0.2 && g5 < 0.4, `£5=${g5.toFixed(2)}`);
  check("green bills: fewest £20s", g20 > 0.1 && g20 < 0.32, `£20=${g20.toFixed(2)}`);
  check("green £5s are coins", green.every((b) => (b.value === 5) === b.coin));
  check("red bills: mostly £10s", r10 > 0.75, `£10=${r10.toFixed(2)}`);
  check("red bills: odd £20", r20 > 0.03 && r20 < 0.3, `£20=${r20.toFixed(2)}`);
  check("every bill has a value", bills.every((b) => [5, 10, 20].includes(b.value)));
}

// Bot scores are £ totals now.
{
  const samples = Array.from({ length: 40 }, (_, i) => botChestScore("bugs", `bot-${i}`, () => ((i * 2654435761) % 1000) / 1000));
  check("bot bugs score is a £ total", samples.every((s) => /^£\d+$/.test(s.text) && s.native >= 20 && s.native <= 130), samples[0]?.text);
}

// bugPoints scales to £ totals.
check("bugPoints(120, medium) is 100", bugPoints(120, "medium") === 100);
check("bugPoints(0) is 0", bugPoints(0, "medium") === 0);
check("bugPoints(60, medium) is 50", bugPoints(60, "medium") === 50);

// Bills fall a touch slower (Kiren 2026-12-09): medium life 1100 -> 1250ms (2026-12-24, a little slower again).
check("medium fall life is 1250ms", bugTune("medium").life === 1250, String(bugTune("medium").life));
check("easy fall life is 1900ms", bugTune("easy").life === 1900, String(bugTune("easy").life));
check("hard fall life is 700ms", bugTune("hard").life === 700, String(bugTune("hard").life));
check("fall is still 30 seconds", bugTune("medium").ms === 30000);

// ---------- UI part ----------
if (process.argv.includes("--ui")) {
  const { chromium } = await import("playwright");
  const BASE = "http://127.0.0.1:3000";
  const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  check("swipe is not in the Lab test list", (await page.locator('[data-testid="test-swipe"]').count()) === 0);
  check("bugs is in the Lab test list", (await page.locator('[data-testid="test-bugs"]').count()) === 1);
  await page.locator('[data-testid="test-bugs"]').click();
  const how = (await page.locator('[data-testid="game-rules"]').textContent()) ?? "";
  check("rules screen describes the new values", how.includes("£20") && how.includes("£5 gold coin"), how.slice(0, 120));
  await page.locator('[data-testid="solo-ready"]').click();
  await sleep(500);

  // Design: slot, streaks, HUD pills, timer bar, legend.
  check("counting-machine slot renders", (await page.locator(".bug-slot").count()) === 1);
  check("motion streaks render (3)", (await page.locator(".bug-streak").count()) === 3);
  check("HUD pills render (score + timer)", (await page.locator(".bug-pill").count()) === 2);
  check("gold timer bar renders", (await page.locator(".bug-timer i").count()) === 1);
  check("legend renders", ((await page.locator(".bug-legend").textContent()) ?? "").includes("Genuine"));

  // Play: tap green notes and a red note, watch the £ total move.
  let sawGreen10 = false;
  let sawCoin = false;
  let sawRed = false;
  let scoreBefore = "£0";
  for (let i = 0; i < 120; i++) {
    const bugs = page.locator('[data-testid="bug"]');
    const n = await bugs.count();
    if (n === 0) { await sleep(120); continue; }
    const first = bugs.first();
    const color = await first.getAttribute("data-color");
    const value = await first.getAttribute("data-value");
    const kind = await first.getAttribute("data-kind");
    scoreBefore = (await page.locator('[data-testid="bug-score"]').textContent()) ?? scoreBefore;
    if (color === "green" && value === "10") sawGreen10 = true;
    if (kind === "coin") sawCoin = true;
    if (color === "red") sawRed = true;
    await first.dispatchEvent("pointerdown");
    await sleep(90);
    if (sawGreen10 && sawCoin && sawRed) break;
  }
  check("green £10 notes appear and are tappable", sawGreen10);
  check("£5 gold coins appear and are tappable", sawCoin);
  check("red notes appear and are tappable", sawRed);
  const scoreAfter = (await page.locator('[data-testid="bug-score"]').textContent()) ?? "";
  check("score pill shows a £ total after taps", /^SCORE £-?\d+/.test(scoreAfter.trim()), scoreAfter);
  await page.screenshot({ path: `${OUT}/counterfeit-drop.png` });

  // Let the 30s game finish and check the result is a £ total.
  await page.locator('[data-testid="test-result"]').waitFor({ timeout: 60000 });
  const result = (await page.locator('[data-testid="test-result"] .big-score').textContent()) ?? "";
  check("game finishes with a £ total", /^£-?\d+$/.test(result.trim()), result);
  check("no page or console errors", errors.length === 0, errors.join(" | ").slice(0, 300));
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
