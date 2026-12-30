// TV place names same proportions as mobile + Cash or Spin wheel labels fit.
// Server on :3100, fresh build.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:3100";
const OUT = "/home/hatch/workspace";
let passed = 0, failed = 0;
const check = (n, ok, d = "") => { if (ok) { passed++; console.log("PASS", n); } else { failed++; console.log("FAIL", n, d); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`api ${body.action} ${res.status}: ${JSON.stringify(data)}`);
  return data;
}
const SETTINGS = { goal: 5000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chat: true, god: false, spinCash: true };

// TV room
const screenId = crypto.randomUUID(), p1 = crypto.randomUUID(), p2 = crypto.randomUUID();
const created = await api({ action: "create", tv: true, playerId: screenId });
const code = created.room.code;
await api({ action: "join", code, name: "Kiren", playerId: p1 });
await api({ action: "join", code, name: "Sofia", playerId: p2 });
await api({ action: "act", code, playerId: screenId, command: { type: "settings", ...SETTINGS } });
await api({ action: "act", code, playerId: screenId, command: { type: "start" } });
const baseRoom = (await api({ action: "poll", code, playerId: screenId })).room;

// Phone (non-TV) room for mobile board + wheel
const q1 = crypto.randomUUID(), q2 = crypto.randomUUID();
const created2 = await api({ action: "create", playerId: q1, name: "Kiren" });
const code2 = created2.room.code;
await api({ action: "join", code: code2, name: "Sofia", playerId: q2 });
await api({ action: "act", code: code2, playerId: q1, command: { type: "settings", ...SETTINGS } });
await api({ action: "act", code: code2, playerId: q1, command: { type: "start" } });
const baseRoom2 = (await api({ action: "poll", code: code2, playerId: q1 })).room;

let mutate = (t) => {};
function stage(base, owner, other) {
  const room = JSON.parse(JSON.stringify(base));
  const t = room.table;
  t.phase = "turn"; t.turn = 0; t.lap = 9; t.rev = (t.rev ?? 0) + 1000;
  t.seats[0].pos = 0; t.seats[1].pos = 5;
  [1, 31, 13, 8].forEach((i) => { t.lots[i].owner = owner; });
  [4, 25, 27, 29].forEach((i) => { t.lots[i].owner = other; });
  t.log = ["Kiren goes first."]; t.logAt = Date.now() - 60000; t.logSpace = 0;
  mutate(t, owner);
  return room;
}
const browser = await chromium.launch();
async function openPage(viewport, id, name, tv, roomCode, base, owner, other) {
  const page = await browser.newPage({ viewport });
  await page.addInitScript(({ id, code, name, tv }) => {
    sessionStorage.setItem("pp-player", id);
    sessionStorage.setItem(`pp-room-${code}`, name);
    if (tv) sessionStorage.setItem(`pp-tv-${code}`, "1");
  }, { id, code: roomCode, name, tv });
  await page.route("**/api/rooms", async (route) => {
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ room: stage(base, owner, other), serverNow: Date.now() }) });
  });
  await page.goto(`${BASE}?room=${roomCode}`, { waitUntil: "networkidle" });
  await sleep(900);
  return page;
}
const tv = await openPage({ width: 1280, height: 720 }, screenId, "TV", true, code, baseRoom, p1, p2);
const tv1080 = await openPage({ width: 1920, height: 1080 }, screenId, "TV", true, code, baseRoom, p1, p2);
const phone = await openPage({ width: 390, height: 844 }, q1, "Kiren", false, code2, baseRoom2, q1, q2);

