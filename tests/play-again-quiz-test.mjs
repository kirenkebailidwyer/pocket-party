// Item 5 proofs (server-side, no browser needed).
// Run: node --experimental-strip-types tests/play-again-quiz-test.mjs
// 5a.1 + 5a.4: freshMatch defaults the die to 1 and keeps seat order.
// 5b.1: the quiz/spelling deck gate is loosened — a human who never
//   reported seen IDs no longer stalls the chest; the deck is still
//   dealt once and still excludes the seen IDs that WERE reported.
// 5b.2: a failed chest-score submission retries (up to 3 attempts,
//   ~500ms apart) and the error still surfaces when all attempts fail.
import assert from "node:assert/strict";
import { addBots, addSeat, apply, emptyTable } from "../src/shared/board.ts";
import { QUIZ_DECK, mulberry32 } from "../src/shared/quiz.ts";
import quizBank from "../src/shared/quiz-bank.json" with { type: "json" };
import spellingBank from "../src/shared/spelling-bank.json" with { type: "json" };
import { ensureQuizDeck, noteQuizReport } from "../server/quiz-deal.ts";
import { ensureSpellingDeck, noteSpellingReport } from "../server/spelling-deal.ts";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; console.log("PASS", name); }
  else { failed++; console.log("FAIL", name, detail); }
}

const now = Date.now();
const rng = mulberry32(1234);

// ---------- 5a.1 + 5a.4: freshMatch ----------
{
  const host = crypto.randomUUID();
  const table = emptyTable(host, "Kiren", now);
  const human2 = crypto.randomUUID();
  addSeat(table, human2, "Rita", now);
  addBots(table, 1, now);
  const before = table.seats.map((seat) => seat.id);
  apply(table, host, { type: "start" }, now, rng);
  check("start keeps seat order (no shuffle)", JSON.stringify(table.seats.map((s) => s.id)) === JSON.stringify(before), table.seats.map((s) => s.id).join(","));
  check("first player is still the host", table.seats[0]?.id === host);
  check("die defaults to 1 on a fresh game", table.die === 1, `die=${table.die}`);
  check("second die stays null", table.die2 === null, `die2=${table.die2}`);
  check("starting cash still by seat index", table.seats[0]?.cash === 1000 && table.seats[1]?.cash === 1050 && table.seats[2]?.cash === 1100, table.seats.map((s) => s.cash).join(","));
  check("all tokens start on Start", table.seats.every((seat) => seat.pos === 0));
  // Play Again: force the game over, then play again.
  table.phase = "over";
  apply(table, host, { type: "again" }, now + 1000, rng);
  check("play again keeps seat order", JSON.stringify(table.seats.map((s) => s.id)) === JSON.stringify(before), table.seats.map((s) => s.id).join(","));
  check("play again keeps the same first player", table.seats[0]?.id === host);
  check("die is 1 again after play again", table.die === 1, `die=${table.die}`);
  check("rolls reset to 0", table.rolls === 0, `rolls=${table.rolls}`);
}

// ---------- 5b.1: quiz deck gate ----------
function quizTable() {
  const host = crypto.randomUUID();
  const table = emptyTable(host, "Kiren", now);
  const human2 = crypto.randomUUID();
  addSeat(table, human2, "Rita", now);
  addBots(table, 1, now);
  table.chest = { id: 1, game: "quiz", seed: 7, startedAt: now, doneAt: null, result: "", ready: [], playAt: null, prize: null };
  return { table, host, human2 };
}
{
  // Only one human reports — the other never does. The deck must still
  // be dealt, and it must exclude the reporting player's seen IDs.
  const { table, host } = quizTable();
  const seenA = [quizBank[0].id, quizBank[1].id, quizBank[2].id];
  noteQuizReport(table, host, seenA);
  await ensureQuizDeck(table);
  check("quiz deck dealt even though a human never reported", (table.chest?.questions?.length ?? 0) === QUIZ_DECK, `questions=${table.chest?.questions?.length}`);
  const dealtIds = new Set((table.chest?.questions ?? []).map((q) => q.id));
  check("quiz deck excludes the reporting player's seen IDs", seenA.every((id) => !dealtIds.has(id)), [...dealtIds].slice(0, 3).join(","));
  const firstDeal = JSON.stringify(table.chest?.questions);
  await ensureQuizDeck(table);
  check("quiz deck dealt once (second ensure is a no-op)", JSON.stringify(table.chest?.questions) === firstDeal);
}
{
  // Both humans report: both sets of seen IDs are excluded.
  const { table, host, human2 } = quizTable();
  const seenA = [quizBank[0].id, quizBank[1].id];
  const seenB = [quizBank[3].id, quizBank[4].id];
  noteQuizReport(table, host, seenA);
  noteQuizReport(table, human2, seenB);
  await ensureQuizDeck(table);
  const dealtIds = new Set((table.chest?.questions ?? []).map((q) => q.id));
  check("quiz deck dealt when all humans reported", (table.chest?.questions?.length ?? 0) === QUIZ_DECK);
  check("quiz deck excludes every reported seen ID", [...seenA, ...seenB].every((id) => !dealtIds.has(id)));
}

