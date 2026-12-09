// Drives a local game (Kiren + 1 bot) via the API until Kiren lands on
// Auction as the lander. Prints the room code so the UI test can open it.
import { SPACES } from "../src/shared/board.ts";

const BASE = "http://127.0.0.1:3000";
const KIREN = crypto.randomUUID();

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

const created = await api({ action: "create", name: "Kiren", playerId: KIREN, bots: 1 });
const code = created.room.code;
console.log("room:", code);
await import("node:fs").then((fs) => fs.writeFileSync("/tmp/auction-room.json", JSON.stringify({ code, playerId: KIREN })));
await api({ action: "act", code, playerId: KIREN, command: { type: "start" } });

let scoredSeed = null;
let readiedAt = null;
let lastPhase = "";
let lastLog = "";

for (let i = 0; i < 900; i++) {
  const { room } = await api({ action: "poll", code, playerId: KIREN });
  const t = room.table;
  if (t.phase !== lastPhase || (t.log[0] ?? "") !== lastLog) {
    console.log(`[${i}] phase=${t.phase} turn=${t.seats[t.turn]?.name} log=${JSON.stringify(t.log[0] ?? "")}`);
    lastPhase = t.phase;
    lastLog = t.log[0] ?? "";
  }
  if (t.phase === "over") {
    console.log("GAME OVER before auction. winner:", t.winnerId);
    process.exit(2);
  }
  if (t.phase === "auction" && t.auction) {
    if (t.auction.landerId === KIREN) {
      console.log("AUCTION with Kiren as lander. step:", t.auction.step, "partner:", t.auction.partnerId);
      console.log("CODE=" + code);
      process.exit(0);
    }
    // Bot is the lander; let it finish, keep waiting.
    await sleep(400);
    continue;
  }
  const me = t.seats.find((s) => s.id === KIREN);
  const current = t.seats[t.turn];
  const myTurn = current?.id === KIREN;
  try {
    if (t.phase === "turn" && myTurn) {
      if (me.justJailed && me.jail > 0) {
        await api({ action: "act", code, playerId: KIREN, command: me.cash >= 150 ? { type: "jailPay" } : { type: "jailStay" } });
      } else if (me.jail > 0) {
        // Server skips jailed turns on its own; just wait.
      } else {
        await api({ action: "act", code, playerId: KIREN, command: { type: "roll" } });
      }
    } else if (t.phase === "buy" && myTurn) {
      const space = SPACES[me.pos];
      const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 99999;
      await api({ action: "act", code, playerId: KIREN, command: me.cash - price >= 100 ? { type: "buy" } : { type: "pass" } });
    } else if (t.phase === "card" && myTurn) {
      await api({ action: "act", code, playerId: KIREN, command: { type: "cardPass" } });
    } else if (t.phase === "debt") {
      const due = t.dues[0];
      if (due?.from === KIREN) {
        const owned = t.lots
          .map((lot, idx) => ({ lot, idx }))
          .filter(({ lot }) => lot.owner === KIREN)
          .map(({ idx }) => idx)
          .sort((a, b) => (SPACES[a]?.price ?? 0) - (SPACES[b]?.price ?? 0));
        if (owned.length) {
          await api({ action: "act", code, playerId: KIREN, command: { type: "sell", space: owned[0] } });
        }
      }
    } else if (t.phase === "chest" && t.chest) {
      if (!t.chest.playAt) {
        if (!t.chest.ready?.includes(KIREN)) {
          await api({ action: "act", code, playerId: KIREN, command: { type: "ready" } });
        }
      } else if (scoredSeed !== t.chest.seed) {
        scoredSeed = t.chest.seed;
        await api({ action: "score", code, playerId: KIREN, native: 0, text: "0" });
      }
    }
  } catch (err) {
    // A rejected act (not our turn, cooldown, etc.) — just keep polling.
    if (!/not your turn|can't|Wait a moment/i.test(err.message)) console.log("act error:", err.message);
  }
  await sleep(400);
}
console.log("TIMEOUT: no auction with Kiren as lander");
process.exit(3);
