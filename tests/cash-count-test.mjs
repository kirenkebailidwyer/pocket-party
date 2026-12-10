// Cash Count Frenzy (C1) redesign tests — chunky cash-register key UI,
// fly-cash finger-tap animation kept, no frozen burst.
// Server part (no browser): node --experimental-strip-types tests/cash-count-test.mjs
// UI part (needs the local server): node tests/cash-count-test.mjs --ui
// Run both with: node --experimental-strip-types tests/cash-count-test.mjs --ui
import { ACTIVE_IDS, GAMES, fastPoints, fastTune, isActiveId } from "../src/shared/party.ts";
import { botChestScore, pickChestGame } from "../src/shared/board.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

// ---------- Server: the game is registered, rules unchanged ----------
check("fast is in GAME_IDS", isActiveId("fast"));
check("fast code is C1", GAMES.fast.code === "C1", GAMES.fast.code);
check("fast name is Cash Count Frenzy", GAMES.fast.name === "Cash Count Frenzy");
check("fast is not parked", GAMES.fast.parked === false);
check("fast better is higher", GAMES.fast.better === "higher");
check("fast is 10 seconds, one finger", fastTune("medium").ms === 10000 && fastTune("medium").fingers === 1);
check("fast how text is one finger, 10 seconds", GAMES.fast.how.includes("One finger") && GAMES.fast.how.includes("10 seconds"));
check("ACTIVE_IDS includes fast", ACTIVE_IDS.includes("fast"));

// ---------- Server: scoring unchanged — each tap counts £1 ----------
check("fastPoints scales with taps", fastPoints(45, "medium") === 100 && fastPoints(0, "medium") === 0 && fastPoints(90, "medium") === 100);
{
  const samples = Array.from({ length: 20 }, (_, i) => botChestScore("fast", `bot-${i}`, () => ((i * 2654435761) % 1000) / 1000));
  check("bot fast text is a £ total", samples.every((s) => /^£\d+$/.test(s.text)), samples[0]?.text);
}

// ---------- Server: the game comes up in the Party Chest rotation ----------
{
  let picks = 0;
  let seed = 1;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 5000; i += 1) if (pickChestGame(ACTIVE_IDS, [], rng) === "fast") picks += 1;
  check("fast comes up in rotation", picks > 200, `picked ${picks}/5000`);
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

  const pad = page.locator('[data-testid="fast-pad"]');
  const led = async () => (await page.locator('[data-testid="cash-total"]').textContent()) ?? "";

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  check("fast is in the Lab test list", (await page.locator('[data-testid="test-fast"]').count()) === 1);
  await page.locator('[data-testid="test-fast"]').click();
  const how = (await page.locator('[data-testid="game-rules"]').textContent()) ?? "";
  check("rules screen still says one finger, 10 seconds", how.includes("One finger") && how.includes("10 seconds"), how.slice(0, 120));
  await page.locator('[data-testid="solo-ready"]').click();

  // New C1 UI from the space — before any tap, so no fly-cash exists yet.
  check("HUD pills: timer + ONE FINGER ONLY", ((await page.locator(".till-tag").nth(0).textContent()) ?? "").includes("LEFT") && ((await page.locator(".till-tag").nth(1).textContent()) ?? "").includes("ONE FINGER ONLY"));
  check("brass-track timer bar renders", (await page.locator(".till-timer").count()) === 1);
  check("bolted tap well renders with the TAP key", (await page.locator(".tap-well").count()) === 1 && ((await page.locator(".register-key").textContent()) ?? "").trim() === "TAP");
  check("riveted till frame with LED readout at £0", (await page.locator(".till-frame").count()) === 1 && (await led()).trim() === "£0");
  check("caption reads like the mock-up", ((await page.locator(".till-caption").textContent()) ?? "").includes("Every tap counts another note into the till"));
  check("no fly-cash before any tap (no frozen burst)", (await page.locator(".fly-cash").count()) === 0);
  await page.screenshot({ path: `${OUT}/cash-count-frenzy.png` });

  // Wait for the 3-2-1 to finish, then tap the pad.
  await sleep(2600);
  const box = await pad.boundingBox();
  check("pad has a tappable area", !!box && box.width > 200, JSON.stringify(box));
  let tapped = 0;
  if (box) {
    for (let i = 0; i < 6; i += 1) {
      await page.mouse.click(box.x + box.width * (0.3 + (i % 3) * 0.2), box.y + box.height * 0.55);
      tapped += 1;
      await sleep(120);
    }
  }
  check("LED climbs £1 per tap", (await led()).trim() === `£${tapped}`, await led());
  check("fly-cash bursts fire from the taps", (await page.locator(".fly-cash").count()) > 0, `flights=${await page.locator(".fly-cash").count()}`);
  check("fly-cash has both bills and coins", (await page.locator(".fly-cash.is-bill").count()) > 0 && (await page.locator(".fly-cash.is-coin").count()) > 0);
  await page.screenshot({ path: `${OUT}/cash-count-frenzy-tapping.png` });

  // Let the 10 seconds run out; the game finishes with the tap count.
  await page.locator('[data-testid="test-result"]').waitFor({ timeout: 90000 });
  const result = (await page.locator('[data-testid="test-result"] .big-score').textContent()) ?? "";
  check("game finishes with the tap count", result.trim() === `£${tapped}`, result);
  check("no page or console errors", errors.length === 0, errors.join(" | ").slice(0, 300));
  await browser.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
