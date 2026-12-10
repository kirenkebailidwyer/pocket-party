// Verify the shipped pinch-to-zoom: real two-finger pinch via CDP.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
const p1 = crypto.randomUUID();
const created = await api({ action: "create", playerId: p1, name: "Kiren" });
const code = created.room.code;
await api({ action: "join", code, name: "Kiren", playerId: p1 });
await api({ action: "join", code, name: "Rita", playerId: crypto.randomUUID() });
await api({ action: "act", code, playerId: p1, command: { type: "start" } });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("navigator.vibrate")) errors.push(`console: ${m.text()}`); });
await page.addInitScript(({ id, roomCode }) => {
  sessionStorage.setItem("pp-player", id);
  sessionStorage.setItem(`pp-room-${roomCode}`, "Kiren");
}, { id: p1, roomCode: code });
await page.goto(`${BASE}?room=${code}`, { waitUntil: "networkidle" });
await page.locator('[data-testid="board"]').waitFor({ timeout: 8000 });
const box = await page.locator('[data-testid="board"]').boundingBox();
console.log("board box:", JSON.stringify(box));
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;
const cdp = await page.context().newCDPSession(page);
// Two-finger pinch-out: start 30px apart, spread to 180px.
const touch = async (type, points) => {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, i) => ({ x: p[0], y: p[1], id: i + 1 })) });
};
await touch("touchStart", [[cx - 15, cy], [cx + 15, cy]]);
await sleep(80);
for (let d = 30; d <= 180; d += 30) {
  await touch("touchMove", [[cx - d / 2, cy], [cx + d / 2, cy]]);
  await sleep(60);
}
const mid = await page.evaluate(() => {
  const el = document.querySelector('[data-testid="board"]');
  const t = getComputedStyle(el).transform;
  return { transform: t, origin: el.style.transformOrigin };
});
console.log("mid-pinch:", JSON.stringify(mid));
await page.screenshot({ path: "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files/pinch-zoomed.png" });
await touch("touchEnd", []);
// Sample the ease-back every 50ms.
for (let i = 0; i < 10; i++) {
  const s = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="board"]');
    const t = getComputedStyle(el).transform;
    if (t === "none") return 1;
    const m = t.match(/matrix\(([^,]+)/);
    return m ? parseFloat(m[1]) : 1;
  });
  console.log(`release +${i * 50}ms scale=${s.toFixed(3)}`);
  await sleep(50);
}
await page.screenshot({ path: "/home/hatch/workspace/goals/monoparty-cash-register-tap-game/files/pinch-released.png" });
// Tap Roll to confirm input still works.
await page.locator('[data-testid="roll"]').first().click().catch(() => {});
await sleep(500);
console.log("die after tap:", await page.locator('[data-testid="die"]').count());
console.log("errors:", errors.slice(0, 5));
await browser.close();
