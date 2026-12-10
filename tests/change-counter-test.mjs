// Change Counter (C4) — new game tests.
// Server part (no browser): node --experimental-strip-types tests/change-counter-test.mjs
// UI part (needs the local server): node tests/change-counter-test.mjs --ui
// Run both with: node --experimental-strip-types tests/change-counter-test.mjs --ui
import { ACTIVE_IDS, ACTIVE_LIST, CHANGE_DENOMS, CHANGE_DENOM_WORDS, GAMES, changeLabelWidth, changeLayouts, changeNative, formatPence, isActiveId } from "../src/shared/party.ts";
import { botChestScore, pickChestGame } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

// ---------- Server: the game is registered ----------
check("change is in GAME_IDS", isActiveId("change"));
check("change code is C4", GAMES.change.code === "C4", GAMES.change.code);
check("change name is Change Counter", GAMES.change.name === "Change Counter");
check("change is not parked", GAMES.change.parked === false);
check("change is 45 seconds", GAMES.change.durationMs.medium === 45000, String(GAMES.change.durationMs.medium));
check("change better is higher", GAMES.change.better === "higher");
check("change how text describes adding up the total", GAMES.change.how.includes("Add up the total") && GAMES.change.how.includes("keypad"));
check("ACTIVE_IDS includes change", ACTIVE_IDS.includes("change"));
check("13 games remain active", ACTIVE_IDS.length === 13, `got ${ACTIVE_IDS.length}`);
check("change is not Money Count", GAMES.change.id !== "count" && GAMES.count.name === "Money Count");

// ---------- Server: round layouts ----------
{
  const layouts = [1, 7, 42, 99, 1234].map((seed) => changeLayouts(seed));
  check("three rounds per game", layouts.every((rounds) => rounds.length === 3));
  check("round 1 has 4-5 coins", layouts.every((rounds) => rounds[0].coins.length >= 4 && rounds[0].coins.length <= 5));
  check("round 2 has 5-7 coins", layouts.every((rounds) => rounds[1].coins.length >= 5 && rounds[1].coins.length <= 7));
  check("round 3 has 7-9 coins", layouts.every((rounds) => rounds[2].coins.length >= 7 && rounds[2].coins.length <= 9));
  check("totals are the sum of the coins", layouts.every((rounds) => rounds.every((round) => round.total === round.coins.reduce((sum, coin) => sum + coin.value, 0))));
  check("every coin is a real denomination", layouts.every((rounds) => rounds.every((round) => round.coins.every((coin) => CHANGE_DENOMS.includes(coin.value)))));
  check("coins sit on rails 0-3", layouts.every((rounds) => rounds.every((round) => round.coins.every((coin) => coin.rail >= 0 && coin.rail <= 3))));
  check("coin x positions stay on the rail", layouts.every((rounds) => rounds.every((round) => round.coins.every((coin) => coin.x >= 10 && coin.x <= 85))));
  check("coins on the same rail do not overlap", layouts.every((rounds) => rounds.every((round) => {
    for (let i = 0; i < round.coins.length; i += 1) {
      for (let j = i + 1; j < round.coins.length; j += 1) {
        if (round.coins[i].rail !== round.coins[j].rail) continue;
        const need = Math.max(14, (changeLabelWidth(round.coins[i].value) + changeLabelWidth(round.coins[j].value)) / 2 + 2);
        if (Math.abs(round.coins[i].x - round.coins[j].x) < need) return false;
      }
    }
    return true;
  })));
  check("show times grow per round", layouts.every((rounds) => rounds[0].showMs === 5500 && rounds[1].showMs === 7000 && rounds[2].showMs === 8500));
  check("no rail holds more than 3 coins", layouts.every((rounds) => rounds.every((round) => {
    const perRail = [0, 0, 0, 0];
    round.coins.forEach((coin) => { perRail[coin.rail] += 1; });
    return perRail.every((n) => n <= 3);
  })));
}

// Stress: 500 seeds, every round always gets its full coin count.
{
  let short = 0;
  for (let seed = 1; seed <= 500; seed += 1) {
    const rounds = changeLayouts(seed);
    if (rounds[0].coins.length < 4 || rounds[1].coins.length < 5 || rounds[2].coins.length < 7) short += 1;
  }
  check("500 seeds: no round ever comes up short", short === 0, `short=${short}`);
}

