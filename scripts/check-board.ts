import assert from "node:assert/strict";
import { ACTIVE_IDS } from "../src/shared/party.ts";
import {
  COUNTER_COLORS,
  SPACES,
  addSeat,
  apply,
  CHEST_COUNT_MS,
  CHEST_PRIZE_HOLD_MS,
  CHEST_READY_TIMEOUT_MS,
  CHEST_SPIN_MS,
  buildChoices,
  addBots,
  awardChest,
  botQuizScore,
  chestReel,
  emptyTable,
  netWorth,
  nextChestRecent,
  pickChestGame,
  quizBotDelay,
  rentAmount,
  faceFromByte,
  spaceIndex,
  spotCell,
  tick,
  type Table,
} from "../src/shared/board.ts";
import bank from "../src/shared/quiz-bank.json" with { type: "json" };
import spellingBank from "../src/shared/spelling-bank.json" with { type: "json" };
import { loadFreshQuestions, parseTriviaResults, pickQuizDeck, presentQuestion, type QuizQuestion } from "../src/shared/quiz.ts";
import type { SpellingWord } from "../src/shared/spelling.ts";

assert.equal(SPACES.length, 32);
assert.equal(SPACES.filter((space) => space.kind === "chest").length, 2);
assert.equal(SPACES.filter((space) => space.kind === "fortune").length, 1);
assert.equal(SPACES.filter((space) => space.kind === "tax").length, 2);
assert.equal(SPACES[0].name, "Start");
assert.equal(SPACES[1].name, "Brixton");
assert.equal(SPACES[2].name, "Party Chest");
assert.equal(SPACES[3].name, "Delhi");
assert.equal(SPACES[8].name, "Fortune");
assert.equal(SPACES[9].name, "Punjab");
assert.equal(SPACES[10].name, "Tax");
assert.equal(SPACES[11].name, "Berlin");
assert.equal(SPACES[16].name, "Walkies");
assert.equal(SPACES[17].name, "Istanbul");
assert.equal(SPACES[18].name, "Party Chest");
assert.equal(SPACES[19].name, "Wapping");
assert.equal(SPACES[24].name, "Auction");
assert.equal(SPACES[25].name, "Paris");
assert.equal(SPACES[26].name, "Tax");
assert.equal(SPACES[27].name, "Hong Kong");
assert.equal(SPACES[31].name, "Radlett");
const slots = SPACES.map((_, index) => spotCell(index));
assert.equal(new Set(slots.map((slot) => `${slot.column},${slot.row}`)).size, 32);
assert.deepEqual(spotCell(0), { column: 1, row: 9 });
assert.deepEqual(spotCell(8), { column: 1, row: 1 });
assert.deepEqual(spotCell(16), { column: 9, row: 1 });
assert.deepEqual(spotCell(24), { column: 9, row: 9 });
assert.equal(faceFromByte(0), 1);
assert.equal(faceFromByte(5), 6);
assert.equal(faceFromByte(6), 1);
assert.equal(faceFromByte(251), 6);
assert.equal(faceFromByte(252), null);
assert.equal(faceFromByte(255), null);
assert.deepEqual(ACTIVE_IDS, ["marble", "draw", "bugs", "fast", "numbers", "count", "change", "prompt", "pattern", "holdtime", "memgrid", "quiz", "spelling"]); // swipe parked 2026-12-09; change added 2026-12-09

const stay = () => 0.99;
const now = 1_000_000;

function table(): Table {
  const next = emptyTable("a", "Ada", now);
  addSeat(next, "b", "Bea", now);
  apply(next, "a", { type: "start" }, now, stay);
  return next;
}

const game = table();
assert.equal(game.seats[0]?.cash, 1000);
assert.equal(game.seats[1]?.cash, 1050);
apply(game, "a", { type: "roll" }, now, () => 0);
assert.equal(game.seats[0]?.pos, 1);
assert.equal(game.phase, "buy");
apply(game, "a", { type: "buy" }, now, stay);
assert.equal(game.lots[1]?.owner, "a");
assert.equal(game.seats[0]?.cash, 900);
assert.equal(netWorth(game, game.seats[0]!), 1000);
assert.equal(game.turn, 1);

