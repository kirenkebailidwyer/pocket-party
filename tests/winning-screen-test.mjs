// Winning screen flow test (Part 1 batch).
// Run: PORT=3000 npm start, then
//   node --experimental-strip-types tests/winning-screen-test.mjs
// Proves at iPhone width (390px), with zero page/console errors:
//  A. Winner's screen: WINNER sticker, then Game Hub graph (real worthLog
//     lines), 3 awards dealt at random with stamp + swish, full-time
//     screen (banner + graph + awards + standings + 8 stat tiles), board
//     visible as a frame around the Hub, Play again works.
//  B. Loser's screen: LOOSER sticker naming the REAL winner, Home works.
//  C. TV host shows the winner sticker.
//  D. Server-side unit checks: the 11 awards, deterministic deal (same
//     table -> same 3, no repeats), tie goes to first seat in seat order,
//     Jinx definition (tax + Walkies + rent >= £100).
// Games are driven to "over" in god mode (see tests/god-mode-test.mjs).
// Part A is winner-agnostic: the drive cannot guarantee who wins —
// Rita bankrupts herself on Kiren's big rents about half the time and
// wins the other half — so the sticker / title / confetti / banner
// checks read the REAL winner (phase "over", winnerId) from the final
// state and assert against that, from Kiren's perspective on his own
// screen: WINNER sticker + "You win, <name>!" + confetti when he won,
// LOOSER sticker + "<name> wins the game" + no confetti when Rita won.
// A bot winner cannot be viewed in a browser (player ids must be
// UUIDs), so the winner's phone view is proven on Kiren-wins runs;
// the TV in Part C proves the WINNER sticker on every run. Kiren
// forfeits so the bot wins (B); Sofia forfeits in the TV game so Kiren
// wins (C). Bots cannot forfeit via the API.
import { chromium } from "playwright";
import { emptyTable, addSeat, SPACES, cardTargets } from "../src/shared/board.ts";
import { AWARDS, awardWinner, dealAwards, misfortunes, gameStats } from "../src/shared/awards.ts";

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
    // Pre-existing Chromium notice, not an app error: buzz() before the
    // first user tap. The game calls navigator.vibrate on turn chimes.
    if (msg.text().includes("navigator.vibrate")) return;
    errors.push(`console: ${msg.text()}`);
  });
}

// ---------- D. Server-side unit checks (no browser) ----------
{
  check("eleven awards defined", AWARDS.length === 11, `n=${AWARDS.length}`);
  check("award names match the mock-up", AWARDS.map((a) => a.name).join("|") === [
    "The Student", "Rent Tycoon", "The Jinx", "Property Mogul", "Chest Champion",
    "Prime Real Estate", "Globetrotter", "Hot Streak", "Fortune's Favourite",
    "Tax man's friend", "Big Walker",
  ].join("|"));
  const now = Date.now();
  const t = emptyTable("h1", "Kiren", now);
  addSeat(t, "p2", "Rita", now);
  const [kiren, rita] = t.seats;
  // Crafted stats: Kiren paid more rent and more tax; tied on fortune.
  kiren.rentPaid = 612; rita.rentPaid = 200;
  kiren.rentCollected = 100; rita.rentCollected = 845;
  kiren.taxLands = 2; kiren.walkiesTrips = 1; kiren.bigRentCount = 3; // 6 misfortunes
  rita.taxLands = 1; rita.walkiesTrips = 0; rita.bigRentCount = 1; // 2 misfortunes
  kiren.fortuneDrawn = 7; rita.fortuneDrawn = 7; // tie -> first seat wins
  kiren.biggestRentPaid = 340; kiren.biggestRentSpace = 1; // Brixton
  rita.biggestRentPaid = 120; rita.biggestRentSpace = 30;
  kiren.spacesMoved = 214; rita.spacesMoved = 190;
  kiren.chestWins = 2; rita.chestWins = 5;
  kiren.bestChestStreak = 1; rita.bestChestStreak = 4;
  kiren.walkiesTurns = 3; rita.walkiesTurns = 0;
  check("Jinx = tax + Walkies + big rents", misfortunes(kiren) === 6 && misfortunes(rita) === 2, `${misfortunes(kiren)} vs ${misfortunes(rita)}`);
  const student = awardWinner(t, AWARDS.find((a) => a.id === "student"));
  check("Student goes to most rent paid", student?.winner.id === kiren.id && student?.score === "£612 paid in rent", student?.score);
  const jinx = awardWinner(t, AWARDS.find((a) => a.id === "jinx"));
  check("Jinx goes to most misfortunes", jinx?.winner.id === kiren.id && jinx?.score === "6 misfortunes", jinx?.score);
  const prime = awardWinner(t, AWARDS.find((a) => a.id === "prime"));
  check("Prime Real Estate names the payer + space", prime?.winner.id === kiren.id && prime?.score === "Brixton · £340 in one hit", prime?.score);
  const fortune = awardWinner(t, AWARDS.find((a) => a.id === "fortune"));
  check("tie goes to first tied player in seat order", fortune?.winner.id === kiren.id, fortune?.winner.name);
  const dealt = dealAwards(t);
  check("three awards dealt, no repeats", dealt.length === 3 && new Set(dealt.map((d) => d.def.id)).size === 3, dealt.map((d) => d.def.id).join(","));
  check("deal is deterministic for the same table", JSON.stringify(dealAwards(t).map((d) => d.def.id)) === JSON.stringify(dealt.map((d) => d.def.id)));
  const stats = gameStats(t);
  check("eight game-stat tiles", stats.length === 8, `n=${stats.length}`);
  check("stat tiles use real totals", stats.find((s) => s.label === "Total rent paid")?.value === "£812" && stats.find((s) => s.label === "Biggest single rent")?.value === "£340", JSON.stringify(stats));
}

