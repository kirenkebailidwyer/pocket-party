// Party Chest batch 2026-12-24: announcement shots/rules, Money Count
// vault order, Time Hold intro/count, Code Buster line, Counterfeit speed,
// Kuiz/Spelling live bottom scores.
// Unit: node --experimental-strip-types tests/party-batch-test.mjs
// UI:   node --experimental-strip-types tests/party-batch-test.mjs --ui (server on :3000)
import { existsSync, readFileSync } from "node:fs";
import { ACTIVE_IDS, GAMES, bugTune } from "../src/shared/party.ts";
import { apply, emptyTable } from "../src/shared/board.ts";

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) { passed++; console.log("PASS", name); } else { failed++; console.log("FAIL", name, detail); } };

// Every active game has a small announcement screenshot on disk + refined rules
for (const id of ACTIVE_IDS) {
  check(`${id} has announcement shot`, GAMES[id].shot === `/chest/${id}.jpg` && existsSync(new URL(`../public/chest/${id}.jpg`, import.meta.url)));
  check(`${id} rules refined`, GAMES[id].how.length > 60, GAMES[id].how);
}
check("money rules describe new order", GAMES.count.how.includes("keypad slides in") && GAMES.count.how.includes("one by one"));
check("hold rules mention 3-2-1 each round", GAMES.holdtime.how.includes("3-2-1 before each"));
check("quiz rules mention live bottom scores", GAMES.quiz.how.includes("Live scores are at the bottom"));
check("counterfeit bills fall slower (medium 1250ms)", bugTune("medium").life === 1250 && bugTune("easy").life === 1900 && bugTune("hard").life === 700);

// Live bottom scores: quizProgress command stores monotonic correct counts
{
  const t = emptyTable("host1", "Kiren", 0);
  t.phase = "chest";
  t.chest = { id: 1, game: "quiz", seed: 7, startedAt: 0, doneAt: null, result: "", ready: [], playAt: 1, prize: 100 };
  apply(t, "host1", { type: "quizProgress", correct: 3 }, 10, () => 0.5);
  check("quizProgress stores live score", t.chest.liveScores?.host1 === 3, JSON.stringify(t.chest.liveScores));
  apply(t, "host1", { type: "quizProgress", correct: 1 }, 11, () => 0.5);
  check("live score never goes backwards", t.chest.liveScores?.host1 === 3);
  apply(t, "host1", { type: "quizProgress", correct: 500 }, 12, () => 0.5);
  check("live score clamped", t.chest.liveScores?.host1 === 99);
  t.chest.game = "count";
  apply(t, "host1", { type: "quizProgress", correct: 5 }, 13, () => 0.5);
  check("progress ignored outside quiz/spelling", t.chest.liveScores?.host1 === 99);
}

// Code Buster centre line removed in CSS, Money door untouched
{
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  check("code buster line removed", css.includes('.vault-door[data-testid="pattern-tap"]::after { display: none; }'));
  check("money keypad panel CSS", css.includes(".count-keypad-panel") && css.includes("count-panel-in"));
  check("announcement shot CSS", css.includes(".chest-shot"));
}

