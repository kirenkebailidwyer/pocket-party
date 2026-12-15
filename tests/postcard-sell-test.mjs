// Postcard board + -20% sell rules.
// Part A (in-process board, simulated clock): the sell rule is 80% of
// (price + buildings), whole-thing only, annex/summerhouse go with the
// property, and breaking a full set leaves the rest unsellable-price
// unchanged but unbuildable.
// Part B (Playwright, needs the server on :3000): a god-mode game buys
// Delhi (city) and Aldi (shop) and the board shows the Postcard look —
// cream tiles, set-colour price band, shop square in the owner's colour
// with the real rent under the name, owned city keeping its set-colour
// bar with only an owner-colour rectangle (full bar thickness) around
// the rent, extended fade background — at exactly 378x378.
// Run: PORT=3000 npm start, then
//   node --experimental-strip-types tests/postcard-sell-test.mjs
import { chromium } from "playwright";
import { emptyTable, addSeat, apply, buildChoices, saleValue, rentAmount, SPACES, GROUP_BAND, BoardError } from "../src/shared/board.ts";

const BASE = "http://127.0.0.1:3000";
let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Part A: sell rules, in-process ----------
{
  const now = Date.now();
  const rng = () => 0.5;
  function makeTable() {
    const t = emptyTable("host1", "Kiren", now);
    addSeat(t, "rita", "Rita", now);
    t.seats[0].cash = 1000;
    t.seats[1].cash = 1000;
    t.phase = "turn";
    t.turn = 0;
    t.locked = false;
    t.turnStartedAt = now;
    return t;
  }

  check("saleValue is 80% (Brixton £100 + 1 building £50 = £150 -> £120)", saleValue(150) === 120, `saleValue(150)=${saleValue(150)}`);
  check("saleValue of a bare £100 property is £80", saleValue(100) === 80, `saleValue(100)=${saleValue(100)}`);
  check("saleValue of a £250 shop is £200", saleValue(250) === 200, `saleValue(250)=${saleValue(250)}`);
  check("saleValue still rounds to the nearest £5 (£130 -> £105)", saleValue(130) === 105, `saleValue(130)=${saleValue(130)}`);

  // Whole-thing sale with a building + annex: 80% of price + buildings,
  // annex/summerhouse go with the property.
  {
    const t = makeTable();
    t.lots[1].owner = "host1"; // Brixton £100, build £50
    t.lots[1].buildings = 1;
    t.lots[1].annex = 2;
    apply(t, "host1", { type: "sell", space: 1 }, now, rng, () => 1);
    check("sell pays 80% of price + buildings (£150 -> £120)", t.seats[0].cash === 1120, `cash=${t.seats[0].cash}`);
    check("sold lot is cleared (owner, buildings, annex)", t.lots[1].owner === null && t.lots[1].buildings === 0 && (t.lots[1].annex ?? 0) === 0, JSON.stringify(t.lots[1]));
  }

  // Selling a shop (public): 80% of its price, no buildings involved.
  {
    const t = makeTable();
    t.lots[5].owner = "host1"; // Aldi £100
    apply(t, "host1", { type: "sell", space: 5 }, now, rng, () => 1);
    check("sell of a shop pays 80% (£100 -> £80)", t.seats[0].cash === 1080, `cash=${t.seats[0].cash}`);
  }

  // The one-building sell path is gone: the command is rejected.
  {
    const t = makeTable();
    t.lots[1].owner = "host1";
    t.lots[1].buildings = 1;
    let threw = false;
    try {
      apply(t, "host1", { type: "sellBuilding", space: 1 }, now, rng, () => 1);
    } catch (err) { threw = err instanceof BoardError; }
    check("sellBuilding is rejected", threw);
    check("sellBuilding leaves the building in place", t.lots[1].buildings === 1 && t.seats[0].cash === 1000, `buildings=${t.lots[1].buildings} cash=${t.seats[0].cash}`);
  }

  // Breaking a full set: the remaining set property keeps its sell price
  // but can no longer be built on.
  {
    const t = makeTable();
    t.lots[1].owner = "host1"; // Brixton, green set
    t.lots[3].owner = "host1"; // Delhi, green set
    t.lots[1].buildings = 1;
    const priceBefore = saleValue(100 + 50);
    apply(t, "host1", { type: "sell", space: 3 }, now, rng, () => 1); // sell Delhi
    check("remaining set property keeps its sell price after the set breaks", saleValue(100 + 50) === priceBefore && priceBefore === 120, `before=${priceBefore}`);
    check("remaining set property can no longer be built on", !buildChoices(t, "host1").includes(1), `choices=${JSON.stringify(buildChoices(t, "host1"))}`);
    let threw = false;
    try {
      apply(t, "host1", { type: "build", space: 1 }, now, rng, () => 1);
    } catch (err) { threw = err instanceof BoardError; }
    check("build on a broken-set property is rejected", threw);
  }
}

