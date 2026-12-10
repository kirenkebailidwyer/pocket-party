// Single-player settings + chat tests.
// Server part (no browser): node --experimental-strip-types tests/single-player-settings-test.mjs
// UI part (needs the built server on :3000): node tests/single-player-settings-test.mjs --ui
// Run both with: node --experimental-strip-types tests/single-player-settings-test.mjs --ui
import { emptyTable, addSeat, addBots, apply } from "../src/shared/board.ts";
import { ACTIVE_IDS } from "../src/shared/party.ts";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const rng = () => 0.5;
let clock = Date.now();
function tick(ms = 3000) { clock += ms; return clock; }

function fullSettings(overrides = {}) {
  return {
    type: "settings",
    goal: 3000, rounds: 30, rentInJail: true, floor: -500,
    sellToSurvive: false, partyChest: true, chestInstead: "fortune",
    chestGames: [...ACTIVE_IDS],
    chat: true, god: false, twoDice: false,
    ...overrides,
  };
}

// A single-player table: host + bots, still in the lobby (the state the
// new Home flow lands on — previously the game auto-started here).
function makeSingleTable(botCount = 1) {
  const now = Date.now();
  const t = emptyTable("host1", "Kiren", now);
  addBots(t, botCount, now);
  return t;
}

function throwsWith(fn, message) {
  try { fn(); return false; }
  catch (err) { return err instanceof Error && err.message === message; }
}

// --- 1. Defaults: chat is on, standard table ---
{
  const t = makeSingleTable(2);
  check("single-player table starts in the lobby", t.phase === "lobby", `phase=${t.phase}`);
  check("single-player table has host + 2 bot seats", t.seats.length === 3 && t.seats.filter((s) => s.bot).length === 2, `seats=${t.seats.length} bots=${t.seats.filter((s) => s.bot).length}`);
  check("host is the creator", t.hostId === "host1");
  check("chat defaults to on", t.settings.chat === true, `chat=${t.settings.chat}`);
  check("goal defaults to 3000", t.settings.goal === 3000, `goal=${t.settings.goal}`);
  check("rounds default to 30", t.settings.rounds === 30, `rounds=${t.settings.rounds}`);
  check("two dice default to off", t.settings.twoDice === false, `twoDice=${t.settings.twoDice}`);
  check("party chest defaults to on with all games", t.settings.partyChest === true && t.settings.chestGames.length === ACTIVE_IDS.length, `games=${t.settings.chestGames?.length}`);
  check("overdraft floor defaults to -500", t.settings.floor === -500, `floor=${t.settings.floor}`);
}

// --- 2. Host settings in the lobby change chat, goal, two dice, chest games ---
{
  const t = makeSingleTable(1);
  apply(t, "host1", fullSettings({ chat: false, goal: 5000, twoDice: true, chestGames: ["count", "change"] }), tick(), rng);
  check("host can turn chat off in the lobby", t.settings.chat === false, `chat=${t.settings.chat}`);
  check("host can change the goal in the lobby", t.settings.goal === 5000, `goal=${t.settings.goal}`);
  check("host can turn two dice on in the lobby", t.settings.twoDice === true, `twoDice=${t.settings.twoDice}`);
  check("host can trim the chest games in the lobby", t.settings.chestGames.join(",") === "count,change", `games=${t.settings.chestGames.join(",")}`);
  apply(t, "host1", fullSettings({ chat: true, goal: 5000, twoDice: true, chestGames: ["count", "change"] }), tick(), rng);
  check("host can turn chat back on in the lobby", t.settings.chat === true, `chat=${t.settings.chat}`);
}

// --- 3. Settings after start are rejected; non-host settings are rejected ---
{
  const t = makeSingleTable(1);
  addSeat(t, "rita", "Rita", tick());
  check(
    "non-host settings in the lobby are rejected",
    throwsWith(() => apply(t, "rita", fullSettings({ chat: false }), tick(), rng), "Only the host sets the table."),
  );
  apply(t, "host1", { type: "start" }, tick(), rng);
  check("start moves a single-player table out of the lobby", t.phase === "turn", `phase=${t.phase}`);
  check(
    "settings after start are rejected",
    throwsWith(() => apply(t, "host1", fullSettings({ chat: false }), tick(), rng), "The game already started."),
  );
  check(
    "start twice is rejected",
    throwsWith(() => apply(t, "host1", { type: "start" }, tick(), rng), "The game already started."),
  );
}