apply(game, "b", { type: "roll" }, now, () => 0);
assert.equal(game.seats[1]?.cash, 1040);
assert.equal(game.seats[0]?.cash, 910);
assert.equal(rentAmount(game, 1), 10);

game.lots[3]!.owner = "a";
game.turn = 1;
game.phase = "turn";
game.locked = false;
game.seats[1]!.pos = 0;
apply(game, "b", { type: "roll" }, now, () => 0);
assert.equal(rentAmount(game, 1), 20);
assert.equal(game.seats[1]?.cash, 1020);
game.lots[12]!.owner = "a";
assert.equal(rentAmount(game, 12), 30);
game.lots[14]!.owner = "a";
assert.equal(rentAmount(game, 12), 60);
game.lots[15]!.owner = "a";
assert.equal(rentAmount(game, 12), 90);

const owned = table();
owned.lots[1]!.owner = "a";
owned.lots[1]!.buildings = 2;
assert.equal(rentAmount(owned, 1), 110);
const harbor = spaceIndex("public", "Aldi");
const railway = spaceIndex("public", "Tesco");
owned.lots[harbor]!.owner = "b";
owned.lots[railway]!.owner = "b";
assert.equal(rentAmount(owned, harbor), 70);

const loop = table();
loop.seats[0]!.pos = 30;
apply(loop, "a", { type: "roll" }, now, () => 1 / 6);
assert.equal(loop.seats[0]?.pos, 0);
assert.equal(loop.phase, "spin"); // Go pause: lands on Go before collecting
assert.equal(loop.seats[0]?.cash, 1000);
tick(loop, now + 4000, []);
assert.equal(loop.seats[0]?.cash, 1200);

const six = table();
apply(six, "a", { type: "roll" }, now, () => 0.99);
assert.equal(six.die, 6);
assert.equal(six.phase, "buy");
apply(six, "a", { type: "pass" }, now, stay);
assert.equal(six.held, true);
assert.equal(six.locked, false);
assert.equal(six.turn, 0);

const jail = table();
jail.seats[0]!.pos = 15;
apply(jail, "a", { type: "roll" }, now, () => 0);
assert.equal(jail.seats[0]?.pos, spaceIndex("jail"));
assert.equal(jail.seats[0]?.jail, 3);
assert.equal(jail.seats[0]?.justJailed, true);
assert.equal(jail.turn, 0);
assert.equal(jail.log.some((line) => /went on walkies|take Arlo|dog walker/.test(line)), false);
apply(jail, "a", { type: "jailStay" }, now, stay);
assert.match(jail.log[0] ?? "", /takes Arlo/);
assert.equal(jail.turn, 1);
jail.phase = "turn";
jail.locked = false;
jail.seats[1]!.pos = 0;
apply(jail, "b", { type: "roll" }, now, () => 0);
apply(jail, "b", { type: "pass" }, now, stay);
assert.match(jail.log.join(" "), /is on walkies \(3 turns left\)/);
assert.equal(jail.seats[0]?.jail, 2);
assert.notEqual(jail.turn, 0);

const poor = table();
poor.seats[0]!.cash = 0;
poor.lots[1]!.owner = "b";
apply(poor, "a", { type: "roll" }, now, () => 0);
assert.equal(poor.seats[0]?.out, true);
assert.equal(poor.lots[1]?.owner, "b");
assert.equal(poor.phase, "over");

const seller = table();
seller.lots[1]!.owner = "a";
seller.lots[1]!.buildings = 1;
seller.phase = "turn";
seller.locked = false;
seller.turn = 0;
apply(seller, "a", { type: "sell", space: 1 }, now, stay);
assert.equal(seller.lots[1]?.owner, null);
assert.equal(seller.seats[0]?.cash, 1000 + 120); // Brixton £100 + 1 building £50 = £150, sells at 80% = £120.

