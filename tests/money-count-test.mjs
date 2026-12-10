// Money Count (C3) redesign tests — vault stage + sliding vault door.
// Server part (no browser): node --experimental-strip-types tests/money-count-test.mjs
// UI part (needs the local server): node tests/money-count-test.mjs --ui
// Run both with: node --experimental-strip-types tests/money-count-test.mjs --ui
import { ACTIVE_IDS, GAMES, encodeGuesses, isActiveId, moneyLayouts } from "../src/shared/party.ts";
import { botChestScore, pickChestGame } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

// ---------- Server: the game is registered, rules unchanged ----------
check("count is in GAME_IDS", isActiveId("count"));
check("count code is C3", GAMES.count.code === "C3", GAMES.count.code);
check("count name is Money Count", GAMES.count.name === "Money Count");
check("count is not parked", GAMES.count.parked === false);
check("count better is higher", GAMES.count.better === "higher");
check("count how text still describes door shuts then keypad", GAMES.count.how.includes("door shuts") && GAMES.count.how.includes("Closest guess wins"));
check("ACTIVE_IDS includes count", ACTIVE_IDS.includes("count"));
check("13 games remain active", ACTIVE_IDS.length === 13, `got ${ACTIVE_IDS.length}`);

// ---------- Server: round layouts (unchanged) ----------
{
  const layouts = [1, 7, 42, 99, 1234].map((seed) => moneyLayouts(seed));
  check("three rounds per game", layouts.every((rounds) => rounds.length === 3));
  check("round 1 has 4-9 coins", layouts.every((rounds) => rounds[0].coins.length >= 4 && rounds[0].coins.length <= 9));
  check("round 2 has 6-12 coins", layouts.every((rounds) => rounds[1].coins.length >= 6 && rounds[1].coins.length <= 12));
  check("round 3 has 8-15 coins", layouts.every((rounds) => rounds[2].coins.length >= 8 && rounds[2].coins.length <= 15));
  check("coins sit on shelves 0-3", layouts.every((rounds) => rounds.every((round) => round.coins.every((coin) => coin.shelf >= 0 && coin.shelf <= 3))));
  check("coin x positions stay in the vault", layouts.every((rounds) => rounds.every((round) => round.coins.every((coin) => coin.x >= 10 && coin.x <= 86))));
  check("coins on the same shelf do not overlap", layouts.every((rounds) => rounds.every((round) => {
    for (let i = 0; i < round.coins.length; i += 1) {
      for (let j = i + 1; j < round.coins.length; j += 1) {
        if (round.coins[i].shelf !== round.coins[j].shelf) continue;
        if (Math.abs(round.coins[i].x - round.coins[j].x) < 12) return false;
      }
    }
    return true;
  })));
  check("show times are 2500/2000/1800ms", layouts.every((rounds) => rounds[0].lightMs === 2500 && rounds[1].lightMs === 2000 && rounds[2].lightMs === 1800));
}

// Stress: 500 seeds, every round always gets its full coin count.
{
  let short = 0;
  for (let seed = 1; seed <= 500; seed += 1) {
    const rounds = moneyLayouts(seed);
    if (rounds[0].coins.length < 4 || rounds[1].coins.length < 6 || rounds[2].coins.length < 8) short += 1;
  }
  check("500 seeds: no round ever comes up short", short === 0, `short=${short}`);
}

// ---------- Server: scoring (unchanged — closest guess per round wins) ----------
check("encodeGuesses packs three guesses", encodeGuesses([7, 9, 12]) === 7_000_000 + 9_000 + 12, String(encodeGuesses([7, 9, 12])));
check("encodeGuesses clamps at 999", encodeGuesses([1000, 0, 0]) === 999_000_000);
{
  const samples = Array.from({ length: 40 }, (_, i) => botChestScore("count", `bot-${i}`, () => ((i * 2654435761) % 1000) / 1000));
  check("bot count text is three guesses", samples.every((s) => /^\d+ \d+ \d+$/.test(s.text)), samples[0]?.text);
  check("bot count native encodes the guesses", samples.every((s) => {
    const parts = s.text.split(" ").map(Number);
    return s.native === encodeGuesses(parts);
  }));
}