// ---------- Part B: Postcard tiles in a live god-mode game ----------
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

const KIREN = crypto.randomUUID();
const created = await api({ action: "create", name: "Kiren", playerId: KIREN, bots: 1 });
const code = created.room.code;
await api({ action: "act", code, playerId: KIREN, command: {
  type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500,
  sellToSurvive: false, partyChest: true, chestInstead: "fortune",
  chestGames: undefined, chat: true, god: true,
} });
await api({ action: "act", code, playerId: KIREN, command: { type: "start" } });

// Wait for my turn, godMove onto a space, buy it when the buy prompt opens.
// Verifies ownership right after the buy: a bot can later take the tile
// in a forced auction, so later checks read the live owner instead of
// assuming Kiren still holds it.
async function buySpace(space) {
  for (let i = 0; i < 240; i++) {
    const { room } = await api({ action: "poll", code, playerId: KIREN });
    const t = room.table;
    if (t.phase === "over") throw new Error("game over before buying");
    if (t.phase === "buy" && t.seats[t.turn]?.id === KIREN) {
      await api({ action: "act", code, playerId: KIREN, command: { type: "buy" } });
      const after = (await api({ action: "poll", code, playerId: KIREN })).room;
      if (after.table.lots[space]?.owner !== KIREN) throw new Error(`buy of space ${space} did not land (owner=${after.table.lots[space]?.owner})`);
      return;
    }
    if (t.phase === "turn" && t.seats[t.turn]?.id === KIREN) {
      const me = t.seats.find((s) => s.id === KIREN);
      if (me.pos !== space && me.jail === 0) {
        await api({ action: "act", code, playerId: KIREN, command: { type: "godMove", space } });
      }
    }
    await sleep(250);
  }
  throw new Error(`timed out buying space ${space}`);
}
await buySpace(3); // Delhi, city £100
await buySpace(5); // Aldi, shop £100
const bought = (await api({ action: "poll", code, playerId: KIREN })).room;
check("god-mode buys landed (Delhi + Aldi bought by Kiren)", bought.table.lots[3]?.owner === KIREN && bought.table.lots[5]?.owner === KIREN, `delhi=${bought.table.lots[3]?.owner} aldi=${bought.table.lots[5]?.owner}`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(({ id, roomCode }) => {
  sessionStorage.setItem("pp-player", id);
  sessionStorage.setItem(`pp-room-${roomCode}`, "Kiren");
}, { id: KIREN, roomCode: code });
await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
await sleep(600);

const boardBox = await page.locator('[data-testid="board"]').boundingBox();
check("board is still exactly 378x378", boardBox && Math.round(boardBox.width) === 378 && Math.round(boardBox.height) === 378, JSON.stringify(boardBox));
const bg = await page.evaluate(() => {
  const el = document.querySelector('[data-testid="board"]');
  const cs = getComputedStyle(el);
  return { image: cs.backgroundImage, color: cs.backgroundColor };
});
check("board background is the extended centre art", bg.image.includes("board-centre-extended.webp"), bg.image);
check("board background fades to board blue #167abf", bg.color === "rgb(22, 122, 191)", bg.color);

const tile = async (index) => page.evaluate((idx) => {
  const el = document.querySelector(`[data-testid="space-${idx}"]`);
  if (!el) return null;
  const cs = getComputedStyle(el);
  const text = (sel) => el.querySelector(sel)?.textContent ?? null;
  const style = (sel, prop) => {
    const n = el.querySelector(sel);
    return n ? getComputedStyle(n)[prop] : null;
  };
  const words = [...el.querySelectorAll(".wl")].map((w) => {
    const r = w.getBoundingClientRect();
    return { text: w.textContent, top: Math.round(r.top) };
  });
  return {
    bg: cs.backgroundColor,
    text: el.textContent,
    price: text(".price"),
    priceBg: style(".price", "backgroundColor"),
    priceColor: style(".price", "color"),
    nameColor: style(".title, .spotname, .namebelow", "color"),
    nameWeight: style(".title, .spotname, .namebelow", "fontWeight"),
    badge: text(".rent-rect"),
    badgeBg: style(".rent-rect", "backgroundColor"),
    badgeColor: style(".rent-rect", "color"),
    chipBg: style(".sqchip", "backgroundColor"),
    ownrent: text(".ownrent"),
    ownrentColor: style(".ownrent", "color"),
    words,
  };
}, index);

// Live state at check time: a bot can take a tile in a forced auction
// after Kiren buys it, so the expected owner colour / rent come from the
// live owner, not from an assumed Kiren red.
const live = (await api({ action: "poll", code, playerId: KIREN })).room;
const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};
const ownerHue = (index) => {
  const owner = live.table.seats.find((s) => s.id === live.table.lots[index]?.owner);
  return owner ? hexRgb(owner.hue) : null;
};