// --- 4. Chat: off rejects, on stores, throttle + cap hold ---
{
  // Chat off: set it in the lobby, start, then chat must fail.
  const off = makeSingleTable(1);
  apply(off, "host1", fullSettings({ chat: false }), tick(), rng);
  apply(off, "host1", { type: "start" }, tick(), rng);
  check(
    "chat with chat off throws 'Chat is off for this table.'",
    throwsWith(() => apply(off, "host1", { type: "chat", text: "hello" }, tick(), rng), "Chat is off for this table."),
  );
  check("no message stored when chat is off", (off.chat ?? []).length === 0);

  // Chat on: message lands, throttle blocks a second within 2s, cap is 50.
  const on = makeSingleTable(1);
  apply(on, "host1", { type: "start" }, tick(), rng);
  check(
    "chat in the lobby throws 'The game hasn't started.'",
    (() => {
      const lobby = makeSingleTable(1);
      return throwsWith(() => apply(lobby, "host1", { type: "chat", text: "hi" }, tick(), rng), "The game hasn't started.");
    })(),
  );
  apply(on, "host1", { type: "chat", text: "  hello   there  " }, tick(), rng);
  check("chat message is stored trimmed", on.chat?.length === 1 && on.chat[0].text === "hello there", JSON.stringify(on.chat));
  check(
    "second chat within 2s is throttled",
    throwsWith(() => apply(on, "host1", { type: "chat", text: "again" }, clock + 500, rng), "Wait a moment."),
  );
  check(
    "empty chat is rejected",
    throwsWith(() => apply(on, "host1", { type: "chat", text: "   " }, tick(), rng), "Write something first."),
  );
  for (let i = 0; i < 55; i++) apply(on, "host1", { type: "chat", text: `msg ${i}` }, tick(), rng);
  check("chat history caps at 50 messages", on.chat?.length === 50, `len=${on.chat?.length}`);
  check("chat cap keeps the newest messages", on.chat?.at(-1)?.text === "msg 54", `last=${on.chat?.at(-1)?.text}`);
}

// --- 5. Bots never chat: botCommand only returns play commands ---
{
  const here = path.dirname(fileURLToPath(import.meta.url));
  const source = readFileSync(path.join(here, "..", "src", "shared", "board.ts"), "utf8");
  const start = source.indexOf("function botCommand(");
  const end = source.indexOf("\n}\n", start);
  const body = source.slice(start, end);
  check("botCommand source found", start > 0 && end > start);
  check("botCommand never returns a chat command", !body.includes("chat"), body.match(/chat/g)?.join(",") ?? "");
  check("botCommand never returns a react command", !body.includes("react"), body.match(/react/g)?.join(",") ?? "");
}

console.log(`\nserver: ${passed} passed, ${failed} failed`);

