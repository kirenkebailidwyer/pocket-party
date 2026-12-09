// Combined auction end-to-end: drives 3 games in parallel (Kiren + bot
// Rita each) until one opens an auction with Kiren as the lander, then
// plays the whole flow in the browser at 390px and verifies the swap.
// A single random game rarely lands on Auction before the 30-round limit,
// so three in parallel make it likely within a few minutes.
import { chromium } from "playwright";
import { SPACES } from "../src/shared/board.ts";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

async function createGame() {
  const playerId = crypto.randomUUID();
  const { room } = await api({ action: "create", name: "Kiren", playerId, bots: 1 });
  await api({ action: "act", code: room.code, playerId, command: { type: "start" } });
  return { code: room.code, playerId, scoredSeed: null };
}

// One driver step for one game. Returns "auction" when Kiren is the
// lander, "over" when the game ended, else "playing".
async function driveStep(g) {
  const { room } = await api({ action: "poll", code: g.code, playerId: g.playerId });
  const t = room.table;
  if (t.phase === "over") return "over";
  if (t.phase === "auction" && t.auction) {
    return t.auction.landerId === g.playerId ? "auction" : "playing";
  }
  const me = t.seats.find((s) => s.id === g.playerId);
  const current = t.seats[t.turn];
  const myTurn = current?.id === g.playerId;
  try {
    if (t.phase === "turn" && myTurn) {
      if (me.justJailed && me.jail > 0) {
        await api({ action: "act", code: g.code, playerId: g.playerId, command: me.cash >= 150 ? { type: "jailPay" } : { type: "jailStay" } });
      } else if (me.jail <= 0) {
        await api({ action: "act", code: g.code, playerId: g.playerId, command: { type: "roll" } });
      }
    } else if (t.phase === "buy" && myTurn) {
      const space = SPACES[me.pos];
      const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 99999;
      await api({ action: "act", code: g.code, playerId: g.playerId, command: me.cash - price >= 100 ? { type: "buy" } : { type: "pass" } });
    } else if (t.phase === "card" && myTurn) {
      await api({ action: "act", code: g.code, playerId: g.playerId, command: { type: "cardPass" } });
    } else if (t.phase === "debt") {
      const due = t.dues[0];
      if (due?.from === g.playerId) {
        const owned = t.lots
          .map((lot, idx) => ({ lot, idx }))
          .filter(({ lot }) => lot.owner === g.playerId)
          .map(({ idx }) => idx)
          .sort((a, b) => (SPACES[a]?.price ?? 0) - (SPACES[b]?.price ?? 0));
        if (owned.length) await api({ action: "act", code: g.code, playerId: g.playerId, command: { type: "sell", space: owned[0] } });
      }
    } else if (t.phase === "chest" && t.chest) {
      if (!t.chest.playAt) {
        if (!t.chest.ready?.includes(g.playerId)) {
          await api({ action: "act", code: g.code, playerId: g.playerId, command: { type: "ready" } });
        }
      } else if (g.scoredSeed !== t.chest.seed) {
        g.scoredSeed = t.chest.seed;
        await api({ action: "score", code: g.code, playerId: g.playerId, native: 0, text: "0" });
      }
    }
  } catch {
    // Rejected act (not our turn, etc.) — keep polling.
  }
  return "playing";
}

// --- Drive 3 games until one opens an auction with Kiren as lander. ---
const games = [await createGame(), await createGame(), await createGame(), await createGame(), await createGame()];
console.log("games:", games.map((g) => g.code).join(", "));
let target = null;
const deadline = Date.now() + 20 * 60 * 1000;
while (!target && Date.now() < deadline) {
  for (let i = 0; i < games.length && !target; i++) {
    const g = games[i];
    const state = await driveStep(g);
    if (state === "auction") {
      target = g;
      console.log("auction open with Kiren as lander in", g.code);
    } else if (state === "over") {
      console.log("game over in", g.code, "- starting a fresh one");
      games[i] = await createGame();
    }
    await sleep(250);
  }
}
if (!target) throw new Error("no auction with Kiren as lander within 20 minutes");

const { code, playerId } = target;