if (process.argv.includes("--ui")) {
  const { chromium } = await import("playwright");
  const BASE = process.env.BASE || "http://127.0.0.1:3000";
  const OUT = "/home/hatch/workspace";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => { try { Object.defineProperty(DeviceMotionEvent, "requestPermission", { value: undefined }); } catch { /* ignore */ } });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();

  // Announcement: screenshot + rules for a sample across the set
  for (const id of ["count", "quiz", "pattern", "holdtime"]) {
    await page.locator(`[data-testid="test-${id}"]`).click();
    await sleep(500);
    const shot = page.locator('[data-testid="chest-shot"]');
    check(`${id} announcement shows screenshot`, (await shot.count()) === 1 && (await shot.getAttribute("src")) === `/chest/${id}.jpg`);
    const natural = await shot.evaluate((el) => el.naturalWidth).catch(() => 0);
    check(`${id} screenshot loads crisp`, natural >= 374, `naturalWidth=${natural}`);
    if (id === "count") await page.screenshot({ path: `${OUT}/monoparty-party-announce-money.png` });
    if (id === "quiz") await page.screenshot({ path: `${OUT}/monoparty-party-announce-kuiz.png` });
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.locator('[data-testid="test-games"]').click();
  }

  // Money Count order: vault only -> door opens -> shut -> keypad over vault -> tally count -> score
  await page.locator('[data-testid="test-count"]').click();
  await page.locator('[data-testid="solo-ready"]').click();
  const game = page.locator('[data-testid="count-game"]');
  const phase = async () => (await game.getAttribute("data-phase")) ?? "";
  const waitPhase = async (want, timeout = 25000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { if ((await phase()) === want) return true; await sleep(150); } return false; };
  check("money reveal first, no keypad", await waitPhase("reveal") && (await page.locator('[data-testid="count-numpad"]').count()) === 0);
  await sleep(2600);
  const stageBox = await page.locator(".vault-stage").boundingBox();
  check("vault is big (stage > 430px tall at 844)", !!stageBox && stageBox.height > 430, JSON.stringify(stageBox));
  await page.screenshot({ path: `${OUT}/monoparty-party-money-vault-open.png` });
  check("keypad slides in over vault (ask)", await waitPhase("ask") && (await page.locator('[data-testid="count-keypad-panel"]').count()) === 1);
  await sleep(700); // slide-in finished
  const panelBox = await page.locator('[data-testid="count-keypad-panel"]').boundingBox();
  check("keypad panel not full screen, over vault", !!panelBox && !!stageBox && panelBox.width < 340 && panelBox.y > stageBox.y && panelBox.y + panelBox.height <= stageBox.y + stageBox.height + 60, JSON.stringify(panelBox));
  await page.screenshot({ path: `${OUT}/monoparty-party-money-keypad.png` });
  await page.locator('[data-testid="count-7"]').click();
  check("tally after entry", await waitPhase("tally"));
  check("score banner after 1-by-1 count", await page.locator('[data-testid="count-score"]').waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
  const scoreText = (await page.locator('[data-testid="count-score"]').textContent()) ?? "";
  check("score says there were X, you said 7", /There were \d+ — you said 7/.test(scoreText), scoreText);
  await page.screenshot({ path: `${OUT}/monoparty-party-money-score.png` });
  await page.locator('[data-testid="count-next"]').click();
  check("door closes then next round reveal", await waitPhase("reveal", 8000));

  // Time Hold: rules announcement first, coin + 3-2-1, then Watch glow
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  await page.locator('[data-testid="test-holdtime"]').click();
  await page.locator('[data-testid="solo-ready"]').click();
  await sleep(400);
  check("time hold rules announcement first, no coin yet", (await page.locator('[data-testid="hold-rules"]').count()) === 1 && (await page.locator('[data-testid="hold-button"]').count()) === 0);
  await page.screenshot({ path: `${OUT}/monoparty-party-hold-rules.png` });
  await sleep(1900);
  const countWord = (await page.locator(".cf-word").textContent().catch(() => "")) ?? "";
  check("coin appears with 3-2-1", ["3", "2", "1"].includes(countWord.trim()), countWord);
  await page.screenshot({ path: `${OUT}/monoparty-party-hold-count.png` });
  await sleep(2600);
  check("then Watch glow", (((await page.locator(".cf-word").textContent().catch(() => "")) ?? "").trim()) === "Watch");

  // Code Buster: no centre line
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  await page.locator('[data-testid="test-pattern"]').click();
  await page.locator('[data-testid="solo-ready"]').click();
  await sleep(800);
  const lineDisplay = await page.evaluate(() => { const el = document.querySelector('[data-testid="pattern-tap"]'); return el ? getComputedStyle(el, "::after").display : "missing"; });
  check("code buster door centre line gone", lineDisplay === "none", lineDisplay);
  await page.screenshot({ path: `${OUT}/monoparty-party-codebuster.png` });

  check("no page errors", errors.length === 0, errors.join("; "));
  await browser.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
