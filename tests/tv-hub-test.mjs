// TV Game Hub test (Job 1 of the overnight TV batch).
// Run: PORT=3000 npm start, then
//   node --experimental-strip-types tests/tv-hub-test.mjs
// Drives a god-mode TV game to "over" twice (1280x720 and 1920x1080)
// and proves, with zero page/console errors:
//  - the TV plays the Hub: sticker -> AWARDS -> GRAPH -> FULL TIME
//    (same order as the phone), step pills 1 Awards / 2 Graph / 3 Full time
//  - the Hub panel is a centred rectangle, wider than tall, with the
//    3px gold border — and NOTHING scrolls at either viewport
//  - the full-time stage fits on one page: banner, graph, mini-awards,
//    standings, 8 stat tiles and the actions are all visible
//  - Play again works (1280 run) and Home works (1920 run)
//  - the TV sticker keeps its white frame
// Game driving follows tests/winning-screen-test.mjs (god mode, Sofia
// forfeits at lap >= 2 so Kiren wins).
import { chromium } from "playwright";
import { emptyTable, addSeat, SPACES, cardTargets } from "../src/shared/board.ts";

const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
function watch(page) {
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (msg.text().includes("navigator.vibrate")) return;
    errors.push(`console: ${msg.text()}`);
  });
}

const TARGETS = [28, 30, 10, 22, 8, 27, 16, 25, 26, 19, 12, 11, 4, 3];
async function driveToOver({ code, drivers, forfeitId, minLap, maxIter = 1500 }) {
  let targetIdx = 0;
  let botTurns = 0;
  let lastBotKey = "";
  let over = false;
  let lastSig = "";
  let sigCount = 0;
  for (let i = 0; i < maxIter && !over; i++) {
    const { room } = await api({ action: "poll", code, playerId: drivers[0] });
    const t = room?.table;
    if (!t) break;
    if (t.phase === "over") { over = true; break; }
    const sig = `${t.phase}|${t.turn}|${t.lap}|${t.log[0] ?? ""}`;
    if (sig === lastSig) {
      sigCount++;
      if (sigCount === 60) console.log(`  STALL? still ${sig} after ~30s`);
    } else { lastSig = sig; sigCount = 0; }
    if (t.lap >= minLap && forfeitId) {
      await api({ action: "act", code, playerId: forfeitId, command: { type: "forfeit" } }).catch(() => {});
      await sleep(1000);
      const after = (await api({ action: "poll", code, playerId: drivers[0] })).room;
      if (after?.table?.phase === "over") { over = true; break; }
    }
    const cur = t.seats[t.turn];
    if (!cur) { await sleep(200); continue; }
    if (t.phase === "auction" && t.auction) {
      const involved = drivers.find((id) => id === t.auction.landerId || id === t.auction.partnerId);
      if (involved) {
        await api({ action: "act", code, playerId: involved, command: { type: "auctionPass" } }).catch(() => {});
        await sleep(200);
        continue;
      }
    }
    if (t.pendingTravel) { await sleep(200); continue; }
    try {
      const isBot = cur.bot === true;
      if (isBot) {
        const botKey = `${t.turn}:${t.rolls}`;
        if (botKey !== lastBotKey) { lastBotKey = botKey; botTurns++; }
        if (t.phase === "turn" && botTurns % 3 === 0) {
          const myProps = (t.lots || []).map((l, j) => ({ l, j })).filter(({ l }) => l && l.owner === drivers[0]).map(({ j }) => j);
          if (myProps.length) {
            await api({ action: "act", code, playerId: drivers[0], command: { type: "godMove", space: myProps[myProps.length - 1] } }).catch(() => {});
          }
        }
      } else if (drivers.includes(cur.id)) {
        if (t.phase === "turn") {
          if (cur.justJailed && cur.jail > 0) {
            await api({ action: "act", code, playerId: cur.id, command: cur.cash >= 150 ? { type: "jailPay" } : { type: "jailStay" } });
          } else if (cur.jail > 0) {
            // Sitting out Walkies; wait for the server to pass the turn.
          } else if (targetIdx % 2 === 1) {
            targetIdx++;
            await api({ action: "act", code, playerId: cur.id, command: { type: "roll" } }).catch(() => {});
          } else {
            const target = TARGETS[targetIdx % TARGETS.length]; targetIdx++;
            await api({ action: "act", code, playerId: cur.id, command: { type: "godMove", space: target } });
          }
        } else if (t.phase === "buy") {
          const space = SPACES[cur.pos];
          const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 99999;
          await api({ action: "act", code, playerId: cur.id, command: cur.cash - price >= 100 ? { type: "buy" } : { type: "pass" } });
        } else if (t.phase === "card") {
          const ok = await api({ action: "act", code, playerId: cur.id, command: { type: "cardPass" } }).catch(() => null);
          if (!ok) {
            const targets = cardTargets(t);
            if (targets.length) await api({ action: "act", code, playerId: cur.id, command: { type: "cardPick", space: targets[0] } }).catch(() => {});
            else await api({ action: "act", code, playerId: cur.id, command: { type: "cardConfirm" } }).catch(() => {});
          }
        } else if (t.phase === "auction") {
          await api({ action: "act", code, playerId: cur.id, command: { type: "auctionPass" } }).catch(() => {});
        } else if (t.phase === "debt") {
          const owned = (t.lots || []).map((lot, idx) => ({ lot, idx })).filter(({ lot }) => lot.owner === cur.id).map(({ idx }) => idx)
            .sort((a, b) => (SPACES[a]?.price ?? 0) - (SPACES[b]?.price ?? 0));
          if (owned.length) await api({ action: "act", code, playerId: cur.id, command: { type: "sell", space: owned[0] } }).catch(() => {});
        }
      }
    } catch (err) { console.log("  driver act error:", err instanceof Error ? err.message : String(err)); }
    await sleep(200);
  }
  return over;
}