// --- Playwright UI test against the live auction room. ---
let passed = 0;
let failed = 0;
function check(name, ok, extra = "") {
  if (ok) { passed++; console.log(`PASS  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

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

const board = await page.locator('[data-testid="board"]').boundingBox();
check("board is 378x378", board && Math.abs(board.width - 378) < 1.5 && Math.abs(board.height - 378) < 1.5, JSON.stringify(board));
const sign = await page.locator('[data-testid="auction-sign"]').boundingBox();
const signSrc = await page.locator('[data-testid="auction-sign"]').getAttribute("src");
check("AUCTION sign image visible", await page.locator('[data-testid="auction-sign"]').isVisible() && (signSrc ?? "").includes("auction-sign.webp"), signSrc ?? "");
// The sign must sit exactly over the baked-in MONOPARTY sign. Both are
// placed at the same percentages of the board's padding box (the .track has
// 6px padding and a 4px/7px/10px border, so the rendered sign is at
// left ~16.0%, top ~17.0%, 67.6% wide, 10.8% tall of the 378px board).
if (board && sign) {
  const rel = { left: (sign.x - board.x) / board.width * 100, top: (sign.y - board.y) / board.height * 100, width: sign.width / board.width * 100, height: sign.height / board.height * 100 };
  check("AUCTION sign fits exactly over the MONOPARTY sign", Math.abs(rel.left - 16.0) < 1 && Math.abs(rel.top - 17.0) < 1 && Math.abs(rel.width - 67.6) < 1 && Math.abs(rel.height - 10.8) < 1, JSON.stringify(rel));
} else {
  check("AUCTION sign fits exactly over the MONOPARTY sign", false, "no bounding box");
}
// The cards must stay inside the property ring (centre = 11.1% to 88.9%).
const cards = await page.locator(".auction-cards").boundingBox();
if (board && cards) {
  const rel = { left: (cards.x - board.x) / board.width * 100, right: (cards.x + cards.width - board.x) / board.width * 100 };
  check("cards fit inside the property borders", rel.left >= 11 && rel.right <= 89, JSON.stringify(rel));
} else {
  check("cards fit inside the property borders", false, "no bounding box");
}
check("lander card says Choose...", (await page.locator('[data-testid="auction-card-lander"]').textContent())?.includes("Choose..."));
check("partner card says Choose...", (await page.locator('[data-testid="auction-card-partner"]').textContent())?.includes("Choose..."));
check("no announcement bubble during auction", (await page.locator('[data-testid="bank-bubble"]').count()) === 0);
check("Pass button in the dock (lander, before picking)", await page.locator('[data-testid="auction-pass"]').isVisible());
check("Kiren's properties pulse", (await page.locator(".cell.is-pulse").count()) > 0);
await page.screenshot({ path: `${OUT}/auction-open.png` });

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

await page.locator('[data-testid="auction-confirm"]').click();
await page.locator('[data-testid="auction-accept"]').waitFor({ timeout: 30000 });
check("right card fills with Rita's property", !((await page.locator('[data-testid="auction-card-partner"]').textContent()) ?? "").includes("Choose..."));
check("Confirm is back at the accept step", await page.locator('[data-testid="auction-accept"]').isVisible());
check("Pass sits next to Confirm at the accept step", await page.locator('[data-testid="auction-decline"]').isVisible());
await page.screenshot({ path: `${OUT}/auction-accept.png` });

const before = (await api({ action: "poll", code, playerId })).room;
const landerSpace = before.table.auction.landerSpace;
const partnerSpace = before.table.auction.partnerSpace;
const partnerId = before.table.auction.partnerId;
console.log("trading:", landerSpace, "<->", partnerSpace);
await page.locator('[data-testid="auction-accept"]').click();
await page.locator('[data-testid="swap-anim"]').waitFor({ timeout: 8000 });
check("swap animation plays", true);
await page.screenshot({ path: `${OUT}/auction-swap.png` });
await sleep(2000);

let after = null;
for (let i = 0; i < 20; i++) {
  after = (await api({ action: "poll", code, playerId })).room;
  if (after.table.phase !== "auction") break;
  await sleep(500);
}
check("auction closed after the swap", after.table.phase !== "auction", after.table.phase);
check("lander property now belongs to the partner", after.table.lots[landerSpace]?.owner === partnerId, `owner=${after.table.lots[landerSpace]?.owner}`);
check("partner property now belongs to the lander", after.table.lots[partnerSpace]?.owner === playerId, `owner=${after.table.lots[partnerSpace]?.owner}`);
check("trade logged", (after.table.log[0] ?? "").includes("trade and each collect"), after.table.log[0] ?? "");
const board2 = await page.locator('[data-testid="board"]').boundingBox();
check("board still 378x378 after the trade", board2 && Math.abs(board2.width - 378) < 1.5 && Math.abs(board2.height - 378) < 1.5, JSON.stringify(board2));

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