const chest = table();
chest.phase = "chest";
chest.chest = { id: 1, game: "draw", seed: 1, startedAt: now, doneAt: null, result: "", ready: ["a", "b"], playAt: now, prize: 200 };
awardChest(chest, [
  { playerId: "a", native: 400, text: "400 ms" },
  { playerId: "b", native: 220, text: "220 ms" },
], now);
assert.equal(chest.phase, "chest-done");
assert.equal(chest.seats[1]?.cash, 1050 + 200);
assert.equal(chest.seats[1]?.chestWins, 1);
assert.equal(chest.seats[0]?.cash, 1000);
assert.match(chest.chest?.result ?? "", /£200/);
assert.match(chest.log[0] ?? "", /£200/);

const tied = table();
tied.phase = "chest";
tied.chest = { id: 2, game: "draw", seed: 1, startedAt: now, doneAt: null, result: "", ready: ["a", "b"], playAt: now, prize: 150 };
const tiedA = tied.seats[0]!.cash;
const tiedB = tied.seats[1]!.cash;
awardChest(tied, [
  { playerId: "a", native: 10, text: "10" },
  { playerId: "b", native: 10, text: "10" },
], now);
assert.equal(tied.seats[0]?.cash, tiedA + 150);
assert.equal(tied.seats[1]?.cash, tiedB + 150);
assert.match(tied.log[0] ?? "", /£150/);

const rolling = table();
rolling.phase = "chest";
rolling.chest = { id: 3, game: "fast", seed: 1, startedAt: now, doneAt: null, result: "", ready: ["b"], playAt: null, prize: null };
apply(rolling, "a", { type: "ready" }, now, () => 0.5);
assert.equal(rolling.chest?.prize, 150);
assert.equal(rolling.chest?.playAt, now + CHEST_SPIN_MS + CHEST_PRIZE_HOLD_MS + CHEST_COUNT_MS);
assert.equal(chestReel(0, 200).value, 100);
assert.equal(chestReel(CHEST_SPIN_MS, 100).value, 100);
assert.equal(chestReel(CHEST_SPIN_MS, 150).value, 150);
assert.equal(chestReel(CHEST_SPIN_MS, 200).value, 200);

// Ready phase timeout: if a player never taps Ready, playAt stays null and
// the game would sit in phase "chest" forever. After the timeout the game
// starts anyway, so it can never stall here.
const readyStall = table();
readyStall.phase = "chest";
readyStall.chest = { id: 4, game: "quiz", seed: 1, startedAt: now, doneAt: null, result: "", ready: ["b"], playAt: null, prize: null };
tick(readyStall, now, []);
assert.equal(readyStall.chest?.playAt, null);
tick(readyStall, now + CHEST_READY_TIMEOUT_MS + 1000, []);
assert.notEqual(readyStall.chest?.playAt, null);
assert.notEqual(readyStall.chest?.prize, null);
assert.equal(readyStall.chest?.playAt, now + CHEST_READY_TIMEOUT_MS + 1000 + CHEST_SPIN_MS + CHEST_PRIZE_HOLD_MS + CHEST_COUNT_MS);

const goal = table();
goal.settings.goal = 3000;
goal.seats[0]!.cash = 2800;
goal.seats[0]!.pos = 30;
apply(goal, "a", { type: "roll" }, now, () => 1 / 6);
tick(goal, now + 4000, []); // Go pause collects, then goal ends it
assert.equal(goal.phase, "over");
assert.equal(goal.winnerId, "a");

const cap = table();
cap.settings.rounds = 1;
cap.turn = 1;
cap.phase = "turn";
cap.locked = false;
cap.lots[1]!.owner = "b";
apply(cap, "b", { type: "roll" }, now, () => 0);
assert.equal(cap.phase, "over");

const slow = table();
slow.turnStartedAt = now - 46000;
assert.equal(tick(slow, now, [], () => 1), true);
assert.equal(slow.seats[0]?.pos, 1);
assert.equal(slow.seats[0]?.out, false);
const broke = table();
broke.seats[0]!.cash = 50;
broke.seats[0]!.pos = 0;
apply(broke, "a", { type: "roll" }, now, () => 0);
assert.equal(broke.phase, "turn");
assert.equal(broke.turn, 1);
assert.match(broke.log.join(" "), /too poor for/);
const reds = table();
reds.lots[28]!.owner = "a";
reds.lots[30]!.owner = "a";
reds.lots[31]!.owner = "a";
reds.seats[0]!.cash = 1000;
assert.equal(rentAmount(reds, 28), 220);
assert.equal(rentAmount(reds, 31), 220);
apply(reds, "a", { type: "build", space: 28 }, now, stay);
assert.equal(reds.lots[28]?.buildings, 1);
assert.equal(rentAmount(reds, 28), 420);
assert.equal(rentAmount(reds, 30), 220);
assert.equal(rentAmount(reds, 31), 220);