// ---------- Server: the game comes up in the Party Chest rotation ----------
{
  let picks = 0;
  let seed = 1;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 5000; i += 1) if (pickChestGame(ACTIVE_IDS, [], rng) === "count") picks += 1;
  check("count comes up in rotation", picks > 200, `picked ${picks}/5000`);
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

  const game = page.locator('[data-testid="count-game"]');
  const phase = async () => (await game.getAttribute("data-phase")) ?? "";
  const roomClass = async () => (await game.getAttribute("class")) ?? "";
  const waitPhase = async (want, timeout = 20000) => {
    const start = Date.now();
    for (;;) {
      if ((await phase()) === want) return true;
      if (Date.now() - start > timeout) return false;
      await sleep(150);
    }
  };
  const countCoins = async () => {
    const coins = page.locator('[data-testid="count-coin"]');
    const n = await coins.count();
    let plain = true;
    for (let i = 0; i < n; i += 1) {
      if (((await coins.nth(i).textContent()) ?? "").trim() !== "") plain = false;
    }
    return { n, plain };
  };
  const typeDigits = async (value) => {
    for (const digit of String(value)) await page.locator(`[data-testid="count-${digit}"]`).click();
  };

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  check("count is in the Lab test list", (await page.locator('[data-testid="test-count"]').count()) === 1);
  await page.locator('[data-testid="test-count"]').click();
  const how = (await page.locator('[data-testid="game-rules"]').textContent()) ?? "";
  check("rules screen still describes the door and closest guess", how.includes("door shuts") && how.includes("Closest guess wins"), how.slice(0, 120));
  await page.locator('[data-testid="solo-ready"]').click();

  // Round 1 — door open, plain coins in the vault.
  check("show phase arrives", await waitPhase("show"));
  check("play label shows C3 Money Count", ((await page.locator(".play-label").textContent()) ?? "").includes("C3") && ((await page.locator(".play-label").textContent()) ?? "").includes("Money Count"));
  check("HUD pills: ROUND 1 OF 3 + COUNT THE COINS", ((await game.locator(".pill").nth(0).textContent()) ?? "").includes("ROUND 1 OF 3") && ((await game.locator(".pill").nth(1).textContent()) ?? "").includes("COUNT THE COINS"));
  check("vault stage renders", (await page.locator(".vault-stage").count()) === 1);
  check("door is open in show phase", (await roomClass()).includes("door-open"), await roomClass());
  check("door has a spoked wheel", (await page.locator(".vault-wheel").count()) === 1);
  check("door has 6 bolts", (await page.locator(".door-bolt").count()) === 6);
  check("door has 3 locking bolts", (await page.locator(".door-lockbolt").count()) === 3);
  check("stage has 6 frame bolts", (await page.locator(".frame-bolt").count()) === 6);
  check("stage has 2 brass slide tracks", (await page.locator(".slide-track").count()) === 2);
  check("door has a lock lamp and plaque", (await page.locator(".door-lamp").count()) === 1 && ((await page.locator(".door-plaque").textContent()) ?? "").includes("PARK CITY VAULT"));
  check("status LED says OPEN — COUNT THE COINS", ((await page.locator('[data-testid="count-status"]').textContent()) ?? "").includes("OPEN"));
  const round1 = await countCoins();
  check("round 1 shows 4-9 plain coins with no values", round1.n >= 4 && round1.n <= 9 && round1.plain, `coins=${round1.n} plain=${round1.plain}`);
  await page.screenshot({ path: `${OUT}/money-count-show.png` });

  // Ask phase — door shut, keypad up, coins hidden.
  check("ask phase arrives after the show", await waitPhase("ask"));
  check("door is shut in ask phase", (await roomClass()).includes("door-shut"), await roomClass());
  check("coins are hidden behind the door", (await page.locator('[data-testid="count-coin"]').count()) === 0);
  check("LED readout starts empty", ((await page.locator('[data-testid="count-typed"]').textContent()) ?? "").includes("·"));
  check("keypad has 11 steel keys", (await game.locator(".numpad button").count()) === 11);
  await sleep(2000); // let the door finish sliding shut so the shot shows the wheel
  await page.screenshot({ path: `${OUT}/money-count-ask.png` });
  await typeDigits(round1.n);
  check("tally phase arrives after entering the count", await waitPhase("tally"));
  check("tally counts the coins one by one", await (async () => {
    const start = Date.now();
    for (;;) {
      const counted = await page.locator(".vault-coin.is-counted").count();
      if (counted >= round1.n) return true;
      if (Date.now() - start > 8000) return false;
      await sleep(200);
    }
  })());
  await page.locator('[data-testid="count-next"]').waitFor({ timeout: 10000 });
  await page.screenshot({ path: `${OUT}/money-count-tally.png` });
  await page.locator('[data-testid="count-next"]').click();

  // Round 2 — answer wrong on purpose (count + 1).
  check("round 2 show phase arrives", await waitPhase("show"));
  const round2 = await countCoins();
  check("round 2 shows 6-12 coins", round2.n >= 6 && round2.n <= 12, `coins=${round2.n}`);
  check("round 2 ask phase arrives", await waitPhase("ask"));
  await typeDigits(round2.n + 1);
  check("round 2 tally arrives", await waitPhase("tally"));
  await page.locator('[data-testid="count-next"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="count-next"]').click();

  // Round 3 — answer correctly.
  check("round 3 show phase arrives", await waitPhase("show"));
  const round3 = await countCoins();
  check("round 3 shows 8-15 coins", round3.n >= 8 && round3.n <= 15, `coins=${round3.n}`);
  check("round 3 ask phase arrives", await waitPhase("ask"));
  await typeDigits(round3.n);
  check("round 3 tally arrives", await waitPhase("tally"));
  await page.locator('[data-testid="count-next"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="count-next"]').click();

  await page.locator('[data-testid="test-result"]').waitFor({ timeout: 90000 });
  const result = (await page.locator('[data-testid="test-result"] .big-score').textContent()) ?? "";
  check("game finishes with the three guesses", result.trim() === `${round1.n} ${round2.n + 1} ${round3.n}`, result);
  check("no page or console errors", errors.length === 0, errors.join(" | ").slice(0, 300));
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
