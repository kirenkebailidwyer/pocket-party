// End-to-end test for the redesigned auction window (390px iPhone width).
// Waits for the API driver to open an auction with Kiren as lander, then
// plays the whole flow in the browser: pick -> Confirm -> bot picks ->
// accept (Confirm + Pass) -> swap animation + trade.
import { chromium } from "playwright";
import fs from "node:fs";

const BASE = "http://127.0.0.1:3000";
const OUT = process.env.AUCTION_SHOTS || "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
const { code, playerId } = JSON.parse(fs.readFileSync("/tmp/auction-room.json", "utf8"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

let passed = 0;
let failed = 0;
function check(name, ok, extra = "") {
  if (ok) { passed++; console.log(`PASS  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

// 1. Wait for the auction to open with Kiren as lander.
let room = null;
for (let i = 0; i < 960; i++) {
  const data = await api({ action: "poll", code, playerId });
  room = data.room;
  if (room?.table.phase === "auction" && room.table.auction?.landerId === playerId) break;
  if (room?.table.phase === "over") throw new Error("game ended before the auction");
  await sleep(500);
}
if (!room || room.table.phase !== "auction") throw new Error("timed out waiting for the auction");
console.log("auction open, step:", room.table.auction.step);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on("pageerror", (e) => console.log("PAGE ERROR:", e.message));
await page.addInitScript(({ code, playerId }) => {
  sessionStorage.setItem("pp-player", playerId);
  sessionStorage.setItem(`pp-room-${code}`, "Kiren");
}, { code, playerId });
await page.goto(`${BASE}/?room=${code}`);
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
await page.locator('[data-testid="auction-window"]').waitFor({ timeout: 15000 });

// 2. The window: AUCTION sign, two empty "Choose..." cards, no announcement.
const board = await page.locator('[data-testid="board"]').boundingBox();
check("board is 378x378", board && Math.abs(board.width - 378) < 1.5 && Math.abs(board.height - 378) < 1.5, JSON.stringify(board));
check("AUCTION sign visible", (await page.locator('[data-testid="auction-sign"]').textContent())?.trim() === "Auction");
check("lander card says Choose...", (await page.locator('[data-testid="auction-card-lander"]').textContent())?.includes("Choose..."));
check("partner card says Choose...", (await page.locator('[data-testid="auction-card-partner"]').textContent())?.includes("Choose..."));
check("no announcement bubble during auction", (await page.locator('[data-testid="bank-bubble"]').count()) === 0);
check("Pass button in the dock (lander, before picking)", await page.locator('[data-testid="auction-pass"]').isVisible());
check("Kiren's properties pulse", (await page.locator(".cell.is-pulse").count()) > 0);
await page.screenshot({ path: `${OUT}/auction-open.png` });

// 3. Pick a property: tap a pulsing tile.
await page.locator(".cell.is-pulse").first().click();
await page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="auction-card-lander"]');
  return el && !el.textContent.includes("Choose...");
}, { timeout: 8000 });
const landerCard = await page.locator('[data-testid="auction-card-lander"]').textContent();
check("left card fills with a property + price", /£\d+/.test(landerCard ?? ""), landerCard ?? "");
check("dock button becomes Confirm", await page.locator('[data-testid="auction-confirm"]').isVisible());
check("Pass is gone after picking", (await page.locator('[data-testid="auction-pass"]').count()) === 0);
await page.screenshot({ path: `${OUT}/auction-picked.png` });

// 4. Confirm. The bot (Rita) then picks and confirms; it comes back to Kiren.
await page.locator('[data-testid="auction-confirm"]').click();
await page.locator('[data-testid="auction-accept"]').waitFor({ timeout: 30000 });
check("right card fills with Rita's property", !((await page.locator('[data-testid="auction-card-partner"]').textContent()) ?? "").includes("Choose..."));
check("Confirm is back at the accept step", await page.locator('[data-testid="auction-accept"]').isVisible());
check("Pass sits next to Confirm at the accept step", await page.locator('[data-testid="auction-decline"]').isVisible());
await page.screenshot({ path: `${OUT}/auction-accept.png` });

// 5. Confirm the swap. Capture which spaces are being traded first.
const before = (await api({ action: "poll", code, playerId })).room;
const landerSpace = before.table.auction.landerSpace;
const partnerSpace = before.table.auction.partnerSpace;
console.log("trading:", landerSpace, "<->", partnerSpace);
await page.locator('[data-testid="auction-accept"]').click();
await page.locator('[data-testid="swap-anim"]').waitFor({ timeout: 8000 });
check("swap animation plays", true);
await page.screenshot({ path: `${OUT}/auction-swap.png` });
await sleep(2000);

// 6. The trade landed: owners swapped, auction closed.
let after = null;
for (let i = 0; i < 20; i++) {
  after = (await api({ action: "poll", code, playerId })).room;
  if (after.table.phase !== "auction") break;
  await sleep(500);
}
const partnerId = before.table.auction.partnerId;
check("auction closed after the swap", after.table.phase !== "auction", after.table.phase);
check("lander property now belongs to the partner", after.table.lots[landerSpace]?.owner === partnerId, `owner=${after.table.lots[landerSpace]?.owner}`);
check("partner property now belongs to the lander", after.table.lots[partnerSpace]?.owner === playerId, `owner=${after.table.lots[partnerSpace]?.owner}`);
check("trade logged", (after.table.log[0] ?? "").includes("trade and each collect"), after.table.log[0] ?? "");
const board2 = await page.locator('[data-testid="board"]').boundingBox();
check("board still 378x378 after the trade", board2 && Math.abs(board2.width - 378) < 1.5 && Math.abs(board2.height - 378) < 1.5, JSON.stringify(board2));

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