const taxed = table();
taxed.seats[0]!.pos = 9;
apply(taxed, "a", { type: "roll" }, now, () => 0);
assert.equal(taxed.seats[0]?.pos, 10);
assert.equal(taxed.seats[0]?.cash, 975);
assert.equal(taxed.tax, 50);
assert.match(taxed.log[0] ?? "", /paid £25 tax/);
taxed.turn = 0;
taxed.phase = "turn";
taxed.locked = false;
taxed.seats[0]!.pos = 25;
apply(taxed, "a", { type: "roll" }, now, () => 0);
assert.equal(taxed.seats[0]?.pos, 26);
assert.equal(taxed.seats[0]?.cash, 925);
assert.equal(taxed.tax, 75);

const found = table();
found.seats[0]!.pos = 7;
const draws = [0, 0, 0.1];
let drawAt = 0;
apply(found, "a", { type: "roll" }, now, () => draws[drawAt++] ?? 0);
assert.equal(found.seats[0]?.pos, 8);
assert.equal(found.seats[0]?.cash, 1025);
assert.match(found.fortune?.text ?? "", /found £25/);

const tight = table();
tight.settings.sellToSurvive = true;
tight.settings.floor = -250;
tight.seats[0]!.cash = 0;
tight.seats[0]!.pos = 30;
tight.lots[31] = { owner: "b", buildings: 3 };
tight.lots[25] = { owner: "a", buildings: 0 };
apply(tight, "a", { type: "roll" }, now, () => 0);
assert.equal(tight.phase, "debt");
assert.equal(tight.seats[0]?.out, false);

const open = table();
open.settings.floor = null;
open.seats[0]!.cash = 0;
open.seats[0]!.pos = 30;
open.lots[31] = { owner: "b", buildings: 2 };
open.lots[25] = { owner: "a", buildings: 0 };
open.lots[27] = { owner: "a", buildings: 0 };
open.lots[28] = { owner: "a", buildings: 0 };
apply(open, "a", { type: "roll" }, now, () => 0);
assert.equal(open.seats[0]?.out, false);
assert.equal(open.seats[0]?.cash, -870);
assert.notEqual(open.phase, "debt");

const colors = emptyTable("a", "Ada", now);
addSeat(colors, "b", "Bea", now);
assert.notEqual(colors.seats[0]?.hue, colors.seats[1]?.hue);
const purple = COUNTER_COLORS[4].hue;
apply(colors, "a", { type: "color", hue: purple }, now, () => 0);
assert.equal(colors.seats[0]?.hue, purple);
assert.throws(() => apply(colors, "b", { type: "color", hue: purple }, now, () => 0), /taken/);
apply(colors, "a", { type: "start" }, now, () => 0);
assert.equal(colors.seats.find((seat) => seat.id === "a")?.hue, purple);

const auc = table();
auc.lots[1]!.owner = "a";
auc.lots[3]!.owner = "b";
auc.seats[0]!.pos = 23;
apply(auc, "a", { type: "roll" }, now, () => 0);
assert.equal(auc.phase, "auction");
auc.held = true;
assert.equal(auc.auction?.step, "lander");
apply(auc, "a", { type: "auctionSelect", space: 1 }, now, stay);
apply(auc, "a", { type: "auctionConfirm" }, now, stay);
assert.equal(auc.auction?.step, "partner");
apply(auc, "b", { type: "auctionPass" }, now, stay);
assert.equal(auc.auction, null);
assert.equal(auc.lots[1]?.owner, "a");
assert.equal(auc.held, true);
assert.equal(auc.turn, 0);
const swap = table();
swap.lots[1]!.owner = "a";
swap.lots[3]!.owner = "b";
swap.seats[0]!.pos = 23;
const cashA = swap.seats[0]!.cash;
const cashB = swap.seats[1]!.cash;
apply(swap, "a", { type: "roll" }, now, () => 0);
apply(swap, "a", { type: "auctionSelect", space: 1 }, now, stay);
apply(swap, "a", { type: "auctionConfirm" }, now, stay);
apply(swap, "b", { type: "auctionSelect", space: 3 }, now, stay);
apply(swap, "b", { type: "auctionConfirm" }, now, stay);
assert.equal(swap.auction?.step, "accept");
assert.equal(swap.lots[1]?.owner, "a");
apply(swap, "a", { type: "auctionConfirm" }, now, stay);
assert.equal(swap.lots[1]?.owner, "b");
assert.equal(swap.lots[3]?.owner, "a");
assert.equal(swap.seats[0]?.cash, cashA + 100);
assert.equal(swap.seats[1]?.cash, cashB + 100);
assert.match(swap.log[0] ?? "", /trade/);

