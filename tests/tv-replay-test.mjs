// TV replay regression (Christmas Eve 2026-12-24): after crossing Go,
// moves outnumber rolls (Go-pause hop + resume hop). The board view's
// Play-Again detection compared rolls against the seen MOVE number,
// fired a false restart, reset seen to 0, and every later state replayed
// the whole move history on the TV. Family hit it in Spelling Bee.
// Unit: node tests/tv-replay-test.mjs
// E2E:  BASE=http://127.0.0.1:3107 node tests/tv-replay-test.mjs --ui
import { readFileSync } from "node:fs";
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };

{
  const src = readFileSync(new URL("../src/screens/Table.tsx", import.meta.url), "utf8");
  check("restart detection uses move sequence, not roll count",
    src.includes("serverSeq < seen.current") && !src.includes("server.rolls < seen.current"));
  check("stale queued states snap without animating", src.includes("Stale-state guard"));
  check("catch-up cap animates only latest move", src.includes("Catch-up cap"));
}

if (process.argv.includes("--ui")) {
  const { chromium } = await import("playwright");
  const BASE = process.env.BASE || "http://127.0.0.1:3107";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function api(body) {
    const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${body.action} ${res.status} ${JSON.stringify(d)}`);
    return d;
  }
  const browser = await chromium.launch();

  async function runRoom(game) {
    const label = game === "spelling" ? "Spelling Bee" : "Kuiz Time";
    const SETTINGS = { goal: 5000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chestGames: [game], chat: true, god: true, twoDice: false, spinCash: true };
    const screen = crypto.randomUUID(), p1 = crypto.randomUUID(), p2 = crypto.randomUUID();
    const c = await api({ action: "create", tv: true, playerId: screen });
    const code = c.room.code;
    await api({ action: "join", code, name: "Kiren", playerId: p1 });
    await api({ action: "join", code, name: "Sofia", playerId: p2 });
    await api({ action: "act", code, playerId: screen, command: { type: "settings", ...SETTINGS } });
    await api({ action: "act", code, playerId: screen, command: { type: "start" } });
    async function page(id, name, vp, isTv = false) {
      const pg = await browser.newPage({ viewport: vp });
      await pg.addInitScript(({ id, code, name, isTv }) => {
        sessionStorage.setItem("pp-player", id);
        sessionStorage.setItem(`pp-room-${code}`, name);
        if (isTv) sessionStorage.setItem(`pp-tv-${code}`, "1");
      }, { id, code, name, isTv });
      await pg.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
      await sleep(500);
      return pg;
    }
    const tv = await page(screen, "TV", { width: 1280, height: 720 }, true);
    const phones = [await page(p1, "Kiren", { width: 390, height: 844 }), await page(p2, "Sofia", { width: 390, height: 844 })];
    const poll = async () => (await api({ action: "poll", code, playerId: p1 })).room.table;
    const tvPos = () => tv.evaluate((ids) => ids.map((id) => {
      const el = document.querySelector(`[data-testid="token-${id}"]`);
      const sp = el?.closest('[data-testid^="space-"]');
      return sp ? Number(sp.getAttribute("data-testid").slice(6)) : -1;
    }), [p1, p2]);

    async function resolve(t) {
      const cur = t.seats[t.turn];
      const act = (id, command) => api({ action: "act", code, playerId: id, command }).catch(() => {});
      if (t.phase === "turn") await act(cur.id, cur.jail > 0 ? { type: "jailStay" } : { type: "roll" });
      else if (t.phase === "buy") await act(cur.id, { type: "pass" });
      else if (t.phase === "auction") await act(t.auction.landerId, { type: "auctionPass" });
      else if (t.phase === "card") await act(cur.id, { type: "cardPass" });
      else if (t.phase === "spin" && t.spin?.stage === "choice") await act(t.spin.seatId, { type: "spinCash" });
      else if (t.phase === "spin" && t.spin?.stage === "pick") {
        const idx = t.lots.findIndex((l) => l.owner === t.spin.seatId);
        if (idx >= 0) await act(t.spin.seatId, { type: "spinPick", space: idx });
      }
    }

    // Real rolls until someone has crossed Go (moveSeq > rolls: the exact
    // condition that used to trigger the false restart), resolving any
    // chest that happens on the way by waiting it out via Ready.
    let crossed = false;
    for (let i = 0; i < 400 && !crossed; i++) {
      const t = await poll();
      if ((t.moveSeq ?? 0) > t.rolls && t.phase === "turn") { crossed = true; break; }
      if (t.phase === "chest") {
        for (const ph of phones) await ph.locator('[data-testid="chest-ready-btn"]').click({ timeout: 8000 }).catch(() => {});
        await sleep(1000); continue;
      }
      if (t.phase === "chest-done") { await api({ action: "act", code, playerId: p1, command: { type: "chestNext" } }).catch(() => {}); await sleep(500); continue; }
      await resolve(t);
      await sleep(220);
    }
    check(`${label}: crossed Go (moves outnumber rolls)`, crossed);
    await sleep(6000); // let TV finish the landing animation

    // Into the chest via god move to Party Chest (space 2).
    let t = await poll();
    for (let i = 0; i < 60 && t.phase !== "turn"; i++) { await resolve(t); await sleep(400); t = await poll(); }
    await api({ action: "act", code, playerId: t.seats[t.turn].id, command: { type: "godMove", space: 2 } });
    t = await poll();
    check(`${label}: chest opened`, t.phase === "chest" && t.chest.game === game, `${t.phase} ${t.chest?.game}`);
    for (const ph of phones) await ph.locator('[data-testid="chest-ready-btn"]').click({ timeout: 15000 }).catch(() => {});
    await sleep(6000); // prize reel + countdown + game running
    const posA = await tvPos();
    await sleep(6000);
    const posB = await tvPos();
    check(`${label}: TV token does not replay during chest`, JSON.stringify(posA) === JSON.stringify(posB), `${posA} -> ${posB}`);
    const serverPos = (await poll()).seats.map((s) => s.pos);
    check(`${label}: TV token sits on server positions during chest`, JSON.stringify(posB) === JSON.stringify(serverPos), `tv=${posB} server=${serverPos}`);

    // Wait for result, Back to the board on a phone, then several rolls.
    for (let i = 0; i < 90; i++) { t = await poll(); if (t.phase === "chest-done") break; await sleep(1000); }
    check(`${label}: chest result reached`, t.phase === "chest-done", t.phase);
    let backed = false;
    for (let attempt = 0; attempt < 6 && !backed; attempt++) {
      for (const ph of phones) {
        const b = ph.locator('[data-testid="chest-next"]').first();
        if (await b.count() && await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) {
          await b.click({ timeout: 5000 }).catch(() => {});
          await sleep(1500);
          t = await poll();
          if (t.phase !== "chest-done") { backed = true; break; }
        }
      }
      if (!backed) await sleep(1000);
    }
    t = await poll();
    check(`${label}: Back to the board returns`, backed && t.phase !== "chest-done", t.phase);

    // Track TV token while rolling several more times: it must catch up
    // to the server and never restart from the beginning of the game.
    const seen = [];
    let tracking = true;
    const tracker = (async () => {
      let last = "";
      while (tracking) {
        try { const p = (await tvPos()).join(","); if (p !== last) { seen.push(p); last = p; } } catch {}
        await sleep(200);
      }
    })();
    let rollsDone = 0;
    for (let i = 0; i < 120 && rollsDone < 6; i++) {
      t = await poll();
      if (t.phase === "chest") break;
      if (t.phase === "chest-done") { await api({ action: "act", code, playerId: p1, command: { type: "chestNext" } }).catch(() => {}); await sleep(500); continue; }
      if (t.phase === "turn" && t.seats[t.turn].jail === 0) rollsDone++;
      await resolve(t);
      await sleep(350);
    }
    await sleep(9000);
    tracking = false;
    await tracker;
    t = await poll();
    const finalTv = await tvPos();
    const finalServer = t.seats.map((s) => s.pos);
    check(`${label}: TV catches up to server after rolls`, JSON.stringify(finalTv) === JSON.stringify(finalServer), `tv=${finalTv} server=${finalServer}`);
    // A replay would show dozens of token steps (whole history). Six rolls
    // can legitimately show at most ~6*7 hop steps.
    check(`${label}: no history replay after chest (${seen.length} token steps)`, seen.length <= 48, seen.join(" -> "));
    await tv.screenshot({ path: `/home/hatch/workspace/monoparty-tv-replay-${game}.png` }).catch(() => {});
    for (const pg of [tv, ...phones]) await pg.close().catch(() => {});
  }

  await runRoom("spelling");
  await runRoom("quiz");
  await browser.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