// ---------- 5b.1: spelling deck gate ----------
function spellingTable() {
  const host = crypto.randomUUID();
  const table = emptyTable(host, "Kiren", now);
  const human2 = crypto.randomUUID();
  addSeat(table, human2, "Rita", now);
  addBots(table, 1, now);
  table.chest = { id: 2, game: "spelling", seed: 9, startedAt: now, doneAt: null, result: "", ready: [], playAt: null, prize: null };
  return { table, host, human2 };
}
{
  const { table, host } = spellingTable();
  const seenA = [spellingBank[0].id, spellingBank[1].id];
  noteSpellingReport(table, host, seenA);
  await ensureSpellingDeck(table);
  check("spelling deck dealt even though a human never reported", (table.chest?.questions?.length ?? 0) === QUIZ_DECK, `questions=${table.chest?.questions?.length}`);
  const dealtIds = new Set((table.chest?.questions ?? []).map((q) => q.id));
  check("spelling deck excludes the reporting player's seen IDs", seenA.every((id) => !dealtIds.has(id)));
  const firstDeal = JSON.stringify(table.chest?.questions);
  await ensureSpellingDeck(table);
  check("spelling deck dealt once (second ensure is a no-op)", JSON.stringify(table.chest?.questions) === firstDeal);
}

// ---------- 5b.2: score submission retry ----------
{
  // Stub fetch BEFORE importing api.ts: fail once, then succeed.
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) throw new Error("network down");
    return { ok: true, json: async () => ({ room: null, serverNow: 0 }) };
  };
  const { submitChestScore } = await import("../src/api.ts");
  const started = Date.now();
  const result = await submitChestScore("ABCD", crypto.randomUUID(), { native: 100, text: "100%" });
  check("score retry: transient failure then success resolves", result !== null && typeof result === "object", `calls=${calls}`);
  check("score retry: exactly 2 attempts for one transient failure", calls === 2, `calls=${calls}`);
  check("score retry: ~500ms between attempts", Date.now() - started >= 450, `${Date.now() - started}ms`);
}
{
  // Always failing: 3 attempts, then the error still surfaces.
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("network down");
  };
  const { submitChestScore } = await import("../src/api.ts");
  let threw = null;
  try {
    await submitChestScore("ABCD", crypto.randomUUID(), { native: 100, text: "100%" });
  } catch (error) {
    threw = error;
  }
  check("score retry: all attempts failing still throws", threw instanceof Error, String(threw));
  check("score retry: exactly 3 attempts before giving up", calls === 3, `calls=${calls}`);
}
{
  // A 4xx is the server saying no: no retry, fails straight away.
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: false, status: 400, json: async () => ({ error: "That score didn't look right." }) };
  };
  const { submitChestScore } = await import("../src/api.ts");
  let threw = null;
  try {
    await submitChestScore("ABCD", crypto.randomUUID(), { native: -1, text: "-1" });
  } catch (error) {
    threw = error;
  }
  check("score retry: 4xx fails without retrying", threw instanceof Error && calls === 1, `calls=${calls} error=${String(threw)}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