const started = table();
assert.equal(started.seats[0]?.worthLog.length, 1);
started.phase = "over";
started.winnerId = "a";
apply(started, "b", { type: "again" }, now, () => 0);
assert.equal(started.phase, "turn");
assert.equal(started.seats.length, 2);
assert.equal(started.rolls, 0);
assert.equal(started.tax, 25);
apply(started, "a", { type: "react", text: "Nice one" }, now, () => 0);
assert.equal(started.reacts.at(-1)?.text, "Nice one");
assert.throws(() => apply(started, "a", { type: "react", text: "🔥" }, now + 1000, () => 0), /Wait a moment/);
apply(started, "b", { type: "react", text: "Buy it!" }, now + 1000, () => 0);
assert.equal(started.reacts.at(-1)?.text, "Buy it!");
assert.equal(started.reacts.length, 2);

const againBuild = table();
againBuild.held = true;
againBuild.locked = true;
againBuild.lots[1]!.owner = "a";
againBuild.lots[3]!.owner = "a";
assert.deepEqual(buildChoices(againBuild, "a"), [1, 3]);
againBuild.seats[0]!.cash = 40;
assert.deepEqual(buildChoices(againBuild, "a"), []);

const luck = table();
luck.seats[0]!.pos = 7;
apply(luck, "a", { type: "roll" }, now, () => 3 / 8, () => 1);
assert.match(luck.log[0] ?? "", /in luck/);
assert.notEqual(luck.phase, "chest");

const shop = table();
shop.seats[0]!.pos = 7;
apply(shop, "a", { type: "roll" }, now, () => 1 / 8, () => 1);
assert.equal(shop.phase, "card");
apply(shop, "a", { type: "cardPick", space: 1 }, now, stay);
apply(shop, "a", { type: "cardConfirm" }, now, stay);
assert.equal(shop.lots[1]?.owner, "a");
assert.equal(shop.seats[0]?.cash, 900);
assert.match(shop.log[0] ?? "", /bought Brixton for £100/);

const shopPass = table();
shopPass.seats[0]!.pos = 7;
apply(shopPass, "a", { type: "roll" }, now, () => 1 / 8, () => 1);
apply(shopPass, "a", { type: "cardPass" }, now, stay);
assert.equal(shopPass.phase, "turn");
assert.equal(shopPass.lots[1]?.owner, null);
assert.equal(shopPass.seats[0]?.cash, 1000);

const annex = table();
annex.seats[0]!.pos = 7;
annex.lots[1]!.owner = "a";
apply(annex, "a", { type: "roll" }, now, () => 5 / 8, () => 1);
assert.equal(annex.phase, "card");
apply(annex, "a", { type: "cardPick", space: 1 }, now, stay);
apply(annex, "a", { type: "cardConfirm" }, now, stay);
assert.equal(annex.lots[1]?.annex, 1);
assert.equal(rentAmount(annex, 1), 35);

const plain = table();
plain.settings.partyChest = false;
plain.settings.chestInstead = "gone";
plain.seats[0]!.pos = 1;
apply(plain, "a", { type: "roll" }, now, () => 0, () => 1);
assert.equal(plain.seats[0]?.pos, 2);
assert.notEqual(plain.phase, "chest");