// ---------- Server: the ramp (all denominations possible, but round 1
// favours big coins and later rounds have more coins and more small ones) ----------
{
  let r1Value = 0; let r1Count = 0; let r3Value = 0; let r3Count = 0;
  const seenR1 = new Set(); const seenR3 = new Set();
  const seeds = 200;
  for (let seed = 1; seed <= seeds; seed += 1) {
    const rounds = changeLayouts(seed);
    r1Value += rounds[0].total / rounds[0].coins.length; r1Count += rounds[0].coins.length;
    r3Value += rounds[2].total / rounds[2].coins.length; r3Count += rounds[2].coins.length;
    rounds[0].coins.forEach((coin) => seenR1.add(coin.value));
    rounds[2].coins.forEach((coin) => seenR3.add(coin.value));
  }
  check("round 1 coins are worth more on average than round 3", r1Value > r3Value * 1.5, `r1=${(r1Value / seeds).toFixed(1)} r3=${(r3Value / seeds).toFixed(1)}`);
  check("round 3 has more coins on average than round 1", r3Count > r1Count * 1.5, `r1=${(r1Count / seeds).toFixed(2)} r3=${(r3Count / seeds).toFixed(2)}`);
  check("every denomination can appear in round 1", CHANGE_DENOMS.every((value) => seenR1.has(value)), [...seenR1].join(","));
  check("every denomination can appear in round 3", CHANGE_DENOMS.every((value) => seenR3.has(value)), [...seenR3].join(","));
}

// ---------- Server: money formatting ----------
check("formatPence(null) is the empty LED", formatPence(null) === "£ – – . – –", formatPence(null));
check("formatPence(380) is £3.80", formatPence(380) === "£3.80", formatPence(380));
check("formatPence(5) is £0.05", formatPence(5) === "£0.05", formatPence(5));
check("formatPence(0) is £0.00", formatPence(0) === "£0.00", formatPence(0));

// ---------- Server: count-first scoring ----------
check("changeNative: 2 correct beats 1 correct even with no time", changeNative(2, 90000) > changeNative(1, 0), `${changeNative(2, 90000)} vs ${changeNative(1, 0)}`);
check("changeNative: 1 correct beats 0 correct", changeNative(1, 180000) > changeNative(0, 0));
check("changeNative: same count, faster wins", changeNative(2, 2000) > changeNative(2, 9000));
check("changeNative: wrong rounds add nothing", changeNative(2, 5000) === 2 * 1_000_000 + 175000);

// ---------- Server: bot scores ----------
{
  const samples = Array.from({ length: 40 }, (_, i) => botChestScore("change", `bot-${i}`, () => ((i * 2654435761) % 1000) / 1000));
  check("bot change text is N/3 · Xs", samples.every((s) => /^\d\/3 · \d+\.\d\ds$/.test(s.text)), samples[0]?.text);
  check("bot change native encodes count first", samples.every((s) => {
    const done = Number(s.text[0]);
    return done === 0 ? s.native === 180000 : s.native >= 1_000_000;
  }));
}