async function measure(page) {
  return page.evaluate(() => {
    const board = document.querySelector('[data-testid="board"]').getBoundingClientRect();
    const cells = [...document.querySelectorAll(".cell")];
    const byText = (txt) => cells.find((c) => c.textContent.replace(/\s+/g, " ").toUpperCase().includes(txt));
    const info = (el) => {
      if (!el) return null;
      const nameEl = el.querySelector(".title,.spotname,.shopname");
      const priceEl = el.querySelector(".price");
      const r = el.getBoundingClientRect();
      return {
        cellW: +r.width.toFixed(1), cellH: +r.height.toFixed(1),
        nameFont: nameEl ? +parseFloat(getComputedStyle(nameEl).fontSize).toFixed(2) : null,
        priceFont: priceEl ? +parseFloat(getComputedStyle(priceEl).fontSize).toFixed(2) : null,
        text: el.textContent.replace(/\s+/g, " ").trim(),
      };
    };
    const names = ["LIVERPOOL", "EDINBURGH", "CHELSEA", "NEWCASTLE", "PARTY", "JAIL", "WAITROSE", "TESCO", "FORTUNE", "AUCTION", "START"];
    const out = { board: [Math.round(board.width), Math.round(board.height)], tiles: {} };
    for (const n of names) out.tiles[n] = info(byText(n));
    // every name line fits inside its cell
    out.clipped = [];
    for (const c of cells) {
      const cr = c.getBoundingClientRect();
      for (const w of c.querySelectorAll(".wl")) {
        const wr = w.getBoundingClientRect();
        if (wr.width > cr.width + 0.5 || wr.left < cr.left - 0.5 || wr.right > cr.right + 0.5) {
          out.clipped.push(`${c.textContent.replace(/\s+/g, " ").trim()} :: ${w.textContent} ${Math.round(wr.width)}>${Math.round(cr.width)}`);
        }
      }
    }
    const tok = document.querySelector(".token");
    if (tok) { const r = tok.getBoundingClientRect(); out.token = [+r.width.toFixed(1), +r.height.toFixed(1)]; }
    const svg = document.querySelector(".cell svg");
    if (svg) { const r = svg.getBoundingClientRect(); out.icon = [+r.width.toFixed(1), +r.height.toFixed(1)]; }
    return out;
  });
}

await sleep(600);
const mPhone = await measure(phone);
const mTv = await measure(tv);
const mTv1080 = await measure(tv1080);
console.log("PHONE", JSON.stringify(mPhone));
console.log("TV720", JSON.stringify(mTv));
console.log("TV1080", JSON.stringify(mTv1080));
await tv.screenshot({ path: `${OUT}/monoparty-tv-names-720.png` });
await tv1080.screenshot({ path: `${OUT}/monoparty-tv-names-1080.png` });
await phone.screenshot({ path: `${OUT}/monoparty-tv-names-phone.png` });
// close-ups: top row of TV board + phone board
const bb = await tv.locator('[data-testid="board"]').boundingBox();
await tv.screenshot({ path: `${OUT}/monoparty-tv-names-closeup-tv.png`, clip: { x: bb.x, y: bb.y, width: bb.width, height: bb.height * 0.34 } });
const pb = await phone.locator('[data-testid="board"]').boundingBox();
await phone.screenshot({ path: `${OUT}/monoparty-tv-names-closeup-phone.png`, clip: { x: pb.x, y: pb.y, width: pb.width, height: pb.height * 0.34 } });

check("phone board 378", mPhone.board[0] === 378 && mPhone.board[1] === 378, JSON.stringify(mPhone.board));
check("TV board 662 unchanged", Math.abs(mTv.board[0] - 662) <= 2 && Math.abs(mTv.board[1] - 662) <= 2, JSON.stringify(mTv.board));
check("TV board 994 unchanged", Math.abs(mTv1080.board[0] - 994) <= 3 && Math.abs(mTv1080.board[1] - 994) <= 3, JSON.stringify(mTv1080.board));
for (const n of ["LIVERPOOL", "CHELSEA", "PARTY", "JAIL", "WAITROSE"]) {
  const ratio = (m) => m.tiles[n].nameFont / m.board[0];
  check(`${n} name/board ratio TV720 = mobile`, Math.abs(ratio(mTv) - ratio(mPhone)) / ratio(mPhone) < 0.08,
    `phone ${mPhone.tiles[n].nameFont}px/${mPhone.board[0]} tv ${mTv.tiles[n].nameFont}px/${mTv.board[0]}`);
  check(`${n} name/board ratio TV1080 = mobile`, Math.abs(ratio(mTv1080) - ratio(mPhone)) / ratio(mPhone) < 0.08,
    `phone ${mPhone.tiles[n].nameFont}px tv1080 ${mTv1080.tiles[n].nameFont}px`);
}
const pr = (m) => m.tiles.CHELSEA.priceFont / m.board[0];
check("price/rent ratio TV = mobile", Math.abs(pr(mTv) - pr(mPhone)) / pr(mPhone) < 0.08, `phone ${mPhone.tiles.CHELSEA.priceFont} tv ${mTv.tiles.CHELSEA.priceFont}`);
check("no clipped names TV720", mTv.clipped.length === 0, mTv.clipped.join("; "));
check("no clipped names TV1080", mTv1080.clipped.length === 0, mTv1080.clipped.join("; "));
check("no clipped names phone", mPhone.clipped.length === 0, mPhone.clipped.join("; "));
check("token circular TV", mTv.token && Math.abs(mTv.token[0] - mTv.token[1]) < 1.5, JSON.stringify(mTv.token));