const sixCard = table();
sixCard.seats[0]!.pos = 2;
apply(sixCard, "a", { type: "roll" }, now + 2000, () => 0, () => 6);
assert.equal(sixCard.seats[0]?.pos, 8);
assert.equal(sixCard.phase, "turn");
assert.equal(sixCard.held, true);
assert.match(sixCard.fortune?.text ?? "", /found £25/);
assert.match(sixCard.log[0] ?? "", /found £25/);
assert.equal(sixCard.log.some((line) => line.includes("rolls again")), false);

const sixPick = table();
sixPick.seats[0]!.pos = 2;
apply(sixPick, "a", { type: "roll" }, now + 2000, () => 1 / 8, () => 6);
assert.equal(sixPick.phase, "card");
assert.match(sixPick.log[0] ?? "", /draws Online shop/);

const jailedAuction = table();
jailedAuction.lots[1]!.owner = "a";
jailedAuction.lots[3]!.owner = "b";
jailedAuction.seats[1]!.jail = 3;
jailedAuction.seats[0]!.pos = 23;
apply(jailedAuction, "a", { type: "roll" }, now, () => 0);
// The only rival is on Walkies, so no trade is possible — but the auction
// still opens and the lander explicitly passes, instead of the server
// passing for them on landing.
assert.equal(jailedAuction.phase, "auction");
assert.notEqual(jailedAuction.auction, null);
assert.equal(jailedAuction.auction?.step, "who");
assert.equal(jailedAuction.auction?.landerId, "a");
assert.equal(jailedAuction.lots[1]?.owner, "a");
assert.equal(jailedAuction.lots[3]?.owner, "b");
assert.equal(jailedAuction.log.some((line) => line.includes("passes the auction")), false);
apply(jailedAuction, "a", { type: "auctionPass" }, now, () => 0);
assert.equal(jailedAuction.phase, "turn");
assert.equal(jailedAuction.auction, null);
assert.match(jailedAuction.log.join(" "), /passes\. The auction ends/);

const bots = emptyTable("a", "Ada", now);
addSeat(bots, "b", "Bea", now);
addBots(bots, 2, now);
assert.equal(bots.seats.filter((seat) => seat.bot).length, 2);
apply(bots, "a", { type: "start" }, now, stay);
const botTurn = bots.seats.findIndex((seat) => seat.bot);
bots.turn = botTurn;
bots.phase = "turn";
bots.locked = false;
bots.held = false;
bots.turnStartedAt = now - 4000;
assert.equal(tick(bots, now, [], () => 1), true);
assert.notEqual(bots.seats[botTurn]?.pos, 0);

const quizBank = bank as QuizQuestion[];
assert.ok(quizBank.length >= 500);
const quizIds = new Set<string>();
const quizTexts = new Set<string>();
for (const question of quizBank) {
  assert.equal(quizIds.has(question.id), false);
  assert.equal(quizTexts.has(question.question), false);
  quizIds.add(question.id);
  quizTexts.add(question.question);
  assert.equal(question.answers.length, 4);
  assert.equal(new Set(question.answers).size, 4);
  assert.equal(question.correct, 0);
}
const firstDeck = pickQuizDeck(quizBank, [], [], 18, () => 0.3);
const secondDeck = pickQuizDeck(quizBank, firstDeck.questions.map((question) => question.id), [], 18, () => 0.3);
const firstIds = new Set(firstDeck.questions.map((question) => question.id));
assert.equal(secondDeck.questions.some((question) => firstIds.has(question.id)), false);
const wrapped = pickQuizDeck(quizBank, quizBank.map((question) => question.id), [], 4, () => 0.2);
assert.equal(wrapped.wrapped, true);
assert.equal(wrapped.questions.length, 4);
const shown = presentQuestion(quizBank[0]!, 7);
assert.equal(shown.choices.length, 4);
assert.equal(shown.choices[shown.correctIndex], quizBank[0]!.answers[0]);
assert.deepEqual(presentQuestion(quizBank[0]!, 7).choices, shown.choices);

