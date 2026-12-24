// Audited Party Chest fixes 2026-12-24 (all except Vault Tilt):
// TV live scores, TV Back to board, announcement preload, bot live scores,
// animated Money Count vault door.
// Unit: node --experimental-strip-types tests/party-audit-fix-test.mjs
// UI:   node --experimental-strip-types tests/party-audit-fix-test.mjs --ui
import { readFileSync } from "node:fs";
import { botLiveScore, emptyTable, tick } from "../src/shared/board.ts";

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => { if (ok) { passed++; console.log("PASS", name); } else { failed++; console.log("FAIL", name, detail); } };

// Bot live score drip: monotonic, capped at final, reaches final by landing
check("bot live 0 at start", botLiveScore(8, 0, 20000) === 0 && botLiveScore(8, 1500, 20000) === 0);
check("bot live drips midway", botLiveScore(8, 10750, 20000) === 4, String(botLiveScore(8, 10750, 20000)));
check("bot live reaches final by landing", botLiveScore(8, 20000, 20000) === 8 && botLiveScore(8, 99999, 20000) === 8);
check("bot live monotonic", [0, 3000, 6000, 9000, 12000, 15000, 20000].every((t, i, a) => i === 0 || botLiveScore(7, t, 20000) >= botLiveScore(7, a[i - 1], 20000)));
check("bot live zero final stays zero", botLiveScore(0, 20000, 20000) === 0);

// Tick drip-feeds bot liveScores during quiz, final mark lands later
{
  const t = emptyTable("host1", "Kiren", 0);
  t.seats.push({ ...t.seats[0], id: "bot1", name: "Bot", bot: true });
  t.phase = "chest";
  t.chest = { id: 1, game: "quiz", seed: 7, startedAt: 0, doneAt: null, result: "", ready: [], playAt: 1000, prize: 100, questions: Array.from({ length: 12 }, () => ({ question: "q", answers: ["a"], correct: 0 })) };
  tick(t, 1000 + 8000, []);
  const mid = t.chest.liveScores?.bot1 ?? 0;
  const final = t.chest.botMarks?.find((m) => m.playerId === "bot1")?.native ?? -1;
  check("bot final mark decided early", final >= 0, `final=${final}`);
  check("bot live score dripping by 8s (<= final)", mid <= final, `mid=${mid} final=${final}`);
  tick(t, 1000 + 29000, []);
  check("bot live score reaches final", (t.chest.liveScores?.bot1 ?? 0) === final, `live=${t.chest.liveScores?.bot1} final=${final}`);
  check("bot final in score list by landing", (t.chestScores ?? []).some((s) => s.playerId === "bot1"));
}

// Source checks: TV live bypass, quiet progress, preload, Vault Tilt untouched
{
  const ctrl = readFileSync(new URL("../src/screens/Controller.tsx", import.meta.url), "utf8");
  const table = readFileSync(new URL("../src/screens/Table.tsx", import.meta.url), "utf8");
  const party = readFileSync(new URL("../src/shared/party.ts", import.meta.url), "utf8");
  const extra = readFileSync(new URL("../src/games/extra.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  check("TV controller bypasses delayed view for chest play/result", ctrl.includes("useLiveTable") && ctrl.includes('room.table.phase === "chest-done"'));
  check("progress sends are quiet (no busy block)", ctrl.includes("sendProgress") && table.includes("sendProgress") && !ctrl.includes('onSend({ type: "quizProgress"'));
  check("announcement shots preloaded in lobby", party.includes("preloadChestShots") && table.includes("preloadChestShots(chestGamesKey"));
  check("animated door pipes + balls", extra.includes('data-testid="door-pipe"') && css.includes(".door-pipe.pipe-left") && extra.includes('r="9.5"'));
  check("door shut animation plays before keypad", extra.includes("DOOR_SHUT_MS = 1900"));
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
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="test-games"]').click();
  await page.locator('[data-testid="test-count"]').click();
  await page.locator('[data-testid="solo-ready"]').click();
  const game = page.locator('[data-testid="count-game"]');
  const phase = async () => (await game.getAttribute("data-phase")) ?? "";
  const waitPhase = async (want, timeout = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < timeout) { if ((await phase()) === want) return true; await sleep(120); } return false; };
  check("door closed at start with pipes/wheel", (await page.locator('[data-testid="door-pipe"]').count()) === 4 && (await page.locator(".vault-wheel").count()) === 1);
  await sleep(450); // wheel spinning, pipes retracting
  await page.screenshot({ path: `${OUT}/monoparty-audit-door-opening.png` });
  const pipeTransform = await page.evaluate(() => getComputedStyle(document.querySelector(".pipe-left i")).transform);
  check("pipe piston moving during opening", pipeTransform !== "none", pipeTransform);
  await sleep(2200);
  check("door open, coins showing", ((await game.getAttribute("class")) ?? "").includes("door-open"));
  await page.screenshot({ path: `${OUT}/monoparty-audit-door-open.png` });
  check("ask phase after full shut animation", await waitPhase("ask"));
  await sleep(700);
  const wheelBox = await page.locator(".vault-wheel").boundingBox();
  const panelBox = await page.locator('[data-testid="count-keypad-panel"]').boundingBox();
  check("wheel fully clear of keypad panel", !!wheelBox && !!panelBox && wheelBox.y + wheelBox.height <= panelBox.y + 2, JSON.stringify({ wheelBox, panelBox }));
  await page.screenshot({ path: `${OUT}/monoparty-audit-door-keypad.png` });
  await page.locator('[data-testid="count-7"]').click();
  check("tally after entry", await waitPhase("tally"));
  check("no page errors", errors.length === 0, errors.join("; "));
  await browser.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
