// Job 2 (TV board look) verification: TV host board over the new wide scene
// at 1280x720 and 1920x1080, mid-game, plus background-image checks on TV vs phone.
// Run: PORT=3000 npm start, then node tests/tv-board-look-shot.mjs
const { chromium } = await import("playwright");
const BASE = "http://127.0.0.1:3000";
const OUT = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let passed = 0, failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const browser = await chromium.launch();

async function driveGame(tv, phones, shotName) {
  // TV: menu -> TV Mode -> create room.
  await tv.goto(BASE, { waitUntil: "networkidle" });
  await tv.locator('[data-testid="menu-tv"]').click();
  await tv.locator('[data-testid="create-tv"]').click();
  await tv.locator('[data-testid="room-code"]').waitFor({ timeout: 5000 });
  const code = ((await tv.locator('[data-testid="room-code"]').textContent()) ?? "").trim();

  async function joinPhone(page, name) {
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.locator('[data-testid="menu-join"]').click();
    await page.locator('[data-testid="player-name"]').fill(name);
    await page.locator('[data-testid="join-code"]').fill(code);
    await page.locator('[data-testid="join-go"]').click();
    await page.locator('[data-testid="player-list"]').waitFor({ timeout: 5000 });
  }
  for (let i = 0; i < phones.length; i += 1) await joinPhone(phones[i], ["Kiren", "Sofia"][i]);
  await tv.locator('[data-testid="start-game"]').click();
  await phones[0].locator('[data-testid="controller"]').waitFor({ timeout: 8000 });

  // Roll a few times so the game is mid-game (tokens moved, dice shown).
  async function rollFromPhone() {
    for (const page of phones) {
      const roll = page.locator('[data-testid="roll"]:not([disabled])');
      if (await roll.count()) { await roll.first().click(); return true; }
    }
    return false;
  }
  let rolls = 0;
  for (let round = 0; round < 20 && rolls < 3; round += 1) {
    if (await rollFromPhone()) { rolls += 1; await sleep(3500); }
    else await sleep(500);
    // buy/pass if a deed sheet is up, so play continues
    for (const page of phones) {
      if (await page.locator('[data-testid="deed-sheet"]').count()) {
        const buy = page.locator('[data-testid="buy"]');
        if (await buy.count()) { await buy.first().click(); await sleep(800); }
        else { await page.locator('[data-testid="pass"]').first().click(); await sleep(800); }
        break;
      }
    }
  }
  check(`${shotName}: rolled ${rolls} times (mid-game)`, rolls >= 2, `rolls=${rolls}`);
  await sleep(600);
  await tv.screenshot({ path: `${OUT}/${shotName}` });
  console.log("shot:", shotName);
  return { code, rolls };
}

const watch = (page) => {
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  // navigator.vibrate is blocked pre-tap in headless Chromium — known noise,
  // filtered out by board-378-test.mjs too; not an app error.
  page.on("console", (msg) => { if (msg.type() === "error" && !msg.text().includes("navigator.vibrate")) errors.push(`console: ${msg.text()}`); });
};

// --- 1280x720 TV ---
{
  const tv = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const p1 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const p2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(tv); watch(p1); watch(p2);
  await driveGame(tv, [p1, p2], "tv-board-wide.png");
  // Background check on the TV host.
  const bg = await tv.evaluate(() => {
    const el = document.querySelector(".table-bg");
    if (!el) return "no .table-bg";
    const cs = getComputedStyle(el);
    return `${cs.backgroundImage} | z-index=${cs.zIndex} | position=${cs.position}`;
  });
  check("[1280] TV .table-bg uses tv-board-background.jpg", bg.includes("tv-board-background.jpg"), bg);
  // Board sits above the background: element at board centre is not .table-bg.
  const boardOk = await tv.evaluate(() => {
    const board = document.querySelector('[data-testid="board"]');
    if (!board) return "no board";
    const r = board.getBoundingClientRect();
    const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return el ? `${el.tagName}.${el.className}` : "null";
  });
  check("[1280] board centre is covered by board content, not the background", !boardOk.includes("table-bg"), boardOk);
  // Die visible on TV after rolls (animation surface present).
  check("[1280] die visible on TV host", (await tv.locator('[data-testid="die"]').count()) >= 1);
  await tv.close(); await p1.close(); await p2.close();
}

// --- 1920x1080 TV ---
{
  const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const p1 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const p2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(tv); watch(p1); watch(p2);
  await driveGame(tv, [p1, p2], "tv-board-wide-1920.png");
  const bg = await tv.evaluate(() => {
    const el = document.querySelector(".table-bg");
    return el ? getComputedStyle(el).backgroundImage : "no .table-bg";
  });
  check("[1920] TV .table-bg uses tv-board-background.jpg", bg.includes("tv-board-background.jpg"), bg);
  check("[1920] die visible on TV host", (await tv.locator('[data-testid="die"]').count()) >= 1);
  await tv.close(); await p1.close(); await p2.close();
}

// --- Phone board background untouched (real non-TV room, API-created) ---
{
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
  const host = crypto.randomUUID();
  const created = await api({ action: "create", playerId: host, name: "Kiren" });
  const code = created.room.code;
  await api({ action: "join", code, name: "Kiren", playerId: host });
  await api({ action: "join", code, name: "Rita", playerId: crypto.randomUUID() });
  await api({ action: "act", code, playerId: host, command: { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: false, chestInstead: "fortune", chestGames: [], chat: true } });
  await api({ action: "act", code, playerId: host, command: { type: "start" } });
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(phone);
  await phone.addInitScript(({ id, roomCode, playerName }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${roomCode}`, playerName);
  }, { id: host, roomCode: code, playerName: "Kiren" });
  await phone.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
  await phone.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  const bg = await phone.evaluate(() => {
    const el = document.querySelector(".table-bg");
    return el ? getComputedStyle(el).backgroundImage : "no .table-bg";
  });
  check("phone board .table-bg still board-park-integrated.webp", bg.includes("board-park-integrated.webp") && !bg.includes("tv-board-background"), bg);
  check("phone page has no data-tv flag", await phone.evaluate(() => !document.body.dataset.tv));
  await phone.close();
}

check("zero page/console errors across TV board-look runs", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(`\ntotal: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