// ---------- Shared driver: god mode to "over" ----------
// Expensive cities to buy, plus Tax (10/26), Fortune (8) and Walkies (16)
// so the award stats get exercised.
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
      // Only a real (human) player id can forfeit — bot ids are rejected
      // server-side ("Missing player"), so this is only used for Sofia in
      // the TV part, never for a bot.
      await api({ action: "act", code, playerId: forfeitId, command: { type: "forfeit" } }).catch(() => {});
      await sleep(1000);
      const after = (await api({ action: "poll", code, playerId: drivers[0] })).room;
      if (after?.table?.phase === "over") { over = true; break; }
    }
    const cur = t.seats[t.turn];
    if (!cur) { await sleep(200); continue; }
    // An auction can wait on a HUMAN partner while the turn seat is
    // the bot (Rita lands on Auction, Kiren is the partner): the
    // turn-seat branches below never fire then, so the game stalls in
    // "auction" forever (seen in run 3: auction|1|20|Rita rolled 5.).
    // Pass as the involved driver here, whatever the turn seat is —
    // the same pass the human branch below sends on their own turn.
    // No test-side fix exists for a BOT-lander Forced Auction: at its
    // "partner" step the lander (the bot) picks, partnerId is null and
    // no human is involved, so nothing here can act — the game sits
    // until the 45s turn expiry ends the auction (verified by ticking
    // that exact state in isolation). The sticker wait above is 300s
    // so a game that eats one of those still finishes legitimately.
    if (t.phase === "auction" && t.auction) {
      const involved = drivers.find((id) => id === t.auction.landerId || id === t.auction.partnerId);
      if (involved) {
        await api({ action: "act", code, playerId: involved, command: { type: "auctionPass" } }).catch(() => {});
        await sleep(200);
        continue;
      }
    }
    // A Fortune travel is mid-flight: the token sits on Fortune until the
    // server resolves it — any move now is rejected ("Travelling…").
    if (t.pendingTravel) { await sleep(200); continue; }
    try {
      const isBot = cur.bot === true;
      if (isBot) {
        // Bots auto-play server-side; every 3rd bot TURN (not poll),
        // god-move the bot onto the driver's best property so it pays
        // big rent.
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
            // Real dice roll on alternate turns: godMove teleports don't
            // count as spaces moved, so the Globetrotter stat needs real
            // rolls to be exercised.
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
          // Pass if the card allows it; otherwise pick the engine's own
          // valid targets (a hand-rolled pick can be an illegal space and
          // retry forever).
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

async function openAs(page, code, playerId, name) {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.evaluate(({ code, playerId, name }) => {
    sessionStorage.setItem("pp-player", playerId);
    sessionStorage.setItem(`pp-room-${code}`, name);
  }, { code, playerId, name });
  await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
}

const browser = await chromium.launch();

// ---------- A. Winner's screen ----------
{
  const KIREN = crypto.randomUUID();
  const created = await api({ action: "create", name: "Kiren", playerId: KIREN, bots: 1 });
  const code = created.room.code;
  await api({ action: "act", code, playerId: KIREN, command: {
    type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500,
    sellToSurvive: false, partyChest: false, chestInstead: "fortune",
    chestGames: [], chat: true, god: true,
  } });
  await api({ action: "act", code, playerId: KIREN, command: { type: "start" } });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(page);
  await openAs(page, code, KIREN, "Kiren");
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  // No forfeit here: bots cannot forfeit via the API, so the game ends
  // naturally — Rita bankrupts herself paying Kiren's big rents (or Kiren
  // hits the goal), as in tests/film-endgame3.mjs.
  const drive = driveToOver({ code, drivers: [KIREN], forfeitId: null, minLap: 999 });
  // 300s, not 120s: a bot-lander Forced Auction stalls the game until
  // the 45s turn expiry rescues it (botActor never drives the bot at
  // the forced "partner" step — see the driver note below), and a game
  // that eats one or two of those still reaches "over" legitimately,
  // just later. The "game reached over" check below still requires a
  // real winner, so a longer wait cannot mask a game that never ends.
  await page.locator('[data-testid="sticker-stage"]').waitFor({ timeout: 300000 });
  await sleep(1200); // let the sticker pop (0.55s) settle before judging it
  check("winner sticker stage appears", true);
  // Read the REAL outcome first: the drive cannot guarantee who wins
  // (Rita wins roughly half the time), so every winner assertion below
  // is made against the actual winner, never an assumed one.
  const final = (await api({ action: "poll", code, playerId: KIREN })).room.table;
  const winnerSeat = final.seats.find((s) => s.id === final.winnerId);
  const winnerName = winnerSeat?.name ?? "";
  const kirenWon = final.winnerId === KIREN;
  const stickerText = (await page.locator('[data-testid="sticker-stage"]').textContent()) ?? "";
  const imgSrc = await page.locator('[data-testid="sticker-img"]').getAttribute("src");
  const confettiCount = await page.locator(".hub .confetti").count();
  if (kirenWon) {
    // Kiren's screen IS the winner's screen.
    check("winner sees the WINNER sticker", imgSrc?.includes("sticker-winner.jpg"), imgSrc ?? "");
    check("winner title names the winner", stickerText.includes(`You win, ${winnerName}!`), stickerText.slice(0, 120));
    check("winner gets confetti with the sticker", confettiCount >= 1, `confetti=${confettiCount}`);
    await page.screenshot({ path: `${OUT}/sticker-winner.png` });
  } else {
    // Kiren lost: his screen must show the LOOSER sticker naming the
    // real winner, with no confetti. (A bot winner cannot be viewed in
    // a browser at all — player ids must be UUIDs, so "bot-1" is
    // rejected server-side with "Missing player" and the client shows
    // "Room closed / You're not in this room"; the winner's phone view
    // is therefore proven on the runs where Kiren wins, and the TV in
    // Part C proves the WINNER sticker on every run.)
    check("loser sees the LOOSER sticker", imgSrc?.includes("sticker-looser.jpg"), imgSrc ?? "");
    check("loser title names the actual winner", stickerText.includes(`${winnerName} wins the game`), stickerText.slice(0, 120));
    check("no confetti on a loser screen", confettiCount === 0, `confetti=${confettiCount}`);
    await page.screenshot({ path: `${OUT}/sticker-looser-kiren.png` });
  }
  // Award stats actually tracked in the finished game.
  for (const s of final.seats) {
    console.log(`  stats ${s.name}: rentPaid=${s.rentPaid} collected=${s.rentCollected} moved=${s.spacesMoved} fortune=${s.fortuneDrawn} tax=${s.taxLands} walkies=${s.walkiesTrips}x${s.walkiesTurns} chestWins=${s.chestWins} streak=${s.bestChestStreak} biggestRent=${s.biggestRentPaid}@${s.biggestRentSpace != null ? SPACES[s.biggestRentSpace]?.name : "-"}`);
  }
  const kirenSeat = final.seats.find((s) => s.id === KIREN);
  const ritaSeat = final.seats.find((s) => s.bot);
  check("rent collected tracked (Kiren collected rent)", (kirenSeat?.rentCollected ?? 0) > 0, `collected=${kirenSeat?.rentCollected}`);
  check("rent paid tracked (Rita paid rent)", (ritaSeat?.rentPaid ?? 0) > 0, `paid=${ritaSeat?.rentPaid}`);
  check("spaces moved tracked", (kirenSeat?.spacesMoved ?? 0) > 0 && (ritaSeat?.spacesMoved ?? 0) > 0);
  check("worthLog has real lines for the graph", (kirenSeat?.worthLog?.length ?? 0) >= 2 && (ritaSeat?.worthLog?.length ?? 0) >= 2, `lens=${kirenSeat?.worthLog?.length}/${ritaSeat?.worthLog?.length}`);
  await drive;
  check("game reached over", final.phase === "over" && !!winnerSeat, `phase=${final.phase} winner=${final.winnerId} (${winnerName})`);

  await page.locator('[data-testid="hub-graph"]').waitFor({ timeout: 20000 });
  await sleep(3200); // the lines draw over 2.4s + 0.15s stagger each
  check("Game Hub graph stage appears", true);
  check("graph draws one line per player", (await page.locator('[data-testid="hub-graph-svg"] polyline').count()) === 2);
  check("graph legend names both players", ((await page.locator('[data-testid="hub-graph"]').textContent()) ?? "").includes("Kiren") && ((await page.locator('[data-testid="hub-graph"]').textContent()) ?? "").includes("Rita"));
  await page.screenshot({ path: `${OUT}/gamehub-graph.png` });

  await page.locator('[data-testid="hub-awards"]').waitFor({ timeout: 20000 });
  check("Game Hub awards stage appears", true);
  await page.locator('[data-testid="award-stamp"]').first().waitFor({ timeout: 10000 });
  // Screenshot first, immediately: the stamped window is only 2.1s before
  // the card swishes away, and the text checks below are slower.
  await page.screenshot({ path: `${OUT}/gamehub-awards-stamp.png` });
  await sleep(700); // let the stamp slam (0.38s) settle
  check("award stamp slams in with a winner + score", ((await page.locator('[data-testid="award-stamp"]').first().textContent()) ?? "").length > 1);
  const awardIds = await page.locator('[data-testid="award-card"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-award")));
  check("3 award cards dealt, no repeats", awardIds.length === 3 && new Set(awardIds).size === 3, awardIds.join(","));
  // The front card is the current one: hit-test the card centre — it must
  // resolve inside the first dealt card, not a card stacked over it.
  const frontIsCurrent = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-testid="award-card"]')];
    const first = cards[0];
    if (!first) return false;
    const r = first.getBoundingClientRect();
    const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return Boolean(el && first.contains(el));
  });
  check("current award card is on top (stamp visible, not covered)", frontIsCurrent);

  await page.locator('[data-testid="hub-fulltime"]').waitFor({ timeout: 30000 });
  check("full-time stage appears", true);
  check("winner banner names the actual winner", ((await page.locator('[data-testid="winner-banner"]').textContent()) ?? "").includes(`${winnerName} wins!`));
  check("full-time graph present", (await page.locator('[data-testid="hub-fulltime"] [data-testid="hub-graph-svg"]').count()) === 1);
  check("tonight's awards listed (3)", (await page.locator('[data-testid="hub-fulltime"] .hub-mini-award').count()) === 3);
  check("final standings list both players", (await page.locator('[data-testid="standings"] .hub-srow').count()) === 2);
  check("8 game-stat tiles", (await page.locator('[data-testid="game-stats"] .hub-stat-tile').count()) === 8, `tiles=${await page.locator('[data-testid="game-stats"] .hub-stat-tile').count()}`);
  await page.screenshot({ path: `${OUT}/gamehub-fulltime.png` });
  // Board as a border: the hub panel is narrower than the viewport, so
  // the live board shows at the left/right edges.
  const border = await page.evaluate(() => {
    const panel = document.querySelector(".hub")?.getBoundingClientRect();
    const board = document.querySelector(".endgame-board .track");
    if (!panel || !board) return null;
    const r = board.getBoundingClientRect();
    return { panelLeft: panel.left, panelRight: panel.right, boardVisible: r.width > 0 && r.height > 0, boardLeft: r.left };
  });
  check("board frames the Hub (panel narrower than viewport, board behind)", Boolean(border && border.panelLeft > 0 && border.panelRight < 390 && border.boardVisible), JSON.stringify(border));
  await page.screenshot({ path: `${OUT}/gamehub-board-border.png` });

  await page.locator('[data-testid="play-again"]').click();
  // The endgame board frame also carries data-testid="board", so wait for
  // the Hub itself to detach, then check the live game is back.
  await page.locator('[data-testid="hub-fulltime"]').waitFor({ state: "detached", timeout: 15000 });
  check("Play again starts a fresh game (board back, Hub gone)", (await page.locator('[data-testid="standing"]').count()) >= 1 && (await page.locator('[data-testid="board"]').count()) >= 1);
  await page.close();
}