async function measurePanel(page) {
  return page.evaluate(() => {
    const hub = document.querySelector(".hub");
    const stage = document.querySelector(".stage");
    if (!hub) return null;
    const r = hub.getBoundingClientRect();
    const cs = getComputedStyle(hub);
    return {
      vw: window.innerWidth, vh: window.innerHeight,
      left: Math.round(r.left), top: Math.round(r.top),
      width: Math.round(r.width), height: Math.round(r.height),
      right: Math.round(r.right), bottom: Math.round(r.bottom),
      borderWidth: cs.borderWidth, borderColor: cs.borderColor,
      borderRadius: cs.borderRadius,
      hubScroll: hub.scrollHeight - hub.clientHeight,
      docScrollY: document.documentElement.scrollHeight - window.innerHeight,
      docScrollX: document.documentElement.scrollWidth - window.innerWidth,
      stageScrollY: stage ? stage.scrollHeight - stage.clientHeight : -1,
      stageScrollX: stage ? stage.scrollWidth - stage.clientWidth : -1,
      bodyScrollY: document.body.scrollHeight - window.innerHeight,
    };
  });
}

async function visibleInViewport(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    return {
      found: true,
      top: Math.round(r.top), bottom: Math.round(r.bottom),
      left: Math.round(r.left), right: Math.round(r.right),
      fits: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth,
    };
  }, selector);
}