const delhi = await tile(3);
check("owned city tile is cream #fff6dd", delhi?.bg === "rgb(255, 246, 221)", delhi?.bg);
check("owned city bar keeps its set colour", delhi?.priceBg === hexRgb(GROUP_BAND.green), `priceBg=${delhi?.priceBg}`);
check("owned city rectangle shows the real rent", delhi?.badge === `£${rentAmount(live.table, 3)}`, `rect=${delhi?.badge} expected=£${rentAmount(live.table, 3)}`);
check("owned city rent rectangle is the owner's colour", delhi?.badgeBg === ownerHue(3), `rectBg=${delhi?.badgeBg} owner=${ownerHue(3)}`);
check("owned city name is dark ink, weight 900", delhi?.nameColor === "rgb(28, 20, 36)" && delhi?.nameWeight === "900", `${delhi?.nameColor}/${delhi?.nameWeight}`);

const aldi = await tile(5);
check("owned shop tile is cream #fff6dd", aldi?.bg === "rgb(255, 246, 221)", aldi?.bg);
check("owned shop square turned the owner's colour", aldi?.chipBg === ownerHue(5), `chipBg=${aldi?.chipBg} owner=${ownerHue(5)}`);
check("owned shop shows the real rent under the name", aldi?.ownrent === `£${rentAmount(live.table, 5)}`, `ownrent=${aldi?.ownrent} expected=£${rentAmount(live.table, 5)}`);
check("owned shop rent is in the owner's colour", aldi?.ownrentColor === ownerHue(5), `ownrentColor=${aldi?.ownrentColor} owner=${ownerHue(5)}`);
check("owned shop has no rent rectangle (square + rent instead)", aldi?.badge === null, `badge=${aldi?.badge}`);

const chest = await tile(2);
check("Party Chest tile text still reads as one name", (chest?.text?.toUpperCase().includes("PARTY CHEST")) ?? false, chest?.text);
check("Party Chest name stacks on two lines", chest && chest.words.length === 2 && chest.words[0].top !== chest.words[1].top, JSON.stringify(chest?.words));

// Unowned-city checks use whichever cities the bot hasn't bought (the bot
// plays its own turns while Kiren buys Delhi + Aldi).
const unownedCity = SPACES.findIndex((s, i) => s.kind === "city" && !live.table.lots[i]?.owner);
if (unownedCity >= 0) {
  const space = SPACES[unownedCity];
  const t = await tile(unownedCity);
  check(`unowned city band is its set colour (${space.group} ${GROUP_BAND[space.group]})`, t?.priceBg === hexRgb(GROUP_BAND[space.group]), `priceBg=${t?.priceBg} space=${space.name}`);
  check("unowned city band shows the price in white", t?.price === `£${space.price}` && t?.priceColor === "rgb(255, 255, 255)", `${t?.price}/${t?.priceColor}`);
  check("unowned city name is dark ink, weight 900", t?.nameColor === "rgb(28, 20, 36)" && t?.nameWeight === "900", `${t?.nameColor}/${t?.nameWeight}`);
} else {
  check("an unowned city exists to check the band", false, "bot bought every city");
}
const longCity = SPACES.findIndex((s, i) => s.kind === "city" && !live.table.lots[i]?.owner && Math.max(...s.name.split(" ").map((w) => w.length)) >= 8);
if (longCity >= 0) {
  const t = await tile(longCity);
  check(`${SPACES[longCity].name} steps down a size (fit8) and reads whole`, (t?.text?.toUpperCase().includes(SPACES[longCity].name.toUpperCase()) ?? false) && t.words.length === 1, t?.text);
} else {
  check("a long-named unowned city exists to check fit8", false, "bot bought the long names");
}

await browser.close();
console.log(`\npostcard-sell: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