const decoded = parseTriviaResults({
  results: [{
    type: "multiple",
    category: "Science",
    question: "What is &quot;H2O&quot;?",
    correct_answer: "Water",
    incorrect_answers: ["Gold", "Salt", "Sand"],
  }],
});
assert.equal(decoded[0]?.question, 'What is "H2O"?');
assert.equal(decoded[0]?.correct, 0);
const failedFetch = await loadFreshQuestions(() => Promise.reject(new Error("down")), 50);
assert.deepEqual(failedFetch, []);
const slowFetch = await loadFreshQuestions((_url, init) => new Promise((_resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("too slow")), 500);
  init?.signal?.addEventListener("abort", () => {
    clearTimeout(timer);
    reject(new Error("aborted"));
  });
}), 40);
assert.deepEqual(slowFetch, []);

const steady = botQuizScore("bot-1", 10, () => 0.1);
assert.equal(steady.native, 10);
assert.equal(steady.text, "10 correct");
const timedOut = botQuizScore("bot-1", 20, () => 0.1);
assert.ok(timedOut.native < 20);
assert.ok(timedOut.native > 0);
const delay = quizBotDelay("bot-1");
assert.equal(delay, quizBotDelay("bot-1"));
assert.ok(delay >= 14000 && delay < 26000);

const tie = emptyTable("a", "Ada", now);
addBots(tie, 1, now);
tie.phase = "chest";
tie.chest = { id: 1, game: "quiz", seed: 1, startedAt: now, doneAt: null, result: "", ready: [], playAt: now, prize: 200 };
tie.seats.push({ ...tie.seats[0]!, id: "c", name: "Cleo", cash: 500 });
for (const seat of tie.seats) seat.cash = 500;
awardChest(tie, [
  { playerId: "a", native: 6, text: "6 correct" },
  { playerId: "bot-1", native: 6, text: "6 correct" },
  { playerId: "c", native: 2, text: "2 correct" },
], now);
assert.equal(tie.seats.find((seat) => seat.id === "a")?.cash, 700);
assert.equal(tie.seats.find((seat) => seat.id === "bot-1")?.cash, 700);
assert.equal(tie.seats.find((seat) => seat.id === "c")?.cash, 500);
assert.match(tie.chest?.result ?? "", /Ada and Rita/);
assert.equal(tie.phase, "chest-done");
const awarded = tie.chestScores.map((score) => score.playerId).sort();
tick(tie, now + 5000, [], () => 1);
assert.deepEqual(tie.chestScores.map((score) => score.playerId).sort(), awarded);

const pool = ["fast", "draw", "bugs", "quiz"] as const;
let seed = 1;
const rng = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const counts = { fast: 0, draw: 0, bugs: 0, quiz: 0 };
for (let i = 0; i < 8000; i += 1) counts[pickChestGame(pool, ["fast", "draw"], rng)] += 1;
assert.ok(counts.fast < counts.draw);
assert.ok(counts.draw < counts.bugs);
assert.ok(Math.abs(counts.fast / counts.bugs - 0.25) < 0.06);
assert.ok(Math.abs(counts.draw / counts.bugs - 0.5) < 0.08);
assert.deepEqual(nextChestRecent([], "quiz"), ["quiz"]);
assert.deepEqual(nextChestRecent(["quiz"], "fast"), ["fast", "quiz"]);

const spelling = spellingBank as SpellingWord[];
assert.ok(spelling.length >= 500);
const spellIds = new Set<string>();
const spellWords = new Set<string>();
const levels = new Set(["easy", "medium", "hard"]);
for (const row of spelling) {
  assert.equal(spellIds.has(row.id), false, row.id);
  assert.equal(spellWords.has(row.word), false, row.word);
  spellIds.add(row.id);
  spellWords.add(row.word);
  assert.equal(levels.has(row.level), true, row.word);
  assert.equal(row.wrong.length, 3, row.word);
  assert.equal(new Set(row.wrong).size, 3, row.word);
  for (const wrong of row.wrong) {
    assert.notEqual(wrong, row.word, row.word);
    assert.equal(/^[a-z]+$/.test(wrong), true, `${row.word} -> ${wrong}`);
  }
  assert.equal(/^[a-z]+$/.test(row.word), true, row.word);
  assert.ok(row.hint.trim().length >= 3, row.word);
  assert.equal(row.hint.toLowerCase().includes(row.word), false, row.word);
}

console.log("board checks ok");