// Wheel labels fit wedges, all gold prizes, TV + phone
async function wheelCheck(page, label) {
  return page.evaluate(() => {
    const svg = document.querySelector(".spin-wheel");
    const texts = [...svg.querySelectorAll("text")];
    // Actual rotated corners via CTM, in viewBox units.
    const boxes = texts.map((t) => {
      const b = t.getBBox(); const m = svg.getScreenCTM().inverse().multiply(t.getScreenCTM());
      const corners = [[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]]
        .map(([x,y]) => { const pt = new DOMPoint(x,y).matrixTransform(m); return [pt.x, pt.y]; });
      const cx = corners.reduce((a,c)=>a+c[0],0)/4, cy = corners.reduce((a,c)=>a+c[1],0)/4;
      return { s: t.textContent, corners, cx, cy, maxR: Math.max(...corners.map(([x,y])=>Math.hypot(x-100,y-100))) };
    });
    const outside = boxes.filter((b) => b.maxR > 91);
    // Separating-axis overlap on actual rotated rectangles.
    const axes = (b) => { const [p,q,r] = b.corners; const e1=[q[0]-p[0],q[1]-p[1]], e2=[r[0]-p[0],r[1]-p[1]];
      return [[-e1[1],e1[0]],[-e2[1],e2[0]]].map(([x,y])=>{const l=Math.hypot(x,y)||1;return [x/l,y/l];}); };
    const proj = (b,ax) => { const ds=b.corners.map(([x,y])=>x*ax[0]+y*ax[1]); return [Math.min(...ds),Math.max(...ds)]; };
    let overlaps = 0; const pairs=[];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a=boxes[i], b=boxes[j];
      const separated = [...axes(a),...axes(b)].some((ax)=>{const [a0,a1]=proj(a,ax),[b0,b1]=proj(b,ax); return a1<b0+0.5||b1<a0+0.5;});
      if (!separated) { overlaps++; pairs.push(a.s+"|"+b.s); }
    }
    return { count: boxes.length, outside: outside.map((b) => b.s), overlaps, pairs, labels: boxes.map((b) => b.s) };
  });
}
for (let gold = 0; gold < 6; gold++) {
  mutate = (t, owner) => { t.phase = "spin"; t.spin = { seatId: owner, stage: "wheel", remaining: 2, dest: 2, gold, result: null, happy: true, message: "Cash or Spin!", startedAt: Date.now() }; };
  await sleep(1500);
  const w = await wheelCheck(tv);
  console.log(`WHEEL gold${gold}`, JSON.stringify(w));
  check(`wheel labels fit gold ${gold}`, w.outside.length === 0 && w.overlaps === 0, JSON.stringify(w));
  if (gold === 4) await tv.screenshot({ path: `${OUT}/monoparty-tv-names-wheel-tv.png` });
}
mutate = (t, owner) => { t.phase = "spin"; t.spin = { seatId: owner, stage: "wheel", remaining: 2, dest: 2, gold: 2, result: null, happy: true, message: "Cash or Spin!", startedAt: Date.now() }; };
await sleep(1500);
const wp = await wheelCheck(phone);
console.log("WHEEL phone", JSON.stringify(wp));
check("wheel labels fit phone", wp.outside.length === 0 && wp.overlaps === 0, JSON.stringify(wp));
await phone.screenshot({ path: `${OUT}/monoparty-tv-names-wheel-phone.png` });

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
