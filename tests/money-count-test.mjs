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

  const waitDoorOpen = async (timeout = 8000) => {
    const start = Date.now();
    for (;;) {
      if ((await roomClass()).includes("door-open")) return true;
      if (Date.now() - start > timeout) return false;
      await sleep(150);
    }
  };
  const gameBox = async () => (await game.boundingBox()) ?? { height: 0, width: 0 };
  const lampBox = async () => (await page.locator('[data-testid="door-lamp"]').boundingBox()) ?? null;
  const doorBox = async () => (await page.locator(".vault-door").boundingBox()) ?? null;
  const lampColor = async () => await page.evaluate(() => {
    const el = document.querySelector('[data-testid="door-lamp"]');
    return el ? getComputedStyle(el).backgroundColor : "";
  });

  // Round 1 — reveal: the door opens on the coins, keypad visible but locked.
  check("reveal phase arrives (no 3/2/1)", await waitPhase("reveal"));
  check("no 3/2/1 countdown is ever shown", (await page.locator(".big-score").count()) === 0);
  check("play label shows C3 Money Count", ((await page.locator(".play-label").textContent()) ?? "").includes("C3") && ((await page.locator(".play-label").textContent()) ?? "").includes("Money Count"));
  check("HUD pills: ROUND 1 OF 3 + COUNT THE COINS", ((await game.locator(".pill").nth(0).textContent()) ?? "").includes("ROUND 1 OF 3") && ((await game.locator(".pill").nth(1).textContent()) ?? "").includes("COUNT THE COINS"));
  check("vault stage renders", (await page.locator(".vault-stage").count()) === 1);
  check("door opens during the reveal", await waitDoorOpen());
  check("door has a spoked wheel", (await page.locator(".vault-wheel").count()) === 1);
  check("door has 6 bolts", (await page.locator(".door-bolt").count()) === 6);
  check("door has 3 locking bolts", (await page.locator(".door-lockbolt").count()) === 3);
  check("stage has 6 frame bolts", (await page.locator(".frame-bolt").count()) === 6);
  check("stage has 2 brass slide tracks", (await page.locator(".slide-track").count()) === 2);
  check("door has a lock lamp and plaque", (await page.locator(".door-lamp").count()) === 1 && ((await page.locator(".door-plaque").textContent()) ?? "").includes("PARK CITY VAULT"));
  await sleep(2200); // let the door finish sliding open before measuring open positions
  check("lock lamp is green while the door is open", (await lampColor()).includes("61, 220, 132"), await lampColor());
  check("lock lamp sits top-left on the door", await (async () => {
    const lamp = await lampBox(); const door = await doorBox();
    return !!lamp && !!door && lamp.x - door.x >= 0 && lamp.x - door.x < 40 && lamp.y - door.y >= 0 && lamp.y - door.y < 40;
  })());
  check("lock lamp stays on screen while the door is open", await (async () => {
    const lamp = await lampBox(); const stage = await page.locator(".vault-stage").boundingBox();
    return !!lamp && !!stage && lamp.x >= stage.x && lamp.x + lamp.width <= stage.x + stage.width && lamp.y >= stage.y && lamp.y + lamp.height <= stage.y + stage.height;
  })());
  check("door has 2 clamps, one above and one below", await (async () => {
    const clamps = page.locator('[data-testid="door-clamp"]');
    if ((await clamps.count()) !== 2) return false;
    const door = await doorBox();
    const top = await clamps.nth(0).boundingBox();
    const bottom = await clamps.nth(1).boundingBox();
    if (!door || !top || !bottom) return false;
    // Each clamp straddles its edge of the door: it starts on one side
    // of the edge and sticks out past it.
    const topStraddles = top.y < door.y && top.y + top.height > door.y;
    const bottomStraddles = bottom.y < door.y + door.height && bottom.y + bottom.height > door.y + door.height;
    return topStraddles && bottomStraddles;
  })());
  check("clamps are children of the door", await page.evaluate(() => {
    const door = document.querySelector(".vault-door");
    return !!door && [...door.querySelectorAll('[data-testid="door-clamp"]')].length === 2;
  }));
  const openClampX = (await page.locator('[data-testid="door-clamp"]').nth(0).boundingBox())?.x ?? 0;
  const openDoorX = (await doorBox())?.x ?? 0;
  check("keypad is visible during the reveal but locked", (await game.locator(".numpad button").count()) === 11 && (await page.locator('[data-testid="count-numpad"]').getAttribute("data-locked")) === "true" && await page.locator('[data-testid="count-1"]').isDisabled());
  check("tapping a locked key does nothing", await (async () => {
    await page.evaluate(() => { document.querySelector('[data-testid="count-1"]').click(); });
    return ((await page.locator('[data-testid="count-typed"]').textContent()) ?? "").includes("·");
  })());
  check("status says OPEN — COUNT THE COINS", ((await page.locator('[data-testid="count-status"]').textContent()) ?? "").includes("OPEN"));
  const round1 = await countCoins();
  check("round 1 shows 4-9 plain coins with no values", round1.n >= 4 && round1.n <= 9 && round1.plain, `coins=${round1.n} plain=${round1.plain}`);
  // Refinement: wall-mounted rails, coins resting on them, all the same size, deep vault.
  check("4 wall rails render, one per shelf", (await page.locator('[data-testid="count-rail"]').count()) === 4);
  check("all coins are the same size (32px)", await (async () => {
    const coins = page.locator('[data-testid="count-coin"]');
    const boxes = [];
    for (let i = 0; i < (await coins.count()); i += 1) boxes.push(await coins.nth(i).boundingBox());
    return boxes.length > 0 && boxes.every((b) => b && Math.abs(b.width - 32) < 1 && Math.abs(b.height - 32) < 1);
  })());
  check("coins rest on the rails", await (async () => {
    const coins = page.locator('[data-testid="count-coin"]');
    const rails = page.locator('[data-testid="count-rail"]');
    const railTops = [];
    for (let i = 0; i < (await rails.count()); i += 1) { const b = await rails.nth(i).boundingBox(); if (b) railTops.push(b.y); }
    for (let i = 0; i < (await coins.count()); i += 1) {
      const b = await coins.nth(i).boundingBox();
      if (!b) return false;
      if (!railTops.some((top) => Math.abs(b.y + b.height - top) <= 3)) return false;
    }
    return true;
  })());
  check("rails sit behind the coins (wall-mounted)", await page.evaluate(() => {
    const rails = [...document.querySelectorAll('[data-testid="count-rail"]')];
    const coins = [...document.querySelectorAll('[data-testid="count-coin"]')];
    return rails.length === 4 && coins.length > 0 && rails.every((r) => coins.every((c) => Boolean(r.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)));
  }));
  check("vault interior has a stepped deep recess", await page.evaluate(() => {
    const el = document.querySelector(".vault-interior");
    if (!el) return false;
    const before = getComputedStyle(el, "::before").boxShadow;
    const own = getComputedStyle(el).boxShadow;
    return before !== "none" && before.includes("inset") && own.includes("inset") && own.includes("60px");
  }));
  const sizeReveal = await gameBox();
  await page.screenshot({ path: `${OUT}/money-count-show.png` });

  // Ask phase — door shut, keypad unlocks, coins hidden.
  check("ask phase arrives after the door shuts", await waitPhase("ask"));
  check("door is shut in ask phase", (await roomClass()).includes("door-shut"), await roomClass());
  check("lock lamp is red while the door is shut", (await lampColor()).includes("255, 90, 82"), await lampColor());
  check("clamps move with the door", await (async () => {
    const shutClampX = (await page.locator('[data-testid="door-clamp"]').nth(0).boundingBox())?.x ?? 0;
    const shutDoorX = (await doorBox())?.x ?? 0;
    return Math.abs((openClampX - shutClampX) - (openDoorX - shutDoorX)) <= 3 && Math.abs(openClampX - shutClampX) > 100;
  })());
  check("keypad unlocks once the door is shut", (await page.locator('[data-testid="count-numpad"]').getAttribute("data-locked")) === "false" && !(await page.locator('[data-testid="count-1"]').isDisabled()));
  check("coins are hidden behind the door", (await page.locator('[data-testid="count-coin"]').count()) === 0);
  check("LED readout starts empty", ((await page.locator('[data-testid="count-typed"]').textContent()) ?? "").includes("·"));
  check("keypad has 11 steel keys", (await game.locator(".numpad button").count()) === 11);
  const sizeAsk = await gameBox();
  check("game is the same size in ask as in reveal", Math.abs(sizeAsk.height - sizeReveal.height) <= 2, `reveal=${sizeReveal.height} ask=${sizeAsk.height}`);
  await sleep(2000); // let the door finish sliding shut so the shot shows the wheel
  await page.screenshot({ path: `${OUT}/money-count-ask.png` });
  await typeDigits(round1.n);
  check("tally phase arrives after entering the count", await waitPhase("tally"));
  check("door opens to reveal the tally", await waitDoorOpen());
  check("tally counts the coins one by one", await (async () => {
    const start = Date.now();
    for (;;) {
      const counted = await page.locator(".vault-coin.is-counted").count();
      if (counted >= round1.n) return true;
      if (Date.now() - start > 8000) return false;
      await sleep(200);
    }
  })());
  const sizeTally = await gameBox();
  check("game is the same size in tally as in reveal", Math.abs(sizeTally.height - sizeReveal.height) <= 2, `reveal=${sizeReveal.height} tally=${sizeTally.height}`);
  await page.locator('[data-testid="count-next"]').waitFor({ timeout: 10000 });
  await page.screenshot({ path: `${OUT}/money-count-tally.png` });
  await page.locator('[data-testid="count-next"]').click();

  // Round 2 — the door shuts, then opens again on the next round's coins.
  // Answer wrong on purpose (count + 1).
  check("reset phase arrives after Next (door shuts)", await waitPhase("reset"));
  check("door is shut during reset", (await roomClass()).includes("door-shut"), await roomClass());
  check("round 2 reveal phase arrives", await waitPhase("reveal"));
  const round2 = await countCoins();
  check("round 2 shows 6-12 coins", round2.n >= 6 && round2.n <= 12, `coins=${round2.n}`);
  check("round 2 ask phase arrives", await waitPhase("ask"));
  await typeDigits(round2.n + 1);
  check("round 2 tally arrives", await waitPhase("tally"));
  await page.locator('[data-testid="count-next"]').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="count-next"]').click();

  // Round 3 — answer correctly.
  check("round 3 reveal phase arrives", await waitPhase("reveal"));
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
