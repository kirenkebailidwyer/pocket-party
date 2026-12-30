// Trigger debt + deeds list and screenshot the sell buttons (verify labels visible).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
async function poll(code, pid) { return (await api({ action: "poll", code, playerId: pid })).room.table; }
const host = crypto.randomUUID();
const rita = crypto.randomUUID();
const created = await api({ action: "create", playerId: host, name: "Kiren", god: true });
const code = created.room.code;
await api({ action: "act", code, playerId: host, command: { type: "settings", goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: true, partyChest: false, chestInstead: "fortune", god: true, twoDice: false } });
await api({ action: "join", code, name: "Rita", playerId: rita });
await api({ action: "act", code, playerId: host, command: { type: "start" } });
// Advance turns until it is `pid`'s turn and phase is "turn" (other player godMoves to Start then passes).
async function ensureTurn(pid, other) {
  for (let i = 0; i < 12; i++) {
    const t = await poll(code, pid);
    if (t.phase === "turn" && t.seats[t.turn]?.id === pid) return t;
    const cur = t.seats[t.turn]?.id;
    if (!cur) return t;
    if (t.phase === "buy") await api({ action: "act", code, playerId: cur, command: { type: "pass" } }).catch(() => {});
    else if (t.phase === "card") await api({ action: "act", code, playerId: cur, command: { type: "cardPass" } }).catch(() => {});
    else if (t.phase === "auction") await api({ action: "act", code, playerId: cur, command: { type: "auctionPass" } }).catch(() => {});
    else if (t.phase === "turn") {
      await api({ action: "act", code, playerId: cur, command: { type: "godMove", space: 0 } }).catch(() => {});
      await sleep(200);
      const t2 = await poll(code, pid);
      if (t2.phase === "buy") await api({ action: "act", code, playerId: cur, command: { type: "pass" } }).catch(() => {});
      else if (t2.phase === "turn" && t2.seats[t2.turn]?.id === cur) await api({ action: "act", code, playerId: cur, command: { type: "roll" } }).catch(() => {});
    } else if (t.phase === "debt") return t;
    await sleep(300);
  }
  return poll(code, pid);
}
// Kiren buys green set (Brixton 1, Hackney 3).
for (const space of [1, 3]) {
  await ensureTurn(host, rita);
  await api({ action: "act", code, playerId: host, command: { type: "godMove", space } });
  await sleep(300);
  const t = await poll(code, host);
  if (t.phase === "buy") await api({ action: "act", code, playerId: host, command: { type: "buy" } });
  await sleep(300);
}
// Kiren builds 3 houses on Hackney.
for (let i = 0; i < 3; i++) {
  await ensureTurn(host, rita);
  await api({ action: "act", code, playerId: host, command: { type: "build", space: 3 } }).catch((e) => console.log("build err:", e.message));
  await sleep(300);
}
let t = await poll(code, host);
console.log("Hackney buildings:", t.lots[3].buildings);
// Rita buys Richmond (30) + Chelsea (31) to drain cash.
for (const space of [30, 31]) {
  await ensureTurn(rita, host);
  await api({ action: "act", code, playerId: rita, command: { type: "godMove", space } });
  await sleep(300);
  t = await poll(code, rita);
  if (t.phase === "buy") await api({ action: "act", code, playerId: rita, command: { type: "buy" } }).catch((e) => console.log("rita buy err:", e.message));
  await sleep(300);
}
t = await poll(code, rita);
console.log("Rita cash after buying:", t.seats.find((s) => s.id === rita)?.cash);
// Rita lands on Hackney (3 buildings) repeatedly until debt triggers
// (floor -500; rent £180, so a few landings push her below the floor).
for (let i = 0; i < 6; i++) {
  t = await poll(code, rita);
  if (t.phase === "debt") break;
  await ensureTurn(rita, host);
  await api({ action: "act", code, playerId: rita, command: { type: "godMove", space: 3 } });
  await sleep(600);
  t = await poll(code, rita);
  console.log(`landing ${i + 1}: phase=${t.phase} Rita cash=${t.seats.find((s) => s.id === rita)?.cash}`);
}
console.log("final phase:", t.phase, "Rita cash:", t.seats.find((s) => s.id === rita)?.cash, "dues:", JSON.stringify(t.dues));
// Open Rita's phone and screenshot the debt panel / deeds list.
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.addInitScript(({ id, roomCode }) => {
  sessionStorage.setItem("pp-player", id);
  sessionStorage.setItem(`pp-room-${roomCode}`, "Rita");
}, { id: rita, roomCode: code });
await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
await sleep(2500);
const ghostCount = await page.locator(".deed .ghost, .deeds .ghost").count();
console.log("deed ghost buttons:", ghostCount);
for (let i = 0; i < ghostCount; i++) {
  const btn = page.locator(".deed .ghost, .deeds .ghost").nth(i);
  const text = (await btn.textContent())?.trim();
  const cs = await btn.evaluate((el) => { const s = getComputedStyle(el); return { color: s.color, bg: s.backgroundColor }; });
  console.log(`button ${i}: "${text}" color=${cs.color} bg=${cs.bg}`);
}
await page.screenshot({ path: "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files/sell-deeds-list-fixed.png" });
await browser.close();