// ---------- B. Loser's screen ----------
{
  const KIREN = crypto.randomUUID();
  const created = await api({ action: "create", name: "Kiren", playerId: KIREN, bots: 1 });
  const code = created.room.code;
  await api({ action: "act", code, playerId: KIREN, command: {
    type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500,
    sellToSurvive: false, partyChest: false, chestInstead: "fortune",
    chestGames: [], chat: true, god: true,
  } });
  await api({ action: "act", code, playerId: KIREN, command: { type: "start" } });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  watch(page);
  await openAs(page, code, KIREN, "Kiren");
  await page.locator('[data-testid="board"]').waitFor({ timeout: 15000 });
  const drive = driveToOver({ code, drivers: [KIREN], forfeitId: KIREN, minLap: 1 });
  await page.locator('[data-testid="sticker-stage"]').waitFor({ timeout: 120000 });
  await sleep(1200); // let the sticker pop settle
  const imgSrc = await page.locator('[data-testid="sticker-img"]').getAttribute("src");
  check("loser sees the LOOSER sticker", imgSrc?.includes("sticker-looser.jpg"), imgSrc ?? "");
  const stickerText = (await page.locator('[data-testid="sticker-stage"]').textContent()) ?? "";
  check("loser copy names the REAL winner (Rita, not Kiren)", stickerText.includes("Rita wins the game"), stickerText.slice(0, 120));
  check("no confetti on a loser screen", (await page.locator(".hub .confetti").count()) === 0);
  await page.screenshot({ path: `${OUT}/sticker-looser.png` });
  await drive;
  await page.locator('[data-testid="hub-fulltime"]').waitFor({ timeout: 40000 });
  await page.locator('[data-testid="hub-fulltime"] [data-testid="play-again"]').waitFor({ timeout: 5000 });
  // Home from full time returns to the menu.
  const homeBtn = page.locator('[data-testid="hub-fulltime"] .hub-btn-ghost', { hasText: "Home" });
  await homeBtn.click();
  await page.locator('[data-testid="menu-create"]').waitFor({ timeout: 8000 });
  check("Home from full time returns to the menu", true);
  await page.close();
}

// ---------- C. TV host shows the winner sticker ----------
{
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
  const tv = await browser.newPage({ viewport: { width: 1280, height: 800 } });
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
  await tv.locator('[data-testid="sticker-stage"]').waitFor({ timeout: 120000 });
  await sleep(1200); // let the sticker pop settle
  const imgSrc = await tv.locator('[data-testid="sticker-img"]').getAttribute("src");
  check("TV host shows the winner sticker", imgSrc?.includes("sticker-winner.jpg"), imgSrc ?? "");
  check("TV sticker says TV mode", ((await tv.locator('[data-testid="sticker-stage"]').textContent()) ?? "").includes("TV mode"));
  check("TV sticker names the winner", ((await tv.locator('[data-testid="sticker-stage"]').textContent()) ?? "").includes("Kiren wins the game!"));
  await tv.screenshot({ path: `${OUT}/tv-sticker.png` });
  await drive;
  await tv.close();
}

await browser.close();
check("zero page/console errors across all screens", errors.length === 0, errors.slice(0, 5).join(" | "));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
