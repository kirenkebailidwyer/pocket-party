// Tax tile price clipping (Kiren 2026-12-15): on both Tax tiles
// (spaces 10 and 26) the price/amount at the top was cut off by the
// top of the tile. The price strip must sit fully inside the tile —
// top, bottom and sides — at iPhone width (390x844/684/660), 2 and
// 4 players, and the board stays exactly 378x378.
// Run: npm run build, PORT=3000 npm start, then
//   node tests/tax-tile-price-test.mjs [shot-prefix]
import { chromium } from "playwright";

const BASE = "http://127.0.0.1:3000";
const SHOT = process.argv[2] ?? "/home/hatch/workspace/monoparty-tax-tile-after";
const TAX_SPACES = [10, 26];
let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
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

async function makeGodGame(bots) {
  const id = crypto.randomUUID();
  const created = await api({ action: "create", name: "Kiren", playerId: id, bots });
  const code = created.room.code;
  await api({ action: "act", code, playerId: id, command: {
    type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500,
    sellToSurvive: false, partyChest: true, chestGames: undefined, chat: true, god: true,
  } });
  await api({ action: "act", code, playerId: id, command: { type: "start" } });
  return { id, code };
}

const browser = await chromium.launch();

async function openBoard(game, height) {
  const page = await browser.newPage({ viewport: { width: 390, height } });
  await page.addInitScript(({ id, roomCode }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${roomCode}`, "Kiren");
  }, { id: game.id, roomCode: game.code });
  await page.goto(`${BASE}?room=${game.code}`, { waitUntil: "networkidle" });
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  await sleep(600);
  return page;
}

const taxInfo = (page, index) => page.evaluate((idx) => {
  const el = document.querySelector(`[data-testid="space-${idx}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const box = (sel) => {
    const n = el.querySelector(sel);
    if (!n) return null;
    const b = n.getBoundingClientRect();
    const round = (v) => Math.round(v * 10) / 10;
    return {
      text: n.textContent,
      top: round(b.top - r.top),
      bottom: round(b.bottom - r.top),
      left: round(b.left - r.left),
      right: round(b.right - r.left),
      w: round(b.width),
      h: round(b.height),
    };
  };
  return {
    tileW: Math.round(r.width * 10) / 10,
    tileH: Math.round(r.height * 10) / 10,
    price: box(".price"),
    name: box(".spotname"),
    icon: box("svg"),
  };
}, index);

const boardBox = async (page) => {
  const b = await page.locator('[data-testid="board"]').boundingBox();
  return b ? { w: Math.round(b.width), h: Math.round(b.height) } : null;
};

async function checkGame(bots, players, shotBoard) {
  const game = await makeGodGame(bots);
  const page = await openBoard(game, 844);
  for (const height of [844, 684, 660]) {
    await page.setViewportSize({ width: 390, height });
    await sleep(400);
    const b = await boardBox(page);
    check(`board 378x378 at 390x${height} (${players} players)`, b?.w === 378 && b?.h === 378, JSON.stringify(b));
    for (const index of TAX_SPACES) {
      const t = await taxInfo(page, index);
      console.log(`  tax space ${index} @390x${height} ${players}p:`, JSON.stringify(t));
      check(
        `tax space ${index} price fully inside tile at 390x${height} (${players} players)`,
        !!t?.price && t.price.top >= 0 && t.price.bottom <= t.tileH && t.price.left >= 0 && t.price.right <= t.tileW,
        JSON.stringify(t),
      );
      check(
        `tax space ${index} name fully inside tile at 390x${height} (${players} players)`,
        !!t?.name && t.name.top >= 0 && t.name.bottom <= t.tileH,
        JSON.stringify(t?.name),
      );
      check(
        `tax space ${index} icon fully inside tile at 390x${height} (${players} players)`,
        !!t?.icon && t.icon.top >= 0 && t.icon.bottom <= t.tileH && t.icon.left >= 0 && t.icon.right <= t.tileW,
        JSON.stringify(t?.icon),
      );
    }
    if (height === 844) {
      await page.screenshot({ path: `${SHOT}-${players}p-390x844.png` });
      if (shotBoard) await page.locator('[data-testid="board"]').screenshot({ path: `${SHOT}-board.png` });
    }
  }
  await page.close();
}

await checkGame(1, 2, true);
await checkGame(3, 4, false);

await browser.close();
console.log(`\ntax-tile-price: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