// ---------- UI part: single-player lobby, chat toggle, chat on the board ----------
if (process.argv.includes("--ui")) {
  const { chromium } = await import("playwright");
  const BASE = "http://127.0.0.1:3000";
  const SHOTS = "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const browser = await chromium.launch();
  const errors = [];
  const isOn = async (page, testid) => (await page.locator(`[data-testid="${testid}"]`).getAttribute("class"))?.includes("is-on") === true;

  async function newPage() {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => { if (msg.type() === "error") errors.push(`console: ${msg.text()}`); });
    return { context, page };
  }

  // Wait until the human's Roll button shows (bots and announcements can delay it).
  async function waitForRoll(page) {
    for (let i = 0; i < 120; i++) {
      if (await page.locator('[data-testid="roll"]').count()) return true;
      await sleep(500);
    }
    return false;
  }

  // --- A. Single player, chat on, non-default settings ---
  {
    const { context, page } = await newPage();
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.locator('[data-testid="menu-single"]').click();
    await page.locator('[data-testid="player-name"]').fill("Tester");
    await page.locator('[data-testid="play-bots"]').click();
    await page.locator('[data-testid="table-setup"]').waitFor({ timeout: 5000 });
    check("single player lands on the lobby, not straight into the game", await page.locator('[data-testid="table-setup"]').isVisible());
    check("lobby shows the room code", (await page.locator('[data-testid="room-code"]').textContent() ?? "").length === 4);
    check("no roll button while in the lobby", (await page.locator('[data-testid="roll"]').count()) === 0);
    check("single-player lobby lists the bot seat", (await page.locator('[data-testid="player-list"]').textContent() ?? "").includes("Bot"));
    check("chat defaults to On in the single-player lobby", await isOn(page, "chat-on"));
    await page.locator('[data-testid="chat-off"]').click();
    await sleep(400);
    check("chat toggle flips to Off", await isOn(page, "chat-off"));
    await page.locator('[data-testid="chat-on"]').click();
    await sleep(400);
    check("chat toggle flips back to On", await isOn(page, "chat-on"));
    await page.locator('[data-testid="goal-5000"]').click();
    await page.locator('[data-testid="two-dice-on"]').click();
    await sleep(400);
    check("goal 5000 sticks in the lobby", await isOn(page, "goal-5000"));
    check("two dice On sticks in the lobby", await isOn(page, "two-dice-on"));
    await page.screenshot({ path: `${SHOTS}/single-player-lobby.png` });
    await page.locator('[data-testid="start-game"]').click();
    const rolled = await waitForRoll(page);
    check("board appears after Start (roll button on the human turn)", rolled);
    if (rolled) {
      check("goal 5000 shows on the board HUD", (await page.locator(".hud").textContent() ?? "").includes("5,000") || (await page.locator(".hud").textContent() ?? "").includes("5000"));
      check("chat bar is present on the board with chat on", await page.locator('[data-testid="chat-bar"]').isVisible());
      await page.locator('[data-testid="chat-bar"]').click();
      await page.locator('[data-testid="chat-input"]').fill("hello");
      await page.locator('[data-testid="chat-send"]').click();
      let seen = false;
      for (let i = 0; i < 20; i++) {
        if ((await page.locator('[data-testid="chat-list"]').textContent() ?? "").includes("hello")) { seen = true; break; }
        await sleep(500);
      }
      check("sent chat message appears in the chat list", seen);
      await page.screenshot({ path: `${SHOTS}/single-player-chat.png` });
      await page.locator('[data-testid="chat-sheet-close"]').click();
      await page.screenshot({ path: `${SHOTS}/single-player-board.png` });
    }
    await context.close();
  }

  // --- B. Single player, chat off in the lobby: no chat bar on the board ---
  {
    const { context, page } = await newPage();
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.locator('[data-testid="menu-single"]').click();
    await page.locator('[data-testid="player-name"]').fill("Tester");
    await page.locator('[data-testid="play-bots"]').click();
    await page.locator('[data-testid="table-setup"]').waitFor({ timeout: 5000 });
    await page.locator('[data-testid="chat-off"]').click();
    await sleep(400);
    check("chat-off run: chat is Off in the lobby", await isOn(page, "chat-off"));
    await page.screenshot({ path: `${SHOTS}/single-player-lobby-chat-off.png` });
    await page.locator('[data-testid="start-game"]').click();
    const rolled = await waitForRoll(page);
    check("chat-off run: board appears after Start", rolled);
    if (rolled) check("chat-off run: no chat bar on the board", (await page.locator('[data-testid="chat-bar"]').count()) === 0);
    await context.close();
  }

  // --- C. Regression guards: multiplayer lobby + TV host lobby unchanged ---
  {
    const { context, page } = await newPage();
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.locator('[data-testid="menu-create"]').click();
    await page.locator('[data-testid="player-name"]').fill("Tester");
    await page.locator('[data-testid="create-game"]').click();
    await page.locator('[data-testid="table-setup"]').waitFor({ timeout: 5000 });
    check("multiplayer lobby still renders table-setup", await page.locator('[data-testid="table-setup"]').isVisible());
    check("multiplayer lobby chat still defaults to On", await isOn(page, "chat-on"));
    await page.locator('[data-testid="chat-off"]').click();
    await sleep(400);
    check("multiplayer lobby chat toggle still works", await isOn(page, "chat-off"));
    await context.close();
  }
  {
    const { context, page } = await newPage();
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.locator('[data-testid="menu-tv"]').click();
    await page.locator('[data-testid="create-tv"]').click();
    await page.locator('[data-testid="table-setup"]').waitFor({ timeout: 5000 });
    check("TV host lobby still renders table-setup", await page.locator('[data-testid="table-setup"]').isVisible());
    check("TV host lobby chat still defaults to On", await isOn(page, "chat-on"));
    await context.close();
  }

  check("no console errors or page errors in the single-player UI flow", errors.length === 0, errors.slice(0, 5).join(" | "));
  await browser.close();
  console.log(`\ntotal: ${passed} passed, ${failed} failed`);
}

if (failed > 0) process.exit(1);