// ---------- Server: the game comes up in the Party Chest rotation ----------
{
  let picks = 0;
  let seed = 1;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 5000; i += 1) if (pickChestGame(ACTIVE_IDS, [], rng) === "change") picks += 1;
  check("change comes up in rotation", picks > 200, `picked ${picks}/5000`);
}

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

  const phase = async () => (await page.locator('[data-testid="change-game"]').getAttribute("data-phase")) ?? "";
  const waitPhase = async (want, timeout = 20000) => {
    const start = Date.now();
    for (;;) {
      if ((await phase()) === want) return true;
      if (Date.now() - start > timeout) return false;
      await sleep(150);
    }
  };
  const readTotal = async () => {
    const coins = page.locator('[data-testid="change-coin"]');
    const n = await coins.count();
    let total = 0;
    for (let i = 0; i < n; i += 1) total += Number(await coins.nth(i).getAttribute("data-value"));
    return { n, total };
  };
  const typeDigits = async (pence) => {
    for (const digit of String(pence)) await page.locator(`[data-testid="change-key-${digit}"]`).click();
  };
  const confirm = async () => { await page.locator('[data-testid="change-key-✓"]').click(); };

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  check("change is in the Lab test list", (await page.locator('[data-testid="test-change"]').count()) === 1);
  await page.locator('[data-testid="test-change"]').click();
  const how = (await page.locator('[data-testid="game-rules"]').textContent()) ?? "";
  check("rules screen describes adding up the total", how.includes("Add up the total") && how.includes("keypad"), how.slice(0, 120));
  await page.locator('[data-testid="solo-ready"]').click();

  // Round 1 — design checks in the show phase, then answer correctly.
  check("show phase arrives", await waitPhase("show"));
  check("play label shows C4 Change Counter", ((await page.locator(".play-label").textContent()) ?? "").includes("C4") && ((await page.locator(".play-label").textContent()) ?? "").includes("Change Counter"));
  check("HUD pills: ROUND 1 OF 3 + COUNT THE CHANGE", ((await page.locator('[data-testid="change-game"] .pill').nth(0).textContent()) ?? "").includes("ROUND 1 OF 3") && ((await page.locator('[data-testid="change-game"] .pill').nth(1).textContent()) ?? "").includes("COUNT THE CHANGE"));
  check("four brass rails render", (await page.locator(".change-rail").count()) === 4);
  const round1 = await readTotal();
  check("round 1 shows 4-5 denominated coins", round1.n >= 4 && round1.n <= 5, `coins=${round1.n}`);
  check("coins carry denomination labels", ((await page.locator(".change-denom").first().textContent()) ?? "").length > 0);
  await page.screenshot({ path: `${OUT}/change-counter-show.png` });
  check("ask phase arrives after the show", await waitPhase("ask"));
  check("LED display starts empty", ((await page.locator('[data-testid="change-typed"]').textContent()) ?? "").includes("– –"));
  check("keypad has 12 keys with a gold confirm", (await page.locator('[data-testid="change-game"] .numpad button').count()) === 12 && (await page.locator('[data-testid="change-key-✓"]').count()) === 1);
  await page.screenshot({ path: `${OUT}/change-counter-ask.png` });
  await typeDigits(round1.total);
  check("LED shows the typed total before confirm", ((await page.locator('[data-testid="change-typed"]').textContent()) ?? "").replace(/\s/g, "") === formatPence(round1.total).replace(/\s/g, ""), formatPence(round1.total));
  await confirm();
  check("tally phase arrives after confirm", await waitPhase("tally"));
  check("tally counts up to the correct total", await (async () => {
    const start = Date.now();
    for (;;) {
      const text = (await page.locator('[data-testid="change-tally"]').textContent()) ?? "";
      if (text.replace(/\s/g, "") === formatPence(round1.total).replace(/\s/g, "")) return true;
      if (Date.now() - start > 8000) return false;
      await sleep(200);
    }
  })(), formatPence(round1.total));
  await page.locator('[data-testid="change-next"]').waitFor({ timeout: 10000 });
  check("round 1 tally says Correct!", ((await page.locator('[data-testid="change-result"]').textContent()) ?? "").includes("Correct!"));
  await page.screenshot({ path: `${OUT}/change-counter-tally.png` });
  await page.locator('[data-testid="change-next"]').click();

  // Round 2 — answer wrong on purpose (total + 1p).
  check("round 2 show phase arrives", await waitPhase("show"));
  const round2 = await readTotal();
  check("round 2 shows 5-7 coins", round2.n >= 5 && round2.n <= 7, `coins=${round2.n}`);
  check("round 2 ask phase arrives", await waitPhase("ask"));
  await typeDigits(round2.total + 1);
  await confirm();
  check("round 2 tally arrives", await waitPhase("tally"));
  await page.locator('[data-testid="change-next"]').waitFor({ timeout: 10000 });
  check("round 2 tally reveals the true total", ((await page.locator('[data-testid="change-result"]').textContent()) ?? "").includes(formatPence(round2.total)));
  await page.locator('[data-testid="change-next"]').click();

  // Round 3 — answer correctly.
  check("round 3 show phase arrives", await waitPhase("show"));
  const round3 = await readTotal();
  check("round 3 shows 7-9 coins", round3.n >= 7 && round3.n <= 9, `coins=${round3.n}`);
  check("round 3 ask phase arrives", await waitPhase("ask"));
  await typeDigits(round3.total);
  await confirm();
  check("round 3 tally arrives", await waitPhase("tally"));
  await page.locator('[data-testid="change-next"]').waitFor({ timeout: 10000 });
  check("round 3 tally says Correct!", ((await page.locator('[data-testid="change-result"]').textContent()) ?? "").includes("Correct!"));
  await page.locator('[data-testid="change-next"]').click();

  await page.locator('[data-testid="test-result"]').waitFor({ timeout: 90000 });
  const result = (await page.locator('[data-testid="test-result"] .big-score').textContent()) ?? "";
  check("game finishes 2/3 after one wrong round", result.trim().startsWith("2/3"), result);
  check("no page or console errors", errors.length === 0, errors.join(" | ").slice(0, 300));
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
