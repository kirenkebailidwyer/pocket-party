// TV UI C "Two Rails" (2026-12-15): exact mock layout, super-translucent
// rails, left rail = leaderboard sorted by net worth with FLIP movement.
// Run: PORT=3000 npm start, then node tests/tv-ui-c-test.mjs
import { chromium } from "playwright";
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const BASE = "http://127.0.0.1:3100";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (body) => (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();

// API setup: TV room, god mode on (for tax moves), two players.
const SCREEN = crypto.randomUUID(), P1 = crypto.randomUUID(), P2 = crypto.randomUUID();
const created = await api({ action: "create", playerId: SCREEN, tv: true });
const code = created.room.code;
await api({ action: "join", code, name: "Kiren", playerId: P1 });
await api({ action: "join", code, name: "Sofia", playerId: P2 });
await api({ action: "act", code, playerId: SCREEN, command: { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, god: true, twoDice: false } });
await api({ action: "act", code, playerId: SCREEN, command: { type: "start" } });
await sleep(500);
const startRoom = (await api({ action: "poll", code, playerId: SCREEN })).room;
check("game started", startRoom.table.phase === "turn", startRoom.table.phase);

// Attach TV + phone in browser via saved ids (same keys the app uses).
const browser = await chromium.launch();
const errors = [];
const watch = (p) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); };
async function attach(page, id, tvMode = false) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(([c, i, t]) => {
    sessionStorage.setItem("pp-player", i);
    sessionStorage.setItem(`pp-room-${c}`, t ? "TV" : "Kiren");
    if (t) sessionStorage.setItem(`pp-tv-${c}`, "1");
  }, [code, id, tvMode]);
  await page.goto(`${BASE}/?room=${code}`, { waitUntil: "networkidle" });
}
const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
watch(tv);
await attach(tv, SCREEN, true);
await tv.locator('[data-testid="tv-c"]').waitFor({ timeout: 8000 }).catch(() => null);
check("TV C rails render", (await tv.locator('[data-testid="tv-c"]').count()) === 1,
  await tv.evaluate(() => document.body.innerText.slice(0, 200)));

async function measure(page) {
  return page.evaluate(() => {
    const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; };
    const cards = [...document.querySelectorAll(".tv-pcard")].map((el) => ({
      name: el.querySelector("strong")?.textContent, worth: Number(el.dataset.worth),
      top: Math.round(el.getBoundingClientRect().top),
    }));
    const bg = (sel) => getComputedStyle(document.querySelector(sel)).backgroundImage;
    return {
      left: r(".tv-rail-l"), right: r(".tv-rail-r"), board: r('[data-testid="board"]'),
      cards, leftBg: bg(".tv-rail-l"), rightBg: bg(".tv-rail-r"),
      feedHead: document.querySelector(".tv-feed-head")?.textContent,
      goal: document.querySelector(".tv-goal")?.textContent,
      room: document.querySelector(".tv-roomblock")?.innerText,
      turnTag: document.querySelector(".tv-go-tag")?.textContent,
    };
  });
}
await sleep(1200);
let m = await measure(tv);
console.log(JSON.stringify(m, null, 1));
check("720p left rail 23.5% (301px)", Math.abs(m.left.w - 301) <= 2, JSON.stringify(m.left));
check("720p right rail 19.5% (250px)", Math.abs(m.right.w - 250) <= 2, JSON.stringify(m.right));
check("720p board 662px (92% height)", Math.abs(m.board.w - 662) <= 3 && Math.abs(m.board.h - 662) <= 3, JSON.stringify(m.board));
check("board between rails, no overlap", m.board.x >= m.left.right - 1 && m.board.right <= m.right.x + 1, JSON.stringify(m));
check("rails super translucent (alpha <= .25)", /rgba\(20, 48, 31, 0\.22\)/.test(m.leftBg) && /rgba\(13, 36, 23, 0\.22\)/.test(m.rightBg), `${m.leftBg} | ${m.rightBg}`);
check("leaderboard sorted by net worth desc", m.cards.length === 2 && m.cards[0].worth >= m.cards[1].worth && m.cards[0].top < m.cards[1].top, JSON.stringify(m.cards));
check("feed heading exact", m.feedHead === "Latest on the board", m.feedHead);
check("goal line exact form", /^Round 1 · first to £3,000 net worth$/.test(m.goal ?? ""), m.goal);
check("room block exact form", (m.room ?? "").includes("Join on your phone") && (m.room ?? "").includes(`Room code ${code}`) && (m.room ?? "").replace(/\s+/g, " ").includes("Close room · Music ON · Sound ON"), m.room);
check("GO tag present", /’S GO$/.test(m.turnTag ?? ""), m.turnTag);
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tv-ui-c-720p.png" });

// Leaderboard swap: leader pays escalating tax (25 then 50) via godMove,
// other player passes a buy. Leader drops below -> order flips.
const leaderName = m.cards[0].name;
for (let step = 0; step < 12; step++) {
  const room = (await api({ action: "poll", code, playerId: SCREEN })).room;
  const t = room.table;
  if (t.phase === "buy") {
    const cur = t.seats[t.turn];
    await api({ action: "act", code, playerId: cur.id, command: { type: "pass" } });
  } else if (t.phase === "turn") {
    const cur = t.seats[t.turn];
    const space = cur.name === leaderName ? 10 : 1; // Tax vs Brixton (pass)
    await api({ action: "act", code, playerId: cur.id, command: { type: "godMove", space } });
  }
  await sleep(900);
  m = await measure(tv);
  if (m.cards[0].name !== leaderName) break;
}
check("leaderboard swapped after net-worth change", m.cards[0].name !== leaderName, JSON.stringify(m.cards));
check("still sorted desc after swap", m.cards[0].worth > m.cards[1].worth, JSON.stringify(m.cards));
await sleep(800);
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tv-ui-c-leaderboard-swap.png" });

// 1080p
await tv.setViewportSize({ width: 1920, height: 1080 });
await sleep(900);
m = await measure(tv);
console.log(JSON.stringify(m.board), JSON.stringify(m.left), JSON.stringify(m.right));
check("1080p board 994px", Math.abs(m.board.w - 994) <= 4, JSON.stringify(m.board));
check("1080p rails 451/374px", Math.abs(m.left.w - 451) <= 2 && Math.abs(m.right.w - 374) <= 2, `${m.left.w}/${m.right.w}`);
check("1080p no overlap", m.board.x >= m.left.right - 1 && m.board.right <= m.right.x + 1);
await tv.screenshot({ path: "/home/hatch/workspace/monoparty-tv-ui-c-1080p.png" });

// Phone controller spot-check unchanged
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(phone);
await attach(phone, P1);
await phone.locator('[data-testid="controller"]').waitFor({ timeout: 8000 }).catch(() => null);
check("phone controller still renders", (await phone.locator('[data-testid="controller"]').count()) === 1);
await phone.screenshot({ path: "/home/hatch/workspace/monoparty-tv-ui-c-phone.png" });
const realErrors = errors.filter((e) => !/vibrate/.test(e));
check("console clean", realErrors.length === 0, realErrors.join(" | "));
await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
