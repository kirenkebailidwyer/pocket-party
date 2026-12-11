// Job 3a: chase a Party Chest phase on the TV to screenshot the fixed
// .tv-chest-note, and capture the post-fix lobby/board/controller shots.
// Run with: node tests/tv-chest-shot.mjs (needs the server on 3000).
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files/tv-bugs-job3";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const phone1 = await browser.newPage({ viewport: { width: 390, height: 844 } });
const phone2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
const phones = [phone1, phone2];

await tv.goto(BASE, { waitUntil: "networkidle" });
await tv.locator('[data-testid="menu-tv"]').click();
await tv.locator('[data-testid="create-tv"]').click();
await tv.locator('[data-testid="room-code"]').waitFor({ timeout: 5000 });
const code = ((await tv.locator('[data-testid="room-code"]').textContent()) ?? "").trim();
console.log("room code:", code);

async function joinPhone(page, name, colorId) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator('[data-testid="menu-join"]').click();
  await page.locator('[data-testid="player-name"]').fill(name);
  await page.locator('[data-testid="join-code"]').fill(code);
  await page.locator('[data-testid="join-go"]').click();
  await page.locator('[data-testid="player-list"]').waitFor({ timeout: 5000 });
  if (colorId) {
    await page.locator(`[data-testid="color-${colorId}"]`).click();
    await sleep(400);
  }
}
await joinPhone(phone1, "Kiren", null);
await joinPhone(phone2, "Sofia", "orange");
await sleep(500);
// Full lobby with both players joined: where does the Start button sit?
await tv.screenshot({ path: `${OUT}/tv-lobby-720-after.png` });
await tv.screenshot({ path: `${OUT}/tv-lobby-720-full.png`, fullPage: true });
const startBox = await tv.locator('[data-testid="start-game"]').boundingBox();
console.log("start button box at 1280x720:", JSON.stringify(startBox));

await tv.locator('[data-testid="start-game"]').click();
await phone1.locator('[data-testid="controller"]').waitFor({ timeout: 8000 });
await sleep(800);
await tv.screenshot({ path: `${OUT}/tv-board-720-after.png` });
await phone1.screenshot({ path: `${OUT}/tv-controller-after.png` });

async function settle() {
  for (const page of phones) {
    if (await page.locator('[data-testid="deed-sheet"]').count()) {
      const buy = page.locator('[data-testid="buy"]');
      if (await buy.count()) await buy.first().click();
      else await page.locator('[data-testid="pass"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="auction-pass"]').count()) {
      await page.locator('[data-testid="auction-pass"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="card-pass"]').count()) {
      await page.locator('[data-testid="card-pass"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="jail-stay"]').count()) {
      await page.locator('[data-testid="jail-stay"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="chest-next"]').count()) {
      await page.locator('[data-testid="chest-next"]').first().click();
      await sleep(600);
      return true;
    }
    if (await page.locator('[data-testid="chest-ready-btn"]').count()) {
      await page.locator('[data-testid="chest-ready-btn"]').first().click();
      await sleep(600);
      return true;
    }
  }
  return false;
}
async function rollFromPhone() {
  for (const page of phones) {
    if (await page.locator('[data-testid="roll"]:not([disabled])').count()) return page;
  }
  return null;
}

let chestSeen = false;
for (let round = 0; round < 80 && !chestSeen; round += 1) {
  if (await tv.locator('[data-testid="tv-chest-note"]').count()) { chestSeen = true; break; }
  if (await settle()) continue;
  const next = await rollFromPhone();
  if (next) await sleep(3600);
  else await sleep(700);
  if (await tv.locator('[data-testid="tv-chest-note"]').count()) { chestSeen = true; break; }
}
console.log("chest phase reached:", chestSeen);
if (chestSeen) {
  await sleep(500);
  await tv.screenshot({ path: `${OUT}/tv-chest-720-after.png` });
  await phone1.screenshot({ path: `${OUT}/tv-controller-chest-after.png` });
  await phone2.screenshot({ path: `${OUT}/tv-controller-chest-p2-after.png` });
}
await browser.close();