async function runViewport({ width, height, tag, endAction }) {
  const SCREEN = crypto.randomUUID();
  const KIREN = crypto.randomUUID();
  const SOFIA = crypto.randomUUID();
  const created = await api({ action: "create", playerId: SCREEN, tv: true });
  const code = created.room.code;
  await api({ action: "join", code, playerId: KIREN, name: "Kiren" });
  await api({ action: "join", code, playerId: SOFIA, name: "Sofia" });
  await api({ action: "act", code, playerId: SCREEN, command: {
    type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500,
    sellToSurvive: false, partyChest: false, chestInstead: "fortune",
    chestGames: [], chat: true, god: true,
  } });
  await api({ action: "act", code, playerId: SCREEN, command: { type: "start" } });
  const tv = await browser.newPage({ viewport: { width, height } });
  watch(tv);
  await tv.goto(BASE, { waitUntil: "networkidle" });
  await tv.evaluate(({ code, playerId }) => {
    sessionStorage.setItem("pp-player", playerId);
    sessionStorage.setItem(`pp-tv-${code}`, "1");
    sessionStorage.setItem(`pp-room-${code}`, "TV");
  }, { code, playerId: SCREEN });
  await tv.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
  await tv.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  const drive = driveToOver({ code, drivers: [KIREN, SOFIA], forfeitId: SOFIA, minLap: 2 });

  // --- Sticker ---
  await tv.locator('[data-testid="sticker-stage"]').waitFor({ timeout: 120000 });
  await sleep(1200);
  const stickerText = (await tv.locator('[data-testid="sticker-stage"]').textContent()) ?? "";
  check(`[${tag}] sticker stage appears and names the winner`, stickerText.includes("Kiren wins the game!"), stickerText.slice(0, 120));
  const imgSrc = await tv.locator('[data-testid="sticker-img"]').getAttribute("src");
  check(`[${tag}] winner sticker shown`, imgSrc?.includes("sticker-winner.png"), imgSrc ?? "");
  const tvFrameBg = await tv.locator(".hub-sticker-frame").evaluate((el) => getComputedStyle(el).backgroundColor);
  check(`[${tag}] TV sticker frame is still white (untouched)`, tvFrameBg === "rgb(255, 255, 255)", tvFrameBg);
  check(`[${tag}] sticker says "Next, the Game Hub" (no early actions)`, stickerText.includes("Next, the Game Hub"));
  let m = await measurePanel(tv);
  check(`[${tag}] sticker: panel is a centred rectangle wider than tall`, Boolean(m && m.width > m.height && Math.abs(m.left - (m.vw - m.width) / 2) <= 2), JSON.stringify(m));
  check(`[${tag}] sticker: panel has the 3px gold border`, Boolean(m && m.borderWidth === "3px" && m.borderColor === "rgba(255, 215, 94, 0.35)"), JSON.stringify(m));
  check(`[${tag}] sticker: nothing scrolls`, Boolean(m && m.hubScroll <= 1 && m.docScrollY <= 1 && m.docScrollX <= 1 && m.stageScrollY <= 1 && m.stageScrollX <= 1), JSON.stringify(m));
  await tv.screenshot({ path: `${OUT}/tv-hub-sticker-${tag}.png` });

  // --- Awards (step 1) ---
  await tv.locator('[data-testid="hub-awards"]').waitFor({ timeout: 30000 });
  check(`[${tag}] awards stage comes FIRST after the sticker (new order)`, (await tv.locator('[data-testid="hub-graph"]').count()) === 0);
  const stepsAwards = (await tv.locator(".hub-steps").textContent()) ?? "";
  check(`[${tag}] step pills read 1 · Awards, 2 · Graph, 3 · Full time`, stepsAwards.includes("1 · Awards") && stepsAwards.includes("2 · Graph") && stepsAwards.includes("3 · Full time"), stepsAwards);
  check(`[${tag}] awards pill is the active step`, (await tv.locator(".hub-steps span").first().evaluate((el) => el.className)) === "on");
  m = await measurePanel(tv);
  check(`[${tag}] awards: panel still a centred rectangle wider than tall`, Boolean(m && m.width > m.height && Math.abs(m.left - (m.vw - m.width) / 2) <= 2), JSON.stringify(m));
  check(`[${tag}] awards: nothing scrolls`, Boolean(m && m.hubScroll <= 1 && m.docScrollY <= 1 && m.stageScrollY <= 1), JSON.stringify(m));
  await tv.locator('[data-testid="award-stamp"]').first().waitFor({ timeout: 10000 });
  await tv.screenshot({ path: `${OUT}/tv-hub-awards${tag === "1280" ? "" : "-1920"}.png` });
  await sleep(600);
  check(`[${tag}] award stamp slams in with a winner + score`, ((await tv.locator('[data-testid="award-stamp"]').first().textContent()) ?? "").length > 1);
  const awardIds = await tv.locator('[data-testid="award-card"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-award")));
  check(`[${tag}] 3 award cards dealt, no repeats`, awardIds.length === 3 && new Set(awardIds).size === 3, awardIds.join(","));

  // --- Graph (step 2) ---
  await tv.locator('[data-testid="hub-graph"]').waitFor({ timeout: 30000 });
  await sleep(3200);
  check(`[${tag}] graph stage appears SECOND, after the awards`, true);
  check(`[${tag}] graph draws one line per player`, (await tv.locator('[data-testid="hub-graph-svg"] polyline').count()) === 2);
  check(`[${tag}] graph pill is the active step`, (await tv.locator(".hub-steps span").nth(1).evaluate((el) => el.className)) === "on");
  m = await measurePanel(tv);
  check(`[${tag}] graph: panel still a centred rectangle wider than tall`, Boolean(m && m.width > m.height && Math.abs(m.left - (m.vw - m.width) / 2) <= 2), JSON.stringify(m));
  check(`[${tag}] graph: nothing scrolls`, Boolean(m && m.hubScroll <= 1 && m.docScrollY <= 1 && m.stageScrollY <= 1), JSON.stringify(m));
  await tv.screenshot({ path: `${OUT}/tv-hub-graph${tag === "1280" ? "" : "-1920"}.png` });

  // --- Full time (step 3) ---
  await tv.locator('[data-testid="hub-fulltime"]').waitFor({ timeout: 30000 });
  await sleep(500);
  check(`[${tag}] full-time stage appears`, true);
  check(`[${tag}] full-time pill is the active step`, (await tv.locator(".hub-steps span").nth(2).evaluate((el) => el.className)) === "on");
  check(`[${tag}] winner banner names Kiren`, ((await tv.locator('[data-testid="winner-banner"]').textContent()) ?? "").includes("Kiren wins!"));
  check(`[${tag}] full-time graph present`, (await tv.locator('[data-testid="hub-fulltime"] [data-testid="hub-graph-svg"]').count()) === 1);
  check(`[${tag}] tonight's awards listed (3)`, (await tv.locator('[data-testid="hub-fulltime"] .hub-mini-award').count()) === 3);
  check(`[${tag}] final standings list both players`, (await tv.locator('[data-testid="standings"] .hub-srow').count()) === 2);
  check(`[${tag}] 8 game-stat tiles`, (await tv.locator('[data-testid="game-stats"] .hub-stat-tile').count()) === 8, `tiles=${await tv.locator('[data-testid="game-stats"] .hub-stat-tile').count()}`);
  m = await measurePanel(tv);
  console.log(`  [${tag}] full-time panel:`, JSON.stringify(m));
  check(`[${tag}] full-time: panel is a centred rectangle wider than tall`, Boolean(m && m.width > m.height && Math.abs(m.left - (m.vw - m.width) / 2) <= 2), JSON.stringify(m));
  check(`[${tag}] full-time: nothing scrolls (no vertical scrollbar)`, Boolean(m && m.hubScroll <= 1 && m.docScrollY <= 1 && m.docScrollX <= 1 && m.stageScrollY <= 1 && m.stageScrollX <= 1 && m.bodyScrollY <= 1), JSON.stringify(m));
  // Every full-time section must be visible on the one page.
  for (const [label, sel] of [
    ["banner", '[data-testid="winner-banner"]'],
    ["graph", '[data-testid="hub-fulltime"] [data-testid="hub-graph-svg"]'],
    ["mini-awards", '[data-testid="hub-fulltime"] .hub-mini-awards'],
    ["standings", '[data-testid="standings"]'],
    ["stat tiles", '[data-testid="game-stats"]'],
    ["actions", '[data-testid="hub-fulltime"] .hub-final-actions'],
  ]) {
    const v = await visibleInViewport(tv, sel);
    check(`[${tag}] full-time ${label} fits on one page`, Boolean(v.found && v.fits), JSON.stringify(v));
  }
  // The actions must not overlap any section (a flex column with
  // margin-top: auto can paint the buttons over the content when the
  // grid is a few px too tall — rects inside the viewport would not
  // catch that), and the full-time stage must not overflow its box.
  const noOverlap = await tv.evaluate(() => {
    const actions = document.querySelector('[data-testid="hub-fulltime"] .hub-final-actions')?.getBoundingClientRect();
    const stage = document.querySelector('[data-testid="hub-fulltime"]');
    if (!actions || !stage) return { ok: false, why: "missing" };
    const sections = [...document.querySelectorAll('[data-testid="hub-fulltime"] .hub-full-grid > div')];
    const worst = Math.max(...sections.map((el) => el.getBoundingClientRect().bottom));
    return {
      ok: actions.top >= worst - 1 && stage.scrollHeight <= stage.clientHeight + 1,
      actionsTop: Math.round(actions.top), worstSectionBottom: Math.round(worst),
      stageScroll: stage.scrollHeight - stage.clientHeight,
    };
  });
  check(`[${tag}] full-time actions do not overlap any section`, Boolean(noOverlap.ok), JSON.stringify(noOverlap));
  await tv.screenshot({ path: `${OUT}/tv-hub-fulltime${tag === "1280" ? "" : "-1920"}.png` });
  await drive;

  if (endAction === "again") {
    await tv.locator('[data-testid="hub-fulltime"] [data-testid="play-again"]').click();
    await tv.locator('[data-testid="hub-fulltime"]').waitFor({ state: "detached", timeout: 15000 });
    await tv.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
    check(`[${tag}] Play again starts a fresh game (board back, Hub gone)`, (await tv.locator('[data-testid="tv-turn"]').count()) >= 1);
  } else {
    const homeBtn = tv.locator('[data-testid="hub-fulltime"] .hub-btn-ghost', { hasText: "Home" });
    await homeBtn.click();
    await tv.locator('[data-testid="menu-tv"]').waitFor({ timeout: 8000 });
    check(`[${tag}] Home from full time returns to the menu`, true);
  }
  await tv.close();
}

const browser = await chromium.launch();
await runViewport({ width: 1280, height: 720, tag: "1280", endAction: "again" });
await runViewport({ width: 1920, height: 1080, tag: "1920", endAction: "home" });
await browser.close();
check("zero page/console errors across both TV runs", errors.length === 0, errors.slice(0, 5).join(" | "));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
