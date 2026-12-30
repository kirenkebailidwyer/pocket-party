import { ACTIVE_IDS, GAMES, changeNative, decodeGuesses, encodeGuesses, isActiveId, moneyLayouts, roundDuration, type GameId } from "./party.ts";
import type { QuizQuestion } from "./quiz.ts";

export const TURN_MS = 45000;
export const CHEST_GRACE_MS = 15000;
export const START_SALARY = 200;
export const JAIL_FINE = 150;
export const CHEST_PRIZES = [100, 150, 200] as const;
export const CHEST_SPIN_MS = 2200;
export const CHEST_PRIZE_HOLD_MS = 800;
export const CHEST_COUNT_MS = 3000;
// Ready phase timeout: if not everyone has tapped Ready within this long
// after the chest opens, start anyway. Without it, a player who never taps
// Ready leaves playAt unset and the game sits in phase "chest" forever —
// no game starts, no scores, no award, no winner, no resume.
export const CHEST_READY_TIMEOUT_MS = 15000;
export const TRADE_BONUS = 100;
export const PUBLIC_RENT = 35;
export const GO_PAUSE_MS = 3600;
export const SPIN_GOLD_MS = CHEST_SPIN_MS + CHEST_PRIZE_HOLD_MS; // Party Chest selector timing exactly
export const SPIN_LAND_MS = 2600; // arrow slows down and lands
export const SPIN_FLASH_MS = 2500; // winning section flashes before announcement
export const SPIN_RESULT_MS = 3000;
export const SPIN_SECTIONS = [
  { id: "cash350", label: "+£350", kind: "white" },
  { id: "payeach", label: "PAY £50 EACH", kind: "red" },
  { id: "doublerent", label: "×2 RENT", kind: "white" },
  { id: "walkies", label: "JAIL", kind: "red" },
  { id: "gold", label: "GOLD", kind: "gold" },
  { id: "doublepaid", label: "×2 PAID", kind: "red" },
  { id: "freebuild", label: "FREE BUILD", kind: "white" },
] as const;
export const GOLD_PRIZES = [
  { id: "rentShield", label: "RENT SHIELD", detail: "Immune from rent · 5 turns" },
  { id: "cash500", label: "+£500", detail: "Cash from the bank" },
  { id: "super", label: "SUPER EXTENSION", detail: "+£250 rent on a property" },
  { id: "stealShield", label: "STEAL SHIELD", detail: "Immune from steal · 5 turns" },
  { id: "cash1000", label: "+£1,000", detail: "Cash from the bank" },
  { id: "walkiesCard", label: "GET OUT OF JAIL", detail: "Next jail costs £0" },
] as const;
export function spinSectionForRoll(r: number): number {
  // White 45% (15 each), red 40% (13.33 each), gold 15%.
  const weights = [15, 40/3, 15, 40/3, 15, 40/3, 15];
  let x = Math.max(0, Math.min(0.999999, r)) * 100;
  for (let i=0;i<weights.length;i++){ x -= weights[i]; if (x < 0) return i; }
  return 6;
}
export function spaceBand(space: Space): string {
  if (space.kind === "city") return GROUP_INK[space.group];
  if (space.kind === "public") return SHOP_COLORS[space.name]?.c ?? "#e8c15a";
  return "#1c1424";
}
export type Floor = -250 | -500 | -1000 | null;
export type ChestInstead = "fortune" | "tax" | "gone";

export type Group = "green" | "sky" | "pink" | "orange" | "teal" | "brown" | "purple" | "red";
export type Goal = 3000 | 5000 | 7000;
export type RoundCap = 0 | 30 | 50;
export type Phase = "lobby" | "turn" | "buy" | "debt" | "auction" | "offer" | "bids" | "pick" | "card" | "chest" | "chest-done" | "spin" | "over";

export type Space =
  | { kind: "start" | "fortune" | "jail" | "auction" | "chest" | "tax"; name: string }
  | { kind: "city"; name: string; group: Group; price: number; rent: [number, number, number, number]; build: number }
  | { kind: "public"; name: string; price: number };

const city = (name: string, group: Group, price: number, rent: [number, number, number, number], build: number): Space => ({ kind: "city", name, group, price, rent, build });
const pub = (name: string, price: number): Space => ({ kind: "public", name, price });
const mark = (kind: "start" | "fortune" | "jail" | "auction" | "chest" | "tax", name: string): Space => ({ kind, name });

export const SPACES: Space[] = [
  mark("start", "Start"),
  city("Brixton", "green", 100, [10, 50, 110, 180], 50),
  mark("chest", "Party Chest"),
  city("Hackney", "green", 100, [10, 50, 110, 180], 50),
  city("Leeds", "sky", 130, [15, 85, 225, 345], 70),
  pub("Aldi", 100),
  city("Liverpool", "sky", 150, [15, 105, 275, 395], 80),
  city("Manchester", "sky", 150, [15, 105, 275, 395], 80),
  mark("fortune", "Fortune"),
  city("Newcastle", "pink", 170, [20, 100, 160, 400], 90),
  mark("tax", "Tax"),
  city("York", "pink", 180, [20, 110, 220, 440], 100),
  city("Newport", "orange", 200, [30, 170, 280, 660], 120),
  pub("Tesco", 150),
  city("Swansea", "orange", 200, [30, 180, 290, 660], 120),
  city("Cardiff", "orange", 200, [30, 180, 290, 660], 120),
  mark("jail", "Jail"),
  city("Birmingham", "teal", 250, [35, 200, 320, 590], 140),
  mark("chest", "Party Chest"),
  city("Stoke", "teal", 250, [35, 200, 320, 590], 140),
  city("Watford", "brown", 300, [40, 270, 420, 840], 170),
  pub("Waitrose", 200),
  city("Surrey", "brown", 300, [40, 270, 420, 840], 170),
  city("Essex", "brown", 300, [40, 270, 420, 840], 170),
  mark("auction", "Auction"),
  city("Glasgow", "purple", 350, [45, 235, 445, 745], 200),
  mark("tax", "Tax"),
  city("Edinburgh", "purple", 350, [50, 235, 445, 745], 200),
  city("Fulham", "red", 420, [70, 420, 720, 1120], 200),
  pub("M&S", 250),
  city("Richmond", "red", 420, [70, 420, 720, 1120], 200),
  city("Chelsea", "red", 450, [80, 470, 870, 1220], 200),
];

export const GROUP_INK: Record<Group, string> = {
  green: "#1fa85a",
  sky: "#1a8fd4",
  pink: "#e84380",
  orange: "#ef7a12",
  teal: "#0e9e98",
  brown: "#b06a32",
  purple: "#8a4fd6",
  red: "#e03131",
};

/** Postcard board band colours: the game's hues pushed brighter and more
 *  saturated, exactly as in the chosen Postcard mock-up. Used only for the
 *  price band on board tiles; deal/auction cards keep GROUP_INK. */
export const GROUP_BAND: Record<Group, string> = {
  green: "#2eb85c",
  sky: "#1f9be0",
  pink: "#f04e98",
  orange: "#f57d1d",
  teal: "#12b5a5",
  brown: "#c47b33",
  purple: "#9061e8",
  red: "#ef3f36",
};

/** Pale tint of each set colour for the top price bar on city tiles
 *  (screenshot style, Kiren 2026-12-22): exactly color-mix(in srgb,
 *  GROUP_INK 38%, white), precomputed because older TV browsers have
 *  no color-mix support. */
export const GROUP_PALE: Record<Group, string> = {
  green: "#aadec0",
  sky: "#a8d4ef",
  pink: "#f6b8cf",
  orange: "#f9cca5",
  teal: "#a3dad8",
  brown: "#e1c6b1",
  purple: "#d3bcef",
  red: "#f3b1b1",
};

/** Region each colour set builds (Kiren 2026-12-30): completing a set
 *  announces "[player] has built [region]!". */
export const GROUP_REGION: Record<Group, string> = {
  green: "London",
  sky: "The North West",
  pink: "The North East",
  orange: "Wales",
  teal: "The Midlands",
  brown: "Greater London",
  purple: "Scotland",
  red: "West London",
};

/** Each shop's OWN colour — the exact fills of the little shop icons in
 *  the game: Aldi yellow, Tesco blue, Waitrose green, M&S dark green.
 *  `ink` is what stays readable on top of that colour. */
export const SHOP_COLORS: Record<string, { c: string; ink: string }> = {
  Aldi: { c: "#f5c400", ink: "#1c1424" },
  Tesco: { c: "#1a73e8", ink: "#ffffff" },
  Waitrose: { c: "#b6e23a", ink: "#1c1424" },
  "M&S": { c: "#1b6b3a", ink: "#ffffff" },
};

/** Unbiased 1–6. Bytes 252–255 are rejected so each face has exactly 42 values. */
export function faceFromByte(value: number): number | null {
  if (value < 0 || value > 255 || value >= 252) return null;
  return (value % 6) + 1;
}

export function fairDie(): number {
  const buf = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const face = faceFromByte(buf[0] ?? 255);
    if (face) return face;
  }
}

export const COUNTER_COLORS = [
  { id: "red", label: "Red", hue: "#e53935", ink: "#1c1424" },
  { id: "yellow", label: "Yellow", hue: "#f5c400", ink: "#1c1424" },
  { id: "green", label: "Green", hue: "#2eaf4a", ink: "#1c1424" },
  { id: "blue", label: "Blue", hue: "#1a73e8", ink: "#ffffff" },
  { id: "purple", label: "Purple", hue: "#8e44d6", ink: "#ffffff" },
  // Sixth colour: TV Mode seats six players (normal game stays max four).
  { id: "orange", label: "Orange", hue: "#f2762e", ink: "#1c1424" },
] as const;
const HUES = COUNTER_COLORS.map((color) => color.hue);

/** Readable text colour on a player's counter colour (rent rectangle):
 *  white only on blue/purple, dark ink on the rest. */
export function counterInk(hue: string): string {
  return COUNTER_COLORS.find((color) => color.hue === hue)?.ink ?? "#1c1424";
}

const STARTING = [1000, 1050, 1100, 1150, 1200, 1250];

export type Seat = {
  id: string;
  name: string;
  joinedAt: number;
  lastSeen: number;
  cash: number;
  pos: number;
  jail: number;
  /** Consecutive doubles rolled on this player's own turn (two-dice mode only). Three in a row sends them to Jail. */
  doubles: number;
  freeCard: boolean;
  missed: number;
  out: boolean;
  justJailed: boolean;
  hue: string;
  chestWins: number;
  /** End-of-game award stats, tracked live through the game. */
  rentPaid: number;
  rentCollected: number;
  spacesMoved: number;
  fortuneDrawn: number;
  taxLands: number;
  walkiesTrips: number;
  walkiesTurns: number;
  chestStreak: number;
  bestChestStreak: number;
  /** Rent payments of £100 or more (one third of a Jinx misfortune). */
  bigRentCount: number;
  biggestRentPaid: number;
  biggestRentSpace: number | null;
  housesBuilt: number;
  worthLog: number[];
  // One short note per worthLog point: the biggest money event involving
  // this player around that round (e.g. "Kiren paid £420 rent to Rita."),
  // used for the spike bubbles on the end graph. "" when nothing notable.
  worthNote: string[];
  bot?: boolean;
  rentShield?: number;
  stealShield?: number;
  doubleRent?: number;
  doublePaid?: boolean;
  walkiesCards?: number;
  spinDecade?: number;
  spinRound?: number;
};

export type Lot = { owner: string | null; buildings: number; annex?: number; summer?: boolean; super?: number };
export type CardKind = "shop" | "heist" | "swap" | "annex" | "summer";
export type FortuneState =
  | { text: string }
  | { text: string; kind: CardKind; step: "pick" | "theirs"; pick: number | null; mine: number | null };
export type Due = { from: string; amount: number; to: string | "bank" };
export type ChestScore = { playerId: string; native: number; text: string };
export type Auction = {
  landerId: string;
  partnerId: string | null;
  step: "offer" | "who" | "lander" | "partner" | "accept";
  tvFlow?: boolean;
  pick: number | null;
  landerSpace: number | null;
  partnerSpace: number | null;
  // A Forced Auction (fortune card): the lander picks BOTH sides — their
  // own property, then a rival's — instead of each player picking their own.
  forced?: boolean;
  // TV Mode: the accept step is decided by the partner (Player B), not the
  // lander. The lander picks both sides; Player B accepts or declines.
  acceptBy?: "lander" | "partner";
};
export type Flick = { x: number; y: number; seed: number };
export type SpinState = {
  seatId: string;
  stage: "collect" | "choice" | "gold" | "wheel" | "landing" | "flash" | "result" | "pick";
  remaining: number;
  dest: number;
  gold: number;
  result: number | null;
  happy: boolean;
  message: string;
  startedAt: number;
  pickKind?: "freebuild" | "super";
};
export type Move = { n: number; seatId: string; die: number; from: number; to: number; flick?: Flick; travel?: boolean; dice?: [number, number]; resume?: boolean };
export type React = { playerId: string; text: string; at: number };
export type ChatMsg = { playerId: string; text: string; at: number };
export const REACTIONS = ["😂", "😭", "😤", "🔥", "👏", "Pay up!", "Nice one", "Unlucky", "Buy it!"] as const;

export type Table = {
  hostId: string;
  /** TV Mode: the room is hosted by a screen — no seat, no colour, does not
   *  play. Up to 6 players join from their phones. */
  tv?: boolean;
  /** Screen/spectator client ids (the TV host, plus any reconnecting screen). */
  screens?: string[];
  phase: Phase;
  settings: { goal: Goal; rounds: RoundCap; rentInJail: boolean; floor: Floor; sellToSurvive: boolean; partyChest: boolean; chestInstead: ChestInstead; chestGames: GameId[]; chat: boolean; god: boolean; twoDice: boolean; spinCash?: boolean; spinEveryRound?: boolean };
  seats: Seat[];
  turn: number;
  lap: number;
  lots: Lot[];
  die: number | null;
  /** Second die when two-dice mode is on; null otherwise (and when no roll). */
  die2: number | null;
  held: boolean;
  locked: boolean;
  turnStartedAt: number;
  dues: Due[];
  log: string[];
  /** Wall-clock ms when log[0] was written (pushLog stamps it). runBots
   *  measures the announcement hold from here, not from the turn start,
   *  so a line written mid-turn still gets its full display time. */
  logAt: number;
  /** Board space index (0–31) that triggered log[0], stamped by pushLog
   *  alongside logAt. The dome bubble's slot (left/middle/right) is picked
   *  from this — see slotForSpace in Table.tsx. null when the line has no
   *  triggering space (old tables saved before this existed, or a line
   *  pushLog couldn't attribute); the client shows the middle bubble. */
  logSpace: number | null;
  winnerId: string | null;
  endNote: string;
  auction: Auction | null;
  fortune: FortuneState | null;
  chest: { id: number; game: GameId; seed: number; startedAt: number; doneAt: number | null; result: string; ready: string[]; playAt: number | null; prize: number | null; questions?: QuizQuestion[]; quizReports?: Record<string, string[]>; quizWrapped?: boolean; botMarks?: ChestScore[]; liveScores?: Record<string, number> } | null;
  /** Question ids already used in this room. Cleared when the whole pool has been seen. */
  quizSeen: string[];
  /** Spelling Bee word ids already used in this room. */
  spellingSeen: string[];
  /** Party Chest games just played, most recent first, two deep. */
  chestRecent: GameId[];
  chestSeq: number;
  chestScores: ChestScore[];
  rolls: number;
  rev: number;
  tax: number;
  moves: Move[];
  // A Fortune travel waits here first: the token sits on Fortune while the
  // "travels to" announcement shows, then the fly and the landing resolve.
  pendingTravel: { seatId: string; to: number; at: number } | null;
  spin?: SpinState | null;
  moveSeq?: number;
  reacts: React[];
  chat: ChatMsg[];
};

export type SavedRoom = {
  code: string;
  createdAt: number;
  expiresAt: number;
  hostId: string;
  table: Table;
};

export type Command =
  | { type: "settings"; goal: Goal; rounds: RoundCap; rentInJail: boolean; floor: Floor; sellToSurvive: boolean; partyChest: boolean; chestInstead: ChestInstead; chestGames?: GameId[]; chat?: boolean; god?: boolean; twoDice?: boolean; spinCash?: boolean; spinEveryRound?: boolean }
  | { type: "godMove"; space: number }
  | { type: "start" }
  | { type: "build"; space: number }
  | { type: "sell"; space: number }
  | { type: "roll"; flick?: Flick }
  | { type: "buy" }
  | { type: "pass" }
  | { type: "jailPay" }
  | { type: "jailCard" }
  | { type: "jailStay" }
  | { type: "auctionWho"; playerId: string }
  | { type: "auctionSelect"; space: number }
  | { type: "auctionConfirm" }
  | { type: "auctionPass" }
  | { type: "auctionStart" }
  | { type: "auctionBack" }
  | { type: "auctionPickPartner"; playerId: string; space: number }
  | { type: "spinCash" }
  | { type: "spinSpin" }
  | { type: "spinStop" }
  | { type: "spinPick"; space: number }
  | { type: "cardPick"; space: number }
  | { type: "cardConfirm" }
  | { type: "cardPass" }
  | { type: "chestNext" }
  | { type: "ready"; seen?: string[] }
  | { type: "quizProgress"; correct: number }
  | { type: "forfeit" }
  | { type: "again" }
  | { type: "react"; text: string }
  | { type: "chat"; text: string }
  | { type: "color"; hue: string };

export class BoardError extends Error {}
export type Rng = () => number;

export function isGoal(value: unknown): value is Goal {
  return value === 3000 || value === 5000 || value === 7000;
}
export function isRoundCap(value: unknown): value is RoundCap {
  return value === 0 || value === 30 || value === 50;
}
export function isFloor(value: unknown): value is Floor {
  return value === -250 || value === -500 || value === -1000 || value === null;
}
export function isChestInstead(value: unknown): value is ChestInstead {
  return value === "fortune" || value === "tax" || value === "gone";
}

/** 80% of price plus buildings, rounded to the nearest £5. Selling is
 *  -20% all round: a whole property (price + buildings, annex/summerhouse
 *  included — they go with the property) sells for 80% of its value. */
export function saleValue(total: number): number {
  return Math.round((total * 0.8) / 5) * 5;
}

export function money(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}£${Math.abs(value).toLocaleString("en-US")}`;
}

// Title shown above a fortune announcement, inside the same bubble, for the
// six named fortune cards only. Money and travel fortunes have no title.
export function fortuneTitle(line: string): string | null {
  if (line.includes(" draws ")) {
    const drawn = line.slice(line.indexOf(" draws ") + " draws ".length).split(/[.,]/)[0]?.trim() ?? "";
    const names: Record<string, string> = {
      "Online shop": "Online Shop",
      Heist: "Heist",
      "Forced auction": "Forced Auction",
      Annex: "Annex",
      "Summer house": "Summer House",
    };
    return names[drawn] ?? null;
  }
  if (line.includes("goes back to the bank") || line.includes("is in luck") || line.includes("Spin or Cash")) return "Repossession";
  if (line.includes(" steals ")) return "Heist";
  return null;
}

/** Slot position for the shared chest prize. Every client can replay the same spin from the clock. */
export function chestReel(elapsedMs: number, prize: number): { value: number; next: number; shift: number; step: number; done: boolean } {
  const found = CHEST_PRIZES.indexOf(prize as (typeof CHEST_PRIZES)[number]);
  const prizeIndex = found < 0 ? 0 : found;
  const total = 6 * CHEST_PRIZES.length + prizeIndex;
  const p = Math.min(1, Math.max(0, elapsedMs / CHEST_SPIN_MS));
  const eased = 1 - (1 - p) ** 3;
  const pos = eased * total;
  const done = p >= 1;
  const step = done ? total : Math.floor(pos);
  const shift = done ? 0 : pos - step;
  const value = done ? CHEST_PRIZES[prizeIndex] : (CHEST_PRIZES[step % CHEST_PRIZES.length] ?? CHEST_PRIZES[0]);
  const next = CHEST_PRIZES[(step + 1) % CHEST_PRIZES.length] ?? CHEST_PRIZES[0];
  return { value, next, shift, step, done };
}

/** Gold-prize selector: the Party Chest prize reel exactly (same easing,
 *  cycles, duration and tick/ding points), pointed at the gold prizes. */
export function goldReel(elapsedMs: number, goldIndex: number): { value: number; next: number; shift: number; step: number; done: boolean } {
  const prizeIndex = Math.max(0, Math.min(GOLD_PRIZES.length - 1, goldIndex));
  const total = 6 * GOLD_PRIZES.length + prizeIndex;
  const p = Math.min(1, Math.max(0, elapsedMs / CHEST_SPIN_MS));
  const eased = 1 - (1 - p) ** 3;
  const pos = eased * total;
  const done = p >= 1;
  const step = done ? total : Math.floor(pos);
  const shift = done ? 0 : pos - step;
  const value = done ? prizeIndex : step % GOLD_PRIZES.length;
  const next = (step + 1) % GOLD_PRIZES.length;
  return { value, next, shift, step, done };
}

/** Grid slot for a space. 9 by 9. Each side has 7 tiles between the corners. */
export function spotCell(index: number): { column: number; row: number } {
  if (index <= 8) return { column: 1, row: 9 - index };
  if (index <= 16) return { column: index - 7, row: 1 };
  if (index <= 24) return { column: 9, row: index - 15 };
  return { column: 33 - index, row: 9 };
}

export function spaceIndex(kind: Space["kind"], name?: string): number {
  const index = SPACES.findIndex((space) => space.kind === kind && (name == null || space.name === name));
  if (index < 0) throw new BoardError("Missing space.");
  return index;
}

export function emptyTable(hostId: string, name: string, now: number, tv = false): Table {
  return {
    hostId,
    // A TV room has no host seat: the host is the screen. Players join
    // from their phones (up to 6).
    tv: tv || undefined,
    screens: tv ? [hostId] : undefined,
    phase: "lobby",
    settings: { goal: 3000, rounds: 30, rentInJail: true, floor: -500, sellToSurvive: false, partyChest: true, chestInstead: "fortune", chestGames: [...ACTIVE_IDS], chat: true, god: false, twoDice: false, spinCash: true, spinEveryRound: false },
    seats: tv ? [] : [makeSeat(hostId, name, now, 0)],
    turn: 0,
    lap: 0,
    lots: SPACES.map(() => ({ owner: null, buildings: 0, annex: 0, summer: false, super: 0 })),
    die: null,
    die2: null,
    held: false,
    locked: false,
    turnStartedAt: now,
    dues: [],
    log: ["Waiting for players."],
    logAt: now,
    logSpace: null,
    winnerId: null,
    endNote: "",
    auction: null,
    fortune: null,
    chest: null,
    quizSeen: [],
    spellingSeen: [],
    chestRecent: [],
    chestSeq: 0,
    chestScores: [],
    rolls: 0,
    rev: 0,
    tax: 25,
    moves: [],
    pendingTravel: null,
    spin: null,
    moveSeq: 0,
    reacts: [],
    chat: [],
  };
}

export function addSeat(table: Table, id: string, name: string, now: number): void {
  if (table.phase !== "lobby") throw new BoardError("This game already started.");
  if (table.seats.some((seat) => seat.id === id)) {
    const seat = table.seats.find((item) => item.id === id);
    if (seat) {
      seat.name = name;
      seat.lastSeen = now;
    }
    return;
  }
  // TV Mode seats six players; the normal game stays max four.
  const cap = table.tv ? 6 : 4;
  if (table.seats.length >= cap) throw new BoardError(table.tv ? "This table is full (6 players)." : "This table is full (4 players).");
  const taken = new Set(table.seats.map((seat) => seat.hue));
  const hue = HUES.find((color) => !taken.has(color)) ?? HUES[0];
  const seat = makeSeat(id, name, now, table.seats.length);
  seat.hue = hue ?? HUES[0];
  table.seats.push(seat);
}

const BOT_NAMES = ["Rita", "Omar", "Nia", "Leo"];

/** Seat 1–4 automatic players. A human plus four bots uses the fifth chair. */
export function addBots(table: Table, count: number, now: number): void {
  if (table.phase !== "lobby") throw new BoardError("This game already started.");
  const n = Math.max(0, Math.min(4, Math.floor(count)));
  const taken = new Set(table.seats.map((seat) => seat.hue));
  for (let i = 0; i < n; i += 1) {
    if (table.seats.length >= 5) break;
    const hue = HUES.find((color) => !taken.has(color)) ?? HUES[i % HUES.length];
    taken.add(hue);
    const seat = makeSeat(`bot-${i + 1}`, BOT_NAMES[i] ?? `Bot ${i + 1}`, now, table.seats.length);
    seat.bot = true;
    seat.hue = hue;
    table.seats.push(seat);
  }
}

export function netWorth(table: Table, seat: Seat): number {
  let worth = seat.cash;
  table.lots.forEach((lot, index) => {
    if (lot.owner !== seat.id) return;
    const space = SPACES[index];
    if (space.kind !== "city" && space.kind !== "public") return;
    worth += space.price;
    if (space.kind === "city") worth += lot.buildings * space.build;
  });
  return worth;
}

export function propertyCount(table: Table, seatId: string): number {
  return table.lots.filter((lot, index) => lot.owner === seatId && (SPACES[index].kind === "city" || SPACES[index].kind === "public")).length;
}

// Properties a player may offer or take in an auction: owned city/public
// lots that are NOT part of a complete set. A complete set can never be
// broken up by an auction — bot or human, lander or partner, forced or
// normal. (Publics are never sets: ownsSet is false for them.)
export function tradeableCount(table: Table, seatId: string): number {
  return table.lots.filter((lot, index) => lot.owner === seatId && (SPACES[index].kind === "city" || SPACES[index].kind === "public") && !ownsSet(table, seatId, index)).length;
}

export function rentAmount(table: Table, index: number): number {
  const lot = table.lots[index];
  const space = SPACES[index];
  if (!lot?.owner) return 0;
  const owner = byId(table, lot.owner);
  if (!owner || owner.out) return 0;
  if (owner.jail > 0 && !table.settings.rentInJail) return 0;
  const extra = (lot.annex ?? 0) * 25 + (lot.summer ? 75 : 0) + (lot.super ?? 0) * 250;
  const mult = (owner.doubleRent ?? 0) > 0 ? 2 : 1;
  if (space.kind === "public") return (PUBLIC_RENT * publicCount(table, owner.id) + extra) * mult;
  if (space.kind !== "city") return 0;
  if (lot.buildings > 0) return ((space.rent[Math.max(0, Math.min(3, lot.buildings))] ?? space.rent[0]) + extra) * mult;
  const owned = groupOwned(table, owner.id, index);
  if (space.group === "red") return ((owned >= 3 ? 220 : owned === 2 ? 150 : space.rent[0]) + extra) * mult;
  if (space.group === "purple") return ((owned >= 2 ? 95 : space.rent[0]) + extra) * mult;
  return (space.rent[0] * owned + extra) * mult;
}

export function buildChoices(table: Table, seatId: string): number[] {
  if (table.phase !== "turn") return [];
  const seat = byId(table, seatId);
  if (!seat || seat.out || seat.jail > 0) return [];
  const choices: number[] = [];
  SPACES.forEach((space, index) => {
    const lot = table.lots[index];
    if (space.kind !== "city" || !lot || lot.owner !== seatId || lot.buildings >= 3) return;
    if (!ownsSet(table, seatId, index) || seat.cash < space.build) return;
    choices.push(index);
  });
  return choices;
}

export function apply(table: Table, playerId: string, command: Command, now: number, rng: Rng, roll: () => number = () => 1 + Math.floor(rng() * 6)): void {
  if (command.type === "again") return again(table, playerId, now);
  if (table.phase === "over" && command.type !== "forfeit") throw new BoardError("This game is over.");
  if (command.type === "settings") return settings(table, playerId, command);
  if (command.type === "color") return pickColor(table, playerId, command.hue);
  if (command.type === "start") return start(table, playerId, now);
  if (command.type === "react") return reactTo(table, playerId, command.text, now);
  if (command.type === "chat") return chatTo(table, playerId, command.text, now);
  if (command.type === "forfeit") return forfeit(table, playerId, now);
  if (command.type === "chestNext") return chestNext(table, playerId, now);
  if (command.type === "ready") return markReady(table, playerId, now, rng);
  if (command.type === "quizProgress") {
    // Live bottom scores for Kuiz Time / Spelling Bee: each phone reports
    // its correct count as it goes; everyone else's pill reads from here.
    if (table.phase === "chest" && table.chest && (table.chest.game === "quiz" || table.chest.game === "spelling")) {
      const correct = Math.max(0, Math.min(99, Math.floor(command.correct) || 0));
      const live = { ...(table.chest.liveScores ?? {}) };
      if (correct > (live[playerId] ?? 0)) live[playerId] = correct;
      table.chest.liveScores = live;
    }
    return;
  }
  const seat = byId(table, playerId);
  if (!seat || seat.out) throw new BoardError("You're out of this game.");
  if (command.type === "auctionWho" || command.type === "auctionSelect" || command.type === "auctionConfirm" || command.type === "auctionPass" || command.type === "auctionStart" || command.type === "auctionBack" || command.type === "auctionPickPartner") {
    return runAuction(table, seat, command, now);
  }
  if (command.type === "spinCash" || command.type === "spinSpin" || command.type === "spinStop" || command.type === "spinPick") {
    return runSpin(table, seat, command, now, rng);
  }
  if (command.type === "cardPick" || command.type === "cardConfirm" || command.type === "cardPass") {
    return runCard(table, seat, command, now);
  }
  if (command.type === "godMove") {
    return godMove(table, command, now, rng);
  }
  if (table.dues.length && table.dues[0]?.from === playerId && command.type === "sell") {
    sell(table, seat, command, now);
    return;
  }
  const actor = current(table);
  if (actor.id !== playerId) throw new BoardError("It's not your turn.");
  // A Fortune travel is mid-announcement: the token sits on Fortune while
  // "travels to" shows, so no new move until the fly and landing resolve.
  if (table.pendingTravel) throw new BoardError("Travelling…");
  if (command.type === "build" || command.type === "sell") sellOrBuild(table, seat, command, now);
  else if (command.type === "roll" || command.type === "jailPay" || command.type === "jailCard" || command.type === "jailStay") jailOrRoll(table, seat, command, now, rng, roll);
  else if (command.type === "buy" || command.type === "pass") decideBuy(table, seat, command.type === "buy", now);
  else throw new BoardError("That move isn't available.");
}

export function tick(table: Table, now: number, scores: ChestScore[] = [], roll: () => number = () => 1 + Math.floor(Math.random() * 6)): boolean {
  if (table.phase === "spin" && table.spin) {
    const spin = table.spin;
    const seat = byId(table, spin.seatId);
    if (!seat || seat.out) { table.spin = null; table.phase = "turn"; finishLanding(table, now); return true; }
    if (spin.stage === "collect" && now - spin.startedAt >= GO_PAUSE_MS) { collectGo(table, seat, now, Math.random); return true; }
    if (spin.stage === "gold" && now - spin.startedAt >= SPIN_GOLD_MS) { spin.stage = "wheel"; spin.startedAt = now; table.turnStartedAt = now; return true; }
    if (spin.stage === "landing" && now - spin.startedAt >= SPIN_LAND_MS) { spin.stage = "flash"; spin.startedAt = now; table.turnStartedAt = now; return true; }
    if (spin.stage === "flash" && now - spin.startedAt >= SPIN_FLASH_MS) { applySpinSection(table, seat, now, Math.random); return true; }
    if (spin.stage === "result" && now - spin.startedAt >= SPIN_RESULT_MS) {
      if (spin.pickKind && spinChoices(table, seat, spin.pickKind).length) { spin.stage = "pick"; spin.startedAt = now; table.turnStartedAt = now; }
      else resumeFromGo(table, seat, now, Math.random);
      return true;
    }
    if (runBots(table, now, Math.random, roll)) return true;
    if (now - table.turnStartedAt >= TURN_MS) { expire(table, now, roll); return true; }
    return false;
  }
  // A Fortune travel that has had its announcement beat: fly the token and
  // trigger the destination's action on landing.
  if (table.pendingTravel && now - table.pendingTravel.at >= TRAVEL_ANNOUNCE_MS) {
    resolveTravel(table, now, Math.random);
    return true;
  }
  // Only the live chest round should take the blob score list. Once the
  // prize is awarded, later polls must not replace that list with the human
  // scores alone and hide the bots.
  if (table.phase === "chest") {
    const played = fillBotScores(table, scores, now);
    scores = played;
    table.chestScores = scores;
    // Ready phase timeout: if playAt was never set because someone never
    // tapped Ready, start anyway so the game can never stall here.
    if (table.chest && !table.chest.playAt && now - table.chest.startedAt > CHEST_READY_TIMEOUT_MS) {
      if (table.chest.prize == null) {
        table.chest.prize = CHEST_PRIZES[Math.floor(Math.random() * CHEST_PRIZES.length)] ?? CHEST_PRIZES[0];
      }
      table.chest.playAt = now + CHEST_SPIN_MS + CHEST_PRIZE_HOLD_MS + CHEST_COUNT_MS;
      return true;
    }
    if (table.chest?.playAt && chestReady(table, scores, now)) {
      awardChest(table, scores, now);
      return true;
    }
  }
  if (table.phase === "chest-done" && table.chest?.doneAt && now - table.chest.doneAt > 20000) {
    chestNext(table, table.hostId, now);
    return true;
  }
  if (runBots(table, now, Math.random, roll)) return true;
  if (!timed(table.phase)) return false;
  if (now - table.turnStartedAt < TURN_MS) return false;
  expire(table, now, roll);
  return true;
}

export function chestReady(table: Table, scores: ChestScore[], now: number): boolean {
  if (table.phase !== "chest" || !table.chest) return false;
  const need = living(table).map((seat) => seat.id);
  const have = new Set(scores.map((score) => score.playerId));
  if (!table.chest.playAt || now < table.chest.playAt) return false;
  if (need.length > 0 && need.every((id) => have.has(id))) return true;
  return now >= table.chest.playAt + roundDuration(table.chest.game, "medium") + CHEST_GRACE_MS;
}

export function awardChest(table: Table, scores: ChestScore[], now: number): void {
  if (!table.chest || table.phase !== "chest") return;
  const game = table.chest.game;
  const better = GAMES[game].better;
  const live = new Set(living(table).map((seat) => seat.id));
  const unique = new Map<string, ChestScore>();
  for (const score of scores.filter((item) => live.has(item.playerId))) unique.set(score.playerId, score);
  const marks = [...unique.values()];
  let result = "No scores. Nobody collects.";
  if (marks.length > 0) {
    if (game === "count") scoreMoneyRounds(table.chest.seed, marks);
    const memory = game === "memgrid" ? scoreMemoryRounds(marks) : null;
    const best = marks.reduce((top, score) => (better === "higher" ? Math.max(top, score.native) : Math.min(top, score.native)), marks[0]?.native ?? 0);
    const winners = memory ?? marks.filter((score) => score.native === best);
    const names: string[] = [];
    const rolled = table.chest.prize;
    const prize = rolled === 100 || rolled === 150 || rolled === 200 ? rolled : (CHEST_PRIZES[Math.abs(table.chest.seed) % CHEST_PRIZES.length] ?? 100);
    table.chest.prize = prize;
    const seenWinners = new Set<string>();
    for (const winner of winners) {
      if (seenWinners.has(winner.playerId)) continue;
      seenWinners.add(winner.playerId);
      const seat = byId(table, winner.playerId);
      if (!seat) continue;
      seat.cash += prize;
      seat.chestWins = (seat.chestWins ?? 0) + 1;
      names.push(seat.name);
      checkGoal(table, seat, now);
    }
    // Chest streaks (Hot Streak award): winners extend theirs, everyone
    // else resets to zero.
    const winnerIds = new Set(winners.map((winner) => winner.playerId));
    for (const seat of living(table)) {
      if (winnerIds.has(seat.id)) {
        seat.chestStreak = (seat.chestStreak ?? 0) + 1;
        seat.bestChestStreak = Math.max(seat.bestChestStreak ?? 0, seat.chestStreak);
      } else seat.chestStreak = 0;
    }
    result = `${names.join(" and ")} won the Party Chest and ${money(prize)}`;
    pushLog(table, result, now);
  } else pushLog(table, result, now);
  if (!table.winnerId) table.phase = "chest-done";
  table.chest.doneAt = now;
  table.chest.result = result;
  table.chestScores = marks;
}

function scoreMoneyRounds(seed: number, marks: ChestScore[]): void {
  const layouts = moneyLayouts(seed);
  const guesses = new Map(marks.map((mark) => [mark.playerId, decodeGuesses(mark.native)]));
  const wins = new Map(marks.map((mark) => [mark.playerId, 0]));
  layouts.forEach((layout, index) => {
    const dists = marks.map((mark) => ({ id: mark.playerId, gap: Math.abs((guesses.get(mark.playerId)?.[index] ?? 999) - layout.count) }));
    const best = Math.min(...dists.map((item) => item.gap));
    dists.filter((item) => item.gap === best).forEach((item) => wins.set(item.id, (wins.get(item.id) ?? 0) + 1));
  });
  for (const mark of marks) {
    const rounds = wins.get(mark.playerId) ?? 0;
    mark.native = rounds;
    mark.text = `${rounds}/3`;
  }
}

function scoreMemoryRounds(marks: ChestScore[]): ChestScore[] {
  const parsed = marks.map((mark) => {
    const rounds = mark.text.split(" ").map((part) => {
      const [acc, ds] = part.split("/").map(Number);
      return { acc: Number.isFinite(acc) ? acc : 0, ds: Number.isFinite(ds) ? ds : 9999 };
    });
    const count = Math.max(1, rounds.length);
    const acc = rounds.reduce((sum, round) => sum + round.acc, 0) / count;
    const ds = rounds.reduce((sum, round) => sum + round.ds, 0);
    return { mark, acc, ds };
  });
  const bestAcc = Math.max(...parsed.map((row) => row.acc));
  const fastest = Math.min(...parsed.filter((row) => row.acc === bestAcc).map((row) => row.ds));
  const winners = parsed.filter((row) => row.acc === bestAcc && row.ds === fastest);
  for (const row of parsed) {
    // Nudge a tied-on-accuracy loser a hair below the rounded accuracy so
    // the results screen (which picks winners from the score alone) shows
    // the same single winner the server awarded, while the displayed %
    // still rounds to the same number.
    const won = winners.includes(row);
    row.mark.native = Math.round(row.acc) - (row.acc === bestAcc && !won ? 0.001 : 0);
    row.mark.text = `${Math.round(row.acc)}% · ${(row.ds / 10).toFixed(1)}s`;
  }
  return winners.map((row) => row.mark);
}

function pickColor(table: Table, playerId: string, hue: string): void {
  if (table.phase !== "lobby") throw new BoardError("Pick a colour before the game starts.");
  const seat = byId(table, playerId);
  if (!seat) throw new BoardError("You're not at this table.");
  if (!HUES.includes(hue as (typeof HUES)[number])) throw new BoardError("Pick a colour from the row.");
  if (table.seats.some((other) => other.id !== playerId && other.hue === hue)) throw new BoardError("That colour is taken.");
  seat.hue = hue;
}

function settings(table: Table, playerId: string, command: { goal: Goal; rounds: RoundCap; rentInJail: boolean; floor: Floor; sellToSurvive?: boolean; partyChest?: boolean; chestInstead?: ChestInstead; chestGames?: GameId[]; chat?: boolean; god?: boolean; twoDice?: boolean; spinCash?: boolean; spinEveryRound?: boolean }): void {
  if (table.phase !== "lobby") throw new BoardError("The game already started.");
  if (playerId !== table.hostId) throw new BoardError("Only the host sets the table.");
  if (!isGoal(command.goal) || !isRoundCap(command.rounds) || typeof command.rentInJail !== "boolean" || !isFloor(command.floor)) throw new BoardError("Pick the table settings.");
  if (command.chestInstead != null && !isChestInstead(command.chestInstead)) throw new BoardError("Pick the table settings.");
  const chestGames = (command.chestGames ?? table.settings.chestGames ?? ACTIVE_IDS).filter(isActiveId);
  table.settings = {
    goal: command.goal,
    rounds: command.rounds,
    rentInJail: command.rentInJail,
    floor: command.floor,
    sellToSurvive: typeof command.sellToSurvive === "boolean" ? command.sellToSurvive : false,
    partyChest: typeof command.partyChest === "boolean" ? command.partyChest : true,
    chestInstead: isChestInstead(command.chestInstead) ? command.chestInstead : "fortune",
    chestGames: chestGames.length ? [...new Set(chestGames)] : [...ACTIVE_IDS],
    chat: typeof command.chat === "boolean" ? command.chat : true,
    god: typeof command.god === "boolean" ? command.god : false,
    twoDice: typeof command.twoDice === "boolean" ? command.twoDice : false,
    spinCash: typeof command.spinCash === "boolean" ? command.spinCash : table.settings.spinCash !== false,
    spinEveryRound: typeof command.spinEveryRound === "boolean" ? command.spinEveryRound : table.settings.spinEveryRound === true,
  };
}

function cashFloor(table: Table): number {
  return table.settings.floor ?? Number.NEGATIVE_INFINITY;
}

function start(table: Table, playerId: string, now: number): void {
  if (table.phase !== "lobby") throw new BoardError("The game already started.");
  if (playerId !== table.hostId) throw new BoardError("Only the host can start.");
  if (table.seats.length < 2) throw new BoardError("Wait for at least 2 players.");
  freshMatch(table, now);
}

function again(table: Table, playerId: string, now: number): void {
  // A TV host screen has no seat, but it may play again from the TV.
  if (!byId(table, playerId) && !(table.tv && playerId === table.hostId)) throw new BoardError("You're not at this table.");
  if (table.phase !== "over") return;
  if (table.seats.length < 2) throw new BoardError("Wait for at least 2 players.");
  table.log = [];
  freshMatch(table, now);
}

function freshMatch(table: Table, now: number): void {
  // Play Again keeps the same seats in the same order: no shuffle, so
  // the first player and the turn order stay exactly as they were.
  // STARTING cash is by seat index, so it still works unchanged.
  const order = [...table.seats];
  order.forEach((seat, index) => {
    seat.cash = STARTING[index] ?? 1000;
    seat.pos = 0;
    seat.jail = 0;
    seat.doubles = 0;
    seat.justJailed = false;
    seat.out = false;
    seat.missed = 0;
    seat.freeCard = false;
    seat.chestWins = 0;
    seat.rentPaid = 0;
    seat.rentCollected = 0;
    seat.spacesMoved = 0;
    seat.fortuneDrawn = 0;
    seat.taxLands = 0;
    seat.walkiesTrips = 0;
    seat.walkiesTurns = 0;
    seat.chestStreak = 0;
    seat.bestChestStreak = 0;
    seat.bigRentCount = 0;
    seat.biggestRentPaid = 0;
    seat.biggestRentSpace = null;
    seat.housesBuilt = 0;
    seat.worthLog = [];
    seat.worthNote = [];
    seat.rentShield = 0; seat.stealShield = 0; seat.doubleRent = 0; seat.doublePaid = false; seat.walkiesCards = 0; seat.spinDecade = 0; seat.spinRound = 0;
  });
  table.seats = order;
  table.turn = 0;
  table.lap = 0;
  table.phase = "turn";
  table.turnStartedAt = now;
  table.locked = false;
  table.held = false;
  // A fresh game shows a 1 until the first roll — the die never renders
  // blank (Die returns null for a null face). Game logic never reads
  // table.die before a roll, it only displays it. Second die stays null.
  table.die = 1;
  table.die2 = null;
  table.lots = SPACES.map(() => ({ owner: null, buildings: 0, annex: 0, summer: false, super: 0 }));
  table.dues = [];
  table.auction = null;
  table.fortune = null;
  table.chest = null;
  table.chestScores = [];
  table.rolls = 0;
  table.tax = 25;
  table.moves = [];
  table.pendingTravel = null;
  table.spin = null;
  table.moveSeq = 0;
  table.winnerId = null;
  table.endNote = "";
  table.reacts = [];
  table.chat = [];
  pushLog(table, `${order[0]?.name ?? "Player"} goes first.`, now);
  snapshotWorth(table);
}

function reactTo(table: Table, playerId: string, text: string, now: number): void {
  if (table.phase === "lobby") throw new BoardError("The game hasn't started.");
  const seat = byId(table, playerId);
  if (!seat) throw new BoardError("You're not at this table.");
  if (!(REACTIONS as readonly string[]).includes(text)) throw new BoardError("Unknown reaction.");
  const reacts = table.reacts ?? [];
  if (reacts.some((react) => react.playerId === playerId && now - react.at < 3000)) throw new BoardError("Wait a moment.");
  table.reacts = [...reacts, { playerId, text, at: now }].slice(-8);
}

function chatTo(table: Table, playerId: string, text: string, now: number): void {
  if (table.phase === "lobby") throw new BoardError("The game hasn't started.");
  if (table.settings.chat === false) throw new BoardError("Chat is off for this table.");
  const seat = byId(table, playerId);
  if (!seat) throw new BoardError("You're not at this table.");
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 140);
  if (!clean) throw new BoardError("Write something first.");
  const chat = table.chat ?? [];
  if (chat.some((msg) => msg.playerId === playerId && now - msg.at < 2000)) throw new BoardError("Wait a moment.");
  table.chat = [...chat, { playerId, text: clean, at: now }].slice(-50);
}

function snapshotWorth(table: Table): void {
  for (const seat of table.seats) {
    if (!seat.worthLog) seat.worthLog = [];
    if (!seat.worthNote) seat.worthNote = [];
    // A player who has left (resigned or bankrupt) keeps their last value
    // on the graph — their line ends there instead of crashing to £0,
    // which would draw a misleading spike bubble for leaving the game.
    if (seat.out) continue;
    seat.worthLog.push(netWorth(table, seat));
    // The note for this point: the biggest money event involving this
    // player in the recent log (the log only keeps the last 8 lines, so
    // this is the tail of the round that just ended).
    let best = "";
    let bestAmount = 0;
    for (const line of table.log) {
      if (!line.includes(seat.name)) continue;
      if (!/paid|bought|received|collect|won|lost|forfeit|resign/i.test(line)) continue;
      const match = line.match(/£([\d,]+)/);
      const amount = match ? Number(match[1].replace(/,/g, "")) : 0;
      if (amount > bestAmount) { bestAmount = amount; best = line; }
    }
    seat.worthNote.push(best);
  }
}

function forfeit(table: Table, playerId: string, now: number): void {
  const seat = byId(table, playerId);
  if (!seat || seat.out) return;
  if (table.phase === "lobby") {
    table.seats = table.seats.filter((item) => item.id !== playerId);
    if (table.hostId === playerId) table.hostId = table.seats[0]?.id ?? table.hostId;
    return;
  }
  // Resign: split the remaining money equally among the players left.
  // (Only when there is money to split — a bankrupt player has none.)
  const left = living(table).filter((item) => item.id !== playerId);
  if (seat.cash > 0 && left.length > 0) {
    const share = Math.floor(seat.cash / left.length);
    const remainder = seat.cash - share * left.length;
    left.forEach((item, index) => {
      const amount = share + (index === 0 ? remainder : 0);
      item.cash += amount;
      pushLog(table, `${item.name} received ${money(amount)} from ${seat.name}'s resign.`, now, seat.pos);
    });
    pushLog(table, `${seat.name} resigns and splits ${money(seat.cash)} between the players left.`, now, seat.pos);
  } else {
    pushLog(table, `${seat.name} resigns.`, now, seat.pos);
  }
  eliminate(table, seat, now);
  if (table.phase === "over") return;
  if (current(table).id === playerId || table.dues[0]?.from === playerId) {
    table.dues = table.dues.filter((due) => due.from !== playerId);
    table.held = false;
    table.auction = null;
    nextPlayer(table, now);
  }
}

function sellOrBuild(table: Table, seat: Seat, command: Command, now: number): void {
  if (table.phase !== "turn") throw new BoardError("You can't trade right now.");
  if (seat.jail > 0) throw new BoardError("Settle jail before you buy a property.");
  if (command.type === "build") build(table, seat, command.space, now);
  else sell(table, seat, command, now);
}

function jailOrRoll(table: Table, seat: Seat, command: Command, now: number, rng: Rng, roll: () => number): void {
  if (table.phase !== "turn") throw new BoardError("You can't roll right now.");
  if (command.type === "jailStay") {
    if (seat.jail <= 0 || !seat.justJailed) throw new BoardError("You're not choosing jail.");
    seat.justJailed = false;
    seat.jail = 3;
    seat.missed = 0;
    pushLog(table, `${seat.name} stays in jail.`, now);
    nextPlayer(table, now);
    return;
  }
  if (command.type === "jailPay" || command.type === "jailCard") {
    if (seat.jail <= 0 || !seat.justJailed) throw new BoardError("You can only pay on the turn you arrive in jail.");
    if (command.type === "jailCard") {
      if (!seat.freeCard && !(seat.walkiesCards ?? 0)) throw new BoardError("You don't have a free pass.");
      if (seat.walkiesCards) seat.walkiesCards -= 1; else seat.freeCard = false;
    } else {
      if (seat.cash < JAIL_FINE) throw new BoardError("You need £150 cash to leave.");
      seat.cash -= JAIL_FINE;
    }
    seat.jail = 0;
    seat.justJailed = false;
    seat.doubles = 0;
    if (command.type === "jailCard") {
      table.locked = true;
      doRoll(table, seat, now, rng, roll);
      return;
    }
    // Paying to get out does not roll straight away. The announcement
    // ("pays £150 to get out of jail.") is the latest log line, so the bubble shows
    // it, and the player then presses Roll themselves once it has played.
    // The roll button is gated on the announcement in Table.tsx.
    table.locked = false;
    table.held = false;
    table.turnStartedAt = now;
    pushLog(table, `${seat.name} pays ${money(JAIL_FINE)} to get out of jail.`, now);
    return;
  }
  if (seat.jail > 0) throw new BoardError("Pay to get out of jail or stay in jail.");
  if (command.type === "roll" && table.held && now - table.turnStartedAt < 1500) return;
  doRoll(table, seat, now, rng, roll, command.type === "roll" ? command.flick : undefined);
}

function tidyFlick(flick: Flick | undefined, rng: Rng): Flick {
  const usable = flick && [flick.x, flick.y, flick.seed].every((value) => typeof value === "number" && Number.isFinite(value));
  if (usable && flick) {
    return {
      x: Math.max(-1, Math.min(1, flick.x)),
      y: Math.max(-1, Math.min(1, flick.y)),
      seed: Math.abs(Math.floor(flick.seed)) % 1_000_000_000,
    };
  }
  const angle = rng() * Math.PI * 2;
  const power = 0.45 + rng() * 0.5;
  return { x: Math.cos(angle) * power, y: Math.sin(angle) * power, seed: Math.floor(rng() * 1_000_000_000) };
}

function doRoll(table: Table, seat: Seat, now: number, rng: Rng, roll: () => number, flick?: Flick): void {
  table.fortune = null;
  table.rolls = (table.rolls ?? 0) + 1;
  table.locked = true;
  // Two dice: move by the sum; a double grants another roll (the 6 rule
  // does not apply). One die: move by the pip; a 6 grants another roll.
  // Either way `held` is the roll-again flag, so a double behaves exactly
  // like the current 6-roll-again: a clean turn for buying, selling and
  // building, and the Roll button already says "Roll again".
  let total: number;
  let dice: [number, number] | undefined;
  if (table.settings.twoDice) {
    const a = roll();
    const b = roll();
    table.die = a;
    table.die2 = b;
    pushLog(table, `${seat.name} rolled ${a} + ${b}.`, now);
    if (a === b) {
      seat.doubles = (seat.doubles ?? 0) + 1;
      if (seat.doubles >= 3) {
        // Third double in a row: straight to Jail. No move, no passing
        // Go, no Start salary. Same jail state as landing on Jail, so
        // the usual way out (pay, free pass, or sit it out) applies, and
        // the turn ends here.
        // Record the teleport as a move (die 0) so the board view waits
        // for the counter to reach Jail instead of jumping there
        // instantly while the dice are still showing.
        const prev = seat.pos;
        const jailIndex = SPACES.findIndex((space) => space.kind === "jail");
        seat.doubles = 0;
        seat.pos = jailIndex;
        seat.jail = 3;
        seat.justJailed = true;
        seat.walkiesTrips = (seat.walkiesTrips ?? 0) + 1;
        table.held = false;
        table.locked = false;
        table.turnStartedAt = now;
        table.moves = [...(table.moves ?? []), { n: (table.moveSeq = (table.moveSeq ?? 0) + 1), seatId: seat.id, die: 0, from: prev, to: jailIndex, dice: [a, b] as [number, number] }].slice(-16);
        pushLog(table, `${seat.name} rolled three doubles in a row — off to Jail!`, now, prev);
        return;
      }
      table.held = true;
      pushLog(table, `${seat.name} rolled a double — ${seat.name} goes again.`, now);
    } else {
      seat.doubles = 0;
      table.held = false;
    }
    total = a + b;
    dice = [a, b];
  } else {
    const pip = roll();
    table.die = pip;
    table.die2 = null;
    total = pip;
    seat.doubles = 0;
    table.held = pip === 6;
    pushLog(table, `${seat.name} rolled ${pip}.`, now);
  }
  const prev = seat.pos;
  const dest = (prev + total) % SPACES.length;
  seat.spacesMoved = (seat.spacesMoved ?? 0) + total;
  if (prev + total >= SPACES.length) {
    // Go pause: token lands on Go first, collects (or Spin or Cash in
    // round 10/20/30), then the remaining moves continue.
    const toGo = SPACES.length - prev;
    const remaining = total - toGo;
    seat.pos = 0;
    table.moves = [...(table.moves ?? []), { n: (table.moveSeq = (table.moveSeq ?? 0) + 1), seatId: seat.id, die: toGo, from: prev, to: 0, flick: tidyFlick(flick, rng), dice }].slice(-16);
    const round = table.lap + 1;
    // Temporary test setting: offer every round (once per player per
    // round) instead of every 10th. Master Cash or Spin off wins.
    const everyRound = table.settings.spinEveryRound === true;
    const offer = table.settings.spinCash !== false && (everyRound ? seat.spinRound !== round : round % 10 === 0 && seat.spinDecade !== round / 10);
    if (offer && everyRound) seat.spinRound = round;
    if (offer && !everyRound) seat.spinDecade = round / 10;
    table.spin = { seatId: seat.id, stage: offer ? "choice" : "collect", remaining, dest, gold: Math.floor(rng() * GOLD_PRIZES.length), result: null, happy: true, message: offer ? "Spin or Cash!" : `${seat.name} lands on Go.`, startedAt: now };
    table.phase = "spin";
    table.turnStartedAt = now;
    pushLog(table, offer ? `Spin or Cash! ${seat.name} lands on Go.` : `${seat.name} lands on Go.`, now, 0);
    return;
  }
  seat.pos = dest;
  table.moves = [...(table.moves ?? []), { n: (table.moveSeq = (table.moveSeq ?? 0) + 1), seatId: seat.id, die: total, from: prev, to: seat.pos, flick: tidyFlick(flick, rng), dice }].slice(-16);
  resolve(table, seat, now, rng);
  finishLanding(table, now);
}


export function spinChoices(table: Table, seat: Seat, kind: "freebuild" | "super"): number[] {
  return SPACES.flatMap((space, index) => {
    const lot = table.lots[index];
    if (!lot || lot.owner !== seat.id) return [];
    if (kind === "freebuild") return space.kind === "city" && lot.buildings < 3 ? [index] : [];
    return space.kind === "city" || space.kind === "public" ? [index] : [];
  });
}

function collectGo(table: Table, seat: Seat, now: number, rng: Rng): void {
  seat.cash += START_SALARY;
  pushLog(table, `${seat.name} received ${money(START_SALARY)}.`, now, 0);
  checkGoal(table, seat, now);
  if (table.phase === "over") { table.spin = null; return; }
  resumeFromGo(table, seat, now, rng);
}

function resumeFromGo(table: Table, seat: Seat, now: number, rng: Rng): void {
  const spin = table.spin;
  table.spin = null;
  table.phase = "turn";
  table.turnStartedAt = now;
  if (!spin || seat.out) { finishLanding(table, now); return; }
  if (spin.remaining > 0) {
    const from = seat.pos;
    seat.pos = spin.dest;
    // Continuation of the SAME roll: resume flag tells clients to hop the
    // exact remaining spaces with no dice tumble / roll sound / extra roll.
    table.moves = [...(table.moves ?? []), { n: (table.moveSeq = (table.moveSeq ?? 0) + 1), seatId: seat.id, die: spin.remaining, from, to: spin.dest, resume: true }].slice(-16);
  }
  resolve(table, seat, now, rng);
  finishLanding(table, now);
}

function spinResult(table: Table, _seat: Seat, now: number, happy: boolean, message: string, pickKind?: "freebuild" | "super"): void {
  const spin = table.spin;
  if (!spin) return;
  spin.stage = "result";
  spin.happy = happy;
  spin.message = message;
  spin.pickKind = pickKind;
  spin.startedAt = now;
  table.turnStartedAt = now;
  pushLog(table, message, now, 0);
}

function applySpinSection(table: Table, seat: Seat, now: number, rng: Rng): void {
  const spin = table.spin;
  if (!spin || spin.result == null) return;
  const section = SPIN_SECTIONS[spin.result];
  const name = seat.name;
  if (section.id === "gold") {
    const prize = GOLD_PRIZES[spin.gold] ?? GOLD_PRIZES[0];
    if (prize.id === "rentShield") { seat.rentShield = (seat.rentShield ?? 0) + 5; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins GOLD — rent shield for 5 turns!`); }
    else if (prize.id === "stealShield") { seat.stealShield = (seat.stealShield ?? 0) + 5; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins GOLD — steal shield for 5 turns!`); }
    else if (prize.id === "cash500" || prize.id === "cash1000") { const amt = prize.id === "cash500" ? 500 : 1000; seat.cash += amt; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins GOLD ${money(amt)}!`); checkGoal(table, seat, now); }
    else if (prize.id === "walkiesCard") { seat.walkiesCards = (seat.walkiesCards ?? 0) + 1; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins GOLD — a Get Out of Jail card!`); }
    else if (prize.id === "super") {
      if (spinChoices(table, seat, "super").length) spinResult(table, seat, now, true, `Spin or Cash: ${name} wins GOLD — super extension! Choose a property.`, "super");
      else { seat.cash += 250; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins GOLD — super extension pays ${money(250)} instead.`); }
    }
    return;
  }
  if (section.id === "cash350") { seat.cash += 350; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins ${money(350)}!`); checkGoal(table, seat, now); }
  else if (section.id === "doublerent") { seat.doubleRent = (seat.doubleRent ?? 0) + 3; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins double rent for 3 turns!`); }
  else if (section.id === "freebuild") {
    if (spinChoices(table, seat, "freebuild").length) spinResult(table, seat, now, true, `Spin or Cash: ${name} wins a free build! Choose a property.`, "freebuild");
    else { seat.cash += 200; spinResult(table, seat, now, true, `Spin or Cash: ${name} wins a free build — ${money(200)} instead.`); }
  }
  else if (section.id === "payeach") {
    spinResult(table, seat, now, false, `Spin or Cash: ${name} pays ${money(50)} to everyone.`);
    for (const other of living(table)) {
      if (other.id === seat.id || seat.out || table.phase === "over") continue;
      pay(table, seat.id, 50, other.id, now);
      if (table.phase === "debt") break;
    }
    // Debt from paying everyone: remaining moves are forfeited, settle flow owns the turn.
    if (table.phase === "debt") { table.spin = null; }
  }
  else if (section.id === "doublepaid") { seat.doublePaid = true; spinResult(table, seat, now, false, `Spin or Cash: ${name}'s next rent is doubled.`); }
  else if (section.id === "walkies") {
    spinResult(table, seat, now, false, `Spin or Cash: ${name} goes straight to Jail.`);
    const jailIndex = SPACES.findIndex((space) => space.kind === "jail");
    const from = seat.pos;
    seat.pos = jailIndex;
    seat.jail = 3;
    seat.justJailed = true;
    seat.walkiesTrips = (seat.walkiesTrips ?? 0) + 1;
    table.held = false;
    if (spin) { spin.remaining = 0; spin.dest = jailIndex; }
    table.moves = [...(table.moves ?? []), { n: (table.moveSeq = (table.moveSeq ?? 0) + 1), seatId: seat.id, die: 0, from, to: jailIndex, travel: true }].slice(-16);
  }
  void rng;
}

function runSpin(table: Table, seat: Seat, command: Command, now: number, rng: Rng): void {
  if (table.phase !== "spin" || !table.spin) throw new BoardError("No spin is open.");
  const spin = table.spin;
  if (spin.seatId !== seat.id) throw new BoardError("It's not your spin.");
  if (command.type === "spinCash") {
    if (spin.stage !== "choice") throw new BoardError("Choose Spin or Cash first.");
    seat.cash += START_SALARY;
    spin.result = null;
    spinResult(table, seat, now, true, `Spin or Cash: ${seat.name} takes the cash ${money(START_SALARY)}.`);
    checkGoal(table, seat, now);
    return;
  }
  if (command.type === "spinSpin") {
    if (spin.stage !== "choice") throw new BoardError("Choose Spin or Cash first.");
    spin.stage = "gold";
    spin.startedAt = now;
    table.turnStartedAt = now;
    pushLog(table, `Spin or Cash: ${seat.name} spins!`, now, 0);
    return;
  }
  if (command.type === "spinStop") {
    if (spin.stage !== "wheel") throw new BoardError("The wheel isn't spinning.");
    spin.result = spinSectionForRoll(rng());
    spin.stage = "landing";
    spin.message = "The arrow is slowing down…";
    spin.startedAt = now;
    table.turnStartedAt = now;
    return;
  }
  if (command.type === "spinPick") {
    if (spin.stage !== "pick" || !spin.pickKind) throw new BoardError("Nothing to choose.");
    if (!spinChoices(table, seat, spin.pickKind).includes(command.space)) throw new BoardError("Choose one of your properties.");
    const lot = table.lots[command.space];
    const space = SPACES[command.space];
    if (spin.pickKind === "freebuild") {
      lot.buildings += 1;
      seat.housesBuilt = (seat.housesBuilt ?? 0) + 1;
      pushLog(table, `${seat.name} built a house on ${space.name} — free!`, now, command.space);
    } else {
      lot.super = (lot.super ?? 0) + 1;
      pushLog(table, `${seat.name} adds a super extension to ${space.name} — +${money(250)} rent.`, now, command.space);
    }
    resumeFromGo(table, seat, now, rng);
    return;
  }
}

// God mode (dev only): move the player whose turn it is to any space, with
// no dice. The token teleports — no step-by-step hop, no Start salary — and
// the landing resolves exactly as if the player had rolled there (buy,
// rent, Auction, Party Chest, fortune, tax, Jail). Only in phase "turn",
// so it never interrupts a buy, card, auction or chest. The sender can be
// any living player at the table; the token moved is always the current
// player's, so on the bot's turn it moves the bot. Bots never send it.
function godMove(table: Table, command: { type: "godMove"; space: number }, now: number, rng: Rng): void {
  if (table.settings.god !== true) throw new BoardError("God mode is off for this table.");
  if (table.phase !== "turn") throw new BoardError("God mode only moves on your turn.");
  const target = current(table);
  if (!target || target.out) throw new BoardError("Nobody to move.");
  if (target.jail > 0) throw new BoardError("That player is in jail.");
  const space = SPACES[command.space];
  if (!space) throw new BoardError("Pick a space on the board.");
  table.fortune = null;
  table.held = false;
  target.pos = command.space;
  pushLog(table, `${target.name} moves to ${space.name}.`, now);
  resolve(table, target, now, rng);
  finishLanding(table, now);
}

function decideBuy(table: Table, seat: Seat, take: boolean, now: number): void {
  if (table.phase !== "buy") throw new BoardError("Nothing is for sale.");
  const space = SPACES[seat.pos];
  const lot = table.lots[seat.pos];
  if ((space.kind !== "city" && space.kind !== "public") || !lot || lot.owner) throw new BoardError("Nothing is for sale.");
  if (take) {
    if (seat.cash < space.price) throw new BoardError("You can't afford that.");
    seat.cash -= space.price;
    lot.owner = seat.id;
    lot.buildings = 0;
    pushLog(table, `${seat.name} bought ${space.name} for ${money(space.price)}.`, now);
    announceSetIfComplete(table, seat, seat.pos, now);
    checkGoal(table, seat, now);
  }
  if (table.winnerId) return;
  table.phase = "turn";
  finishLanding(table, now);
}

function build(table: Table, seat: Seat, index: number, now: number): void {
  const space = SPACES[index];
  const lot = table.lots[index];
  if (!space || space.kind !== "city" || !lot || lot.owner !== seat.id) throw new BoardError("You don't own that city.");
  if (!ownsSet(table, seat.id, index)) throw new BoardError("Own the whole colour first.");
  if (lot.buildings >= 3) throw new BoardError("That city is full.");
  if (seat.cash < space.build) throw new BoardError("Not enough cash.");
  seat.cash -= space.build;
  lot.buildings += 1;
  seat.housesBuilt = (seat.housesBuilt ?? 0) + 1;
  pushLog(table, `${seat.name} built a house on ${space.name} — ${money(space.build)}.`, now);
}

function sell(table: Table, seat: Seat, command: Command, now: number): void {
  if (command.type !== "sell") return;
  const lot = table.lots[command.space];
  const space = SPACES[command.space];
  if (!lot || lot.owner !== seat.id || (space.kind !== "city" && space.kind !== "public")) throw new BoardError("You don't own that.");
  // Whole-thing sale only: 80% of (price + buildings). There is no selling
  // of individual buildings. The annex/summerhouse go with the property
  // (they were free fortune extras, so they add no cash value of their own).
  // The remaining properties of a broken set keep this same sell price and
  // can no longer be built on — build() and buildChoices() both require
  // ownsSet, which is false once the set is broken.
  const buildings = space.kind === "city" ? lot.buildings * space.build : 0;
  const paid = saleValue(space.price + buildings);
  seat.cash += paid;
  lot.owner = null;
  lot.buildings = 0;
  lot.annex = 0;
  lot.summer = false;
  lot.super = 0;
  pushLog(table, `${seat.name} sells ${space.name} for ${money(paid)}.`, now);
  checkGoal(table, seat, now);
  if (table.phase === "debt") settle(table, now);
}

function runAuction(table: Table, seat: Seat, command: Command, now: number): void {
  if (table.phase !== "auction" || !table.auction) throw new BoardError("No auction is open.");
  const auction = table.auction;
  if (command.type === "auctionStart") {
    if (auction.step !== "offer" || seat.id !== auction.landerId) throw new BoardError("You can't start this auction.");
    if (tradeableCount(table, seat.id) === 0) throw new BoardError("You have nothing to auction.");
    auction.step = "lander";
    auction.pick = null;
    table.turnStartedAt = now;
    return;
  }
  if (command.type === "auctionBack") {
    if (seat.id !== auction.landerId) throw new BoardError("You aren't in this auction.");
    if (auction.step === "lander") { auction.step = "offer"; auction.pick = null; auction.landerSpace = null; }
    else if (auction.step === "who") { auction.step = "lander"; auction.pick = null; auction.landerSpace = null; auction.partnerId = null; }
    else if (auction.step === "partner" && auction.tvFlow) { auction.step = "who"; auction.pick = null; auction.partnerId = null; auction.partnerSpace = null; }
    else throw new BoardError("You can't go back now.");
    table.turnStartedAt = now;
    return;
  }
  if (command.type === "auctionPickPartner") {
    if (!auction.tvFlow || auction.step !== "who" || seat.id !== auction.landerId) throw new BoardError("You aren't choosing a partner.");
    const partner = byId(table, command.playerId);
    if (!partner || partner.out || partner.id === seat.id || partner.jail > 0) throw new BoardError("Choose another player.");
    const lot = table.lots[command.space];
    const space = SPACES[command.space];
    if (!lot || lot.owner !== partner.id || (space?.kind !== "city" && space?.kind !== "public")) throw new BoardError("Choose one of their properties.");
    if (ownsSet(table, partner.id, command.space)) throw new BoardError("That property is part of a complete set.");
    auction.partnerId = partner.id;
    auction.partnerSpace = command.space;
    auction.pick = null;
    auction.step = "accept";
    table.turnStartedAt = now;
    pushLog(table, `${seat.name} offers ${space.name} for ${SPACES[auction.landerSpace ?? -1]?.name ?? "a property"}.`, now);
    return;
  }
  if (command.type === "auctionPass") {
    // Only the lander or the partner can pass — never any other seat, and
    // never automatically. (At step "who" the partner is not set yet, so
    // only the lander can pass there.)
    const involved = seat.id === auction.landerId || seat.id === auction.partnerId;
    if (!involved) throw new BoardError("You aren't in this auction.");
    pushLog(table, `${seat.name} passes. The auction ends.`, now);
    table.auction = null;
    table.phase = "turn";
    finishLanding(table, now);
    return;
  }
  if (command.type === "auctionWho") {
    if (auction.step !== "who" || seat.id !== auction.landerId) throw new BoardError("You aren't choosing a partner.");
    const partner = byId(table, command.playerId);
    if (!partner || partner.out || partner.id === seat.id) throw new BoardError("Choose another player.");
    if (partner.jail > 0) throw new BoardError("They're in jail.");
    // Only a partner with a tradeable property can be chosen: one who owns
    // nothing but complete sets has nothing the auction may take.
    if (tradeableCount(table, partner.id) === 0) {
      pushLog(table, `${partner.name} has nothing to trade.`, now);
      table.auction = null;
      table.phase = "turn";
      finishLanding(table, now);
      return;
    }
    auction.partnerId = partner.id;
    auction.step = auction.tvFlow && auction.landerSpace != null ? "partner" : "lander";
    auction.pick = null;
    table.turnStartedAt = now;
    return;
  }
  if (command.type === "auctionSelect") {
    const forcedPartner = auction.forced === true && auction.step === "partner";
    const actor = forcedPartner ? auction.landerId : auction.step === "partner" ? auction.partnerId : auction.landerId;
    if (auction.step === "who" || seat.id !== actor) throw new BoardError("It isn't your pick.");
    const lot = table.lots[command.space];
    const space = SPACES[command.space];
    if (forcedPartner) {
      // The lander picks a rival's property — any free rival's, not their own.
      // Never a property that is part of a complete set: a set can never
      // be broken up by an auction, bot or human.
      if (!lot || !lot.owner || lot.owner === seat.id || (space?.kind !== "city" && space?.kind !== "public")) throw new BoardError("Choose a rival's property.");
      if (ownsSet(table, lot.owner, command.space)) throw new BoardError("That property is part of a complete set.");
      auction.partnerId = lot.owner;
      auction.pick = command.space;
      return;
    }
    if (!lot || lot.owner !== seat.id || (space?.kind !== "city" && space?.kind !== "public")) throw new BoardError("Choose a property you own.");
    if (ownsSet(table, seat.id, command.space)) throw new BoardError("That property is part of a complete set.");
    auction.pick = command.space;
    return;
  }
  if (command.type === "auctionConfirm") {
    // TV Mode: the partner (Player B) decides the swap, not the lander.
    const acceptBy = auction.acceptBy === "partner" ? auction.partnerId : auction.landerId;
    if (auction.step === "accept" && seat.id === acceptBy && auction.landerSpace != null && auction.partnerSpace != null && auction.partnerId) {
      trade(table, auction.landerId, auction.landerSpace, auction.partnerId, auction.partnerSpace, now);
      table.auction = null;
      table.phase = "turn";
      finishLanding(table, now);
      return;
    }
    if (auction.pick == null) throw new BoardError("Choose a property first.");
    if (auction.step === "lander" && seat.id === auction.landerId) {
      auction.landerSpace = auction.pick;
      auction.pick = null;
      auction.step = auction.tvFlow ? "who" : "partner";
      table.turnStartedAt = now;
      return;
    }
    if (auction.step === "partner" && auction.landerSpace != null && (auction.forced === true ? seat.id === auction.landerId : seat.id === auction.partnerId)) {
      auction.partnerSpace = auction.pick;
      auction.pick = null;
      auction.step = "accept";
      const offered = SPACES[auction.partnerSpace]?.name ?? "a property";
      const mine = SPACES[auction.landerSpace]?.name ?? "a property";
      pushLog(table, `${seat.name} offers ${offered} for ${mine}.`, now);
      return;
    }
    throw new BoardError("You can't confirm that.");
  }
}

function trade(table: Table, leftId: string, leftSpace: number, rightId: string, rightSpace: number, now: number): void {
  const left = byId(table, leftId);
  const right = byId(table, rightId);
  const leftLot = table.lots[leftSpace];
  const rightLot = table.lots[rightSpace];
  if (!left || !right || !leftLot || !rightLot) throw new BoardError("That trade fell through.");
  leftLot.owner = rightId;
  rightLot.owner = leftId;
  left.cash += TRADE_BONUS;
  right.cash += TRADE_BONUS;
  pushLog(table, `${left.name} and ${right.name} trade and each collect ${money(TRADE_BONUS)}.`, now);
  announceSetIfComplete(table, left, rightSpace, now);
  announceSetIfComplete(table, right, leftSpace, now);
  checkGoal(table, left, now);
  checkGoal(table, right, now);
}

function resolve(table: Table, seat: Seat, now: number, rng: Rng): void {
  if (table.phase === "over") return;
  const space = SPACES[seat.pos];
  if (!space) return;
  if (space.kind === "start") return;
  if (space.kind === "jail") {
    if ((seat.walkiesCards ?? 0) > 0) {
      seat.walkiesCards = (seat.walkiesCards ?? 0) - 1;
      pushLog(table, `${seat.name} uses a Get Out of Jail card — no cost.`, now);
      return;
    }
    seat.jail = 3;
    seat.justJailed = true;
    seat.doubles = 0;
    seat.walkiesTrips = (seat.walkiesTrips ?? 0) + 1;
    table.held = false;
    return;
  }
  if (space.kind === "tax") return payTax(table, seat, now);
  if (space.kind === "chest") {
    if (table.settings.partyChest === false) {
      const instead = table.settings.chestInstead ?? "fortune";
      if (instead === "tax") return payTax(table, seat, now);
      if (instead === "gone") return;
      return drawFortune(table, seat, now, rng);
    }
    return beginChest(table, now, rng);
  }
  if (space.kind === "fortune") return drawFortune(table, seat, now, rng);
  if (space.kind === "auction") return openAuction(table, seat, now);
  if (space.kind !== "city" && space.kind !== "public") return;
  const lot = table.lots[seat.pos];
  if (!lot || !lot.owner) {
    if (seat.cash >= space.price) {
      table.phase = "buy";
      table.turnStartedAt = now;
    } else pushLog(table, `${seat.name} is too poor for ${space.name}.`, now);
    return;
  }
  if (lot.owner === seat.id) return;
  if ((seat.rentShield ?? 0) > 0) {
    pushLog(table, `${seat.name}'s rent shield covers ${space.name}.`, now);
    return;
  }
  let due = rentAmount(table, seat.pos);
  if (seat.doublePaid && due > 0) { due *= 2; seat.doublePaid = false; }
  const owner = byId(table, lot.owner);
  if (due <= 0 || !owner) {
    pushLog(table, `No rent on ${space.name}.`, now);
    return;
  }
  pay(table, seat.id, due, owner.id, now);
  seat.rentPaid = (seat.rentPaid ?? 0) + due;
  if (due >= 100) seat.bigRentCount = (seat.bigRentCount ?? 0) + 1;
  if (due > (seat.biggestRentPaid ?? 0)) {
    seat.biggestRentPaid = due;
    seat.biggestRentSpace = seat.pos;
  }
  owner.rentCollected = (owner.rentCollected ?? 0) + due;
  if (table.phase !== "debt") pushLog(table, `${seat.name} paid ${money(due)} rent on ${space.name}.`, now);
}

export function pickChestGame(pool: readonly GameId[], recent: readonly GameId[], rng: Rng): GameId {
  if (pool.length === 0) return "fast";
  const weight = (id: GameId) => (id === recent[0] ? 0.25 : id === recent[1] ? 0.5 : 1);
  const weights = pool.map(weight);
  const total = weights.reduce((sum, value) => sum + value, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i += 1) {
    roll -= weights[i] ?? 0;
    if (roll < 0) return pool[i] ?? pool[0] ?? "fast";
  }
  return pool[pool.length - 1] ?? "fast";
}

export function nextChestRecent(recent: readonly GameId[], picked: GameId): GameId[] {
  const previous = recent[0];
  return previous ? [picked, previous] : [picked];
}

function beginChest(table: Table, now: number, rng: Rng): void {
  const enabled = (table.settings.chestGames ?? ACTIVE_IDS).filter(isActiveId);
  const pool = enabled.length ? enabled : ACTIVE_IDS;
  const recent = table.chestRecent ?? [];
  const game = pickChestGame(pool, recent, rng);
  table.chestRecent = nextChestRecent(recent, game);
  table.chestSeq += 1;
  const prize = CHEST_PRIZES[Math.floor(rng() * CHEST_PRIZES.length)] ?? CHEST_PRIZES[0];
  table.chest = { id: table.chestSeq, game, seed: Math.floor(rng() * 1_000_000_000) || 1, startedAt: now, doneAt: null, result: "", ready: [], playAt: null, prize };
  table.phase = "chest";
  table.chestScores = [];
  pushLog(table, `Party Chest: ${GAMES[game].name}.`, now);
}

const FORTUNE_AMOUNTS = [25, 50, 100, 150, 200];

function markReady(table: Table, playerId: string, now: number, rng: Rng): void {
  if (table.phase !== "chest" || !table.chest) throw new BoardError("No chest game is running.");
  const seat = byId(table, playerId);
  if (!seat || seat.out) throw new BoardError("You're out of this game.");
  if (!table.chest.ready.includes(playerId)) table.chest.ready.push(playerId);
  const need = living(table).map((item) => item.id);
  if (!table.chest.playAt && need.every((id) => table.chest?.ready.includes(id))) {
    if (table.chest.prize == null) {
      const index = Math.floor(rng() * CHEST_PRIZES.length);
      table.chest.prize = CHEST_PRIZES[index] ?? CHEST_PRIZES[0];
    }
    table.chest.playAt = now + CHEST_SPIN_MS + CHEST_PRIZE_HOLD_MS + CHEST_COUNT_MS;
  }
}

function payTax(table: Table, seat: Seat, now: number): void {
  const due = table.tax;
  seat.taxLands = (seat.taxLands ?? 0) + 1;
  pay(table, seat.id, due, "bank", now);
  table.tax += 25;
  if (table.phase !== "debt") pushLog(table, `${seat.name} paid ${money(due)} tax`, now);
}

const CARD_KINDS = ["cash", "shop", "heist", "repo", "swap", "annex", "summer", "travel"] as const;
// Fortune travel only flies to the bottom edge — the run-up to Go
// (Glasgow through Chelsea). No greens/blues (left edge) and nothing from
// the top or right edges.
const TRAVEL_NAMES = ["Glasgow", "Edinburgh", "Fulham", "M&S", "Richmond", "Chelsea"];
// How long the token sits on Fortune while the "travels to" announcement
// shows, before the fly starts. The announcement bubble lasts 2.5s, so
// 1.5s leaves it visible while the token flies and lands.
const TRAVEL_ANNOUNCE_MS = 1500;

function drawFortune(table: Table, seat: Seat, now: number, rng: Rng): void {
  seat.fortuneDrawn = (seat.fortuneDrawn ?? 0) + 1;
  const kind = CARD_KINDS[Math.floor(rng() * CARD_KINDS.length)] ?? "cash";
  if (kind === "cash") return cashFortune(table, seat, rng, now);
  if (kind === "repo") return repossess(table, seat, rng, now);
  if (kind === "travel") return travelTo(table, seat, now, rng);
  const title = cardTitle(kind);
  // A Forced Auction uses the auction window, not the card popup: the
  // lander picks both sides (theirs, then a rival's) in the two boxes.
  if (kind === "swap") {
    if (openForcedAuction(table, seat, now)) {
      pushLog(table, `${seat.name} draws ${title}.`, now);
      return;
    }
    const text = `${seat.name} draws ${title}, but there is nothing to choose.`;
    table.fortune = { text };
    pushLog(table, text, now);
    return;
  }
  if (cardChoices(table, seat, kind, "pick").length === 0) {
    const text = `${seat.name} draws ${title}, but there is nothing to choose.`;
    table.fortune = { text };
    pushLog(table, text, now);
    return;
  }
  table.phase = "card";
  table.turnStartedAt = now;
  table.fortune = { text: title, kind, step: "pick", pick: null, mine: null };
  pushLog(table, `${seat.name} draws ${title}.`, now);
}

function cardTitle(kind: CardKind): string {
  if (kind === "shop") return "Online shop";
  if (kind === "heist") return "Heist";
  if (kind === "swap") return "Forced auction";
  if (kind === "annex") return "Annex";
  return "Summer house";
}

function cashFortune(table: Table, seat: Seat, rng: Rng, now: number): void {
  const amount = FORTUNE_AMOUNTS[Math.floor(rng() * FORTUNE_AMOUNTS.length)] ?? 25;
  const gain = rng() < 0.5;
  let text = `${seat.name} found ${money(amount)}`;
  if (gain) {
    seat.cash += amount;
    checkGoal(table, seat, now);
  } else {
    const others = living(table).filter((other) => other.id !== seat.id);
    const giveToPlayer = rng() < 0.5 && others.length > 0;
    if (giveToPlayer) {
      const other = others[Math.floor(rng() * others.length)] ?? others[0];
      if (other) {
        pay(table, seat.id, amount, other.id, now);
        text = `Unlucky! ${seat.name} paid ${money(amount)} to ${other.name}.`;
      }
    } else {
      pay(table, seat.id, amount, "bank", now);
      text = `Unlucky! ${seat.name} paid ${money(amount)} to the bank.`;
    }
  }
  table.fortune = { text };
  pushLog(table, text, now);
}

function repossess(table: Table, seat: Seat, rng: Rng, now: number): void {
  const owned = SPACES.flatMap((space, index) => (space.kind === "city" && table.lots[index]?.owner === seat.id && (table.lots[index]?.buildings ?? 0) > 0 ? [index] : []));
  if (owned.length === 0) {
    const text = `${seat.name} is in luck, has no buildings to give.`;
    table.fortune = { text };
    pushLog(table, text, now);
    return;
  }
  const index = owned[Math.floor(rng() * owned.length)] ?? owned[0];
  const lot = index == null ? null : table.lots[index];
  if (!lot || index == null) return;
  lot.buildings -= 1;
  const text = `Unlucky! ${seat.name}'s property on ${SPACES[index]?.name ?? "a city"} goes back to the bank.`;
  table.fortune = { text };
  pushLog(table, text, now);
}

function travelTo(table: Table, seat: Seat, now: number, rng: Rng): void {
  const stops = TRAVEL_NAMES.map((name) => SPACES.findIndex((space) => space.name === name)).filter((index) => index >= 0 && index !== seat.pos);
  const index = stops[Math.floor(rng() * stops.length)] ?? stops[0];
  if (index == null) return;
  if (table.phase === "over") return;
  // Order of events: the token stays on Fortune while the announcement
  // shows, then the fly happens, then the destination resolves on landing.
  // So we only announce and park the travel here; the move and the
  // destination action happen in tick() once the announcement has shown.
  const text = `${seat.name} travels to ${SPACES[index]?.name ?? "a space"}.`;
  table.fortune = { text };
  table.pendingTravel = { seatId: seat.id, to: index, at: now };
  pushLog(table, text, now);
}

// The fly has had its announcement beat: move the token to the destination
// (the client flies it) and trigger the destination's action on landing.
function resolveTravel(table: Table, now: number, rng: Rng): void {
  const pending = table.pendingTravel;
  if (!pending || table.phase === "over") return;
  const seat = byId(table, pending.seatId);
  if (!seat || seat.out) { table.pendingTravel = null; return; }
  const index = pending.to;
  const prev = seat.pos;
  const dist = (index - prev + SPACES.length) % SPACES.length;
  seat.pos = index;
  seat.spacesMoved = (seat.spacesMoved ?? 0) + dist;
  table.rolls = (table.rolls ?? 0) + 1;
  table.moves = [...(table.moves ?? []), { n: (table.moveSeq = (table.moveSeq ?? 0) + 1), seatId: seat.id, die: dist, from: prev, to: index, travel: true }].slice(-16);
  if (dist > 0 && seat.pos < prev) {
    seat.cash += START_SALARY;
    pushLog(table, `${seat.name} received ${money(START_SALARY)}.`, now);
    checkGoal(table, seat, now);
  }
  table.pendingTravel = null;
  resolve(table, seat, now, rng);
  // The destination has resolved: settle the turn now. Buy stays open for
  // the traveller; rent, too-poor and own-property landings pass the turn
  // (or grant roll-again on a 6/double), exactly as a normal landing does.
  finishLanding(table, now);
}

function looseProperty(table: Table, index: number): boolean {
  const space = SPACES[index];
  const lot = table.lots[index];
  if (!space || !lot?.owner || (space.kind !== "city" && space.kind !== "public")) return false;
  if (space.kind === "public") return true;
  return !ownsSet(table, lot.owner, index);
}

function cardChoices(table: Table, seat: Seat, kind: CardKind, step: "pick" | "theirs"): number[] {
  if (kind === "shop") {
    return SPACES.flatMap((space, index) => {
      const lot = table.lots[index];
      if ((space.kind !== "city" && space.kind !== "public") || !lot || lot.owner) return [];
      return seat.cash >= space.price ? [index] : [];
    });
  }
  if (kind === "heist") {
    return SPACES.flatMap((_, index) => {
      const lot = table.lots[index];
      return lot?.owner && lot.owner !== seat.id && looseProperty(table, index) && !((byId(table, lot.owner)?.stealShield ?? 0) > 0) ? [index] : [];
    });
  }
  if (kind === "annex") {
    return SPACES.flatMap((_, index) => (table.lots[index]?.owner === seat.id && !table.lots[index]?.summer ? [index] : []));
  }
  if (kind === "summer") {
    return SPACES.flatMap((_, index) => {
      const lot = table.lots[index];
      return lot?.owner === seat.id && !lot.summer && !(lot.annex ?? 0) ? [index] : [];
    });
  }
  if (step === "pick") return SPACES.flatMap((_, index) => (table.lots[index]?.owner === seat.id && looseProperty(table, index) ? [index] : []));
  return SPACES.flatMap((_, index) => {
    const lot = table.lots[index];
    const owner = lot?.owner ? byId(table, lot.owner) : null;
    return owner && owner.id !== seat.id && owner.jail <= 0 && looseProperty(table, index) ? [index] : [];
  });
}

export function cardTargets(table: Table): number[] {
  if (table.phase !== "card" || !table.fortune || !("kind" in table.fortune)) return [];
  const seat = table.seats[table.turn];
  if (!seat) return [];
  return cardChoices(table, seat, table.fortune.kind, table.fortune.step);
}

export function faceOf(table: Table, index: number): { kind: string; name: string } {
  const space = SPACES[index];
  if (!space) return { kind: "start", name: "" };
  if (space.kind === "chest" && table.settings.partyChest === false) {
    const instead = table.settings.chestInstead ?? "fortune";
    if (instead === "tax") return { kind: "tax", name: "Tax" };
    if (instead === "gone") return { kind: "gone", name: "" };
    return { kind: "fortune", name: "Fortune" };
  }
  return { kind: space.kind, name: space.name };
}

function runCard(table: Table, seat: Seat, command: Command, now: number): void {
  if (table.phase !== "card" || !table.fortune || !("kind" in table.fortune)) throw new BoardError("No card is open.");
  if (table.seats[table.turn]?.id !== seat.id) throw new BoardError("It's not your turn.");
  const play = table.fortune;
  if (command.type === "cardPass") {
    pushLog(table, `${seat.name} passes.`, now);
    table.fortune = null;
    table.phase = "turn";
    finishLanding(table, now);
    return;
  }
  if (command.type === "cardPick") {
    if (!cardChoices(table, seat, play.kind, play.step).includes(command.space)) throw new BoardError("Choose a highlighted property.");
    play.pick = command.space;
    return;
  }
  if (command.type !== "cardConfirm" || play.pick == null) throw new BoardError("Choose a property first.");
  const index = play.pick;
  const space = SPACES[index];
  const lot = table.lots[index];
  if (!space || !lot) throw new BoardError("That property is gone.");
  if (play.kind === "shop") {
    if (lot.owner || (space.kind !== "city" && space.kind !== "public") || seat.cash < space.price) throw new BoardError("You can't buy that.");
    seat.cash -= space.price;
    lot.owner = seat.id;
    lot.buildings = 0;
    pushLog(table, `${seat.name} bought ${space.name} for ${money(space.price)}.`, now);
    announceSetIfComplete(table, seat, index, now);
    checkGoal(table, seat, now);
  } else if (play.kind === "heist") {
    const victim = byId(table, lot.owner ?? "");
    if (!lot.owner || lot.owner === seat.id || !victim) throw new BoardError("Choose an opponent's property.");
    lot.owner = seat.id;
    pushLog(table, `${seat.name} steals ${space.name} from ${victim.name}.`, now);
    announceSetIfComplete(table, seat, index, now);
  } else if (play.kind === "annex") {
    if (lot.owner !== seat.id || lot.summer) throw new BoardError("Choose one of your properties.");
    lot.annex = (lot.annex ?? 0) + 1;
    pushLog(table, `${seat.name} adds an Annex on ${space.name}.`, now);
  } else if (play.kind === "summer") {
    if (lot.owner !== seat.id || lot.summer || (lot.annex ?? 0) > 0) throw new BoardError("That property already has an extra.");
    lot.summer = true;
    pushLog(table, `${seat.name} adds a Summer house on ${space.name}.`, now);
  } else if (play.step === "pick") {
    play.mine = index;
    play.pick = null;
    play.step = "theirs";
    if (cardChoices(table, seat, "swap", "theirs").length === 0) {
      pushLog(table, "Nobody else has a property to swap.", now);
      table.fortune = null;
      table.phase = "turn";
      finishLanding(table, now);
      return;
    }
    pushLog(table, `${seat.name} offers ${space.name}.`, now);
    return;
  } else if (play.mine != null) {
    trade(table, seat.id, play.mine, lot.owner ?? "", index, now);
  }
  if (table.winnerId) return;
  table.fortune = null;
  table.phase = "turn";
  finishLanding(table, now);
}

function openForcedAuction(table: Table, seat: Seat, now: number): boolean {
  // The lander must own a tradeable property, and at least one free rival
  // must own one too — a side that owns only complete sets has no valid
  // pick, so the auction must not open at all. No "who" step — the rival
  // is set by the property the lander picks in the partner step.
  if (tradeableCount(table, seat.id) === 0) return false;
  const rivals = living(table).filter((other) => other.id !== seat.id && other.jail <= 0 && tradeableCount(table, other.id) > 0);
  if (rivals.length === 0) return false;
  table.auction = {
    landerId: seat.id,
    partnerId: null,
    step: "lander",
    pick: null,
    landerSpace: null,
    partnerSpace: null,
    forced: true,
  };
  table.phase = "auction";
  table.turnStartedAt = now;
  return true;
}

function openAuction(table: Table, seat: Seat, now: number): void {
  // TV Mode: the auction is a forced-style trade — the lander picks their
  // own property, then a rival's (which sets the partner), and the partner
  // (Player B) decides whether to accept the swap.
  if (table.tv) {
    table.auction = {
      landerId: seat.id,
      partnerId: null,
      step: "offer",
      pick: null,
      landerSpace: null,
      partnerSpace: null,
      forced: true,
      acceptBy: "partner",
      tvFlow: true,
    };
    table.phase = "auction";
    table.turnStartedAt = now;
    return;
  }
  const rivals = living(table).filter((other) => other.id !== seat.id);
  const free = rivals.filter((other) => other.jail <= 0);
  const traders = free.filter((other) => tradeableCount(table, other.id) > 0);
  if (propertyCount(table, seat.id) === 0) {
    pushLog(table, `${seat.name} has nothing to auction.`, now);
    return;
  }
  // No free rival owns a property, so no trade is possible — but never pass
  // for the player. Open the auction so they explicitly pass (or pick a
  // rival, who then has nothing to trade). The auction opens with step
  // "who" and no partner, exactly as when there are several traders.
  const partner = traders.length === 1 ? traders[0] : null;
  table.auction = {
    landerId: seat.id,
    partnerId: partner?.id ?? null,
    step: partner ? "lander" : "who",
    pick: null,
    landerSpace: null,
    partnerSpace: null,
  };
  table.phase = "auction";
  table.turnStartedAt = now;
  // No announcement log here: landing on Auction should go straight to the
  // auction desk, with no announcement bubble first.
}

function pay(table: Table, fromId: string, amount: number, to: string | "bank", now: number): void {
  if (amount <= 0) return;
  const from = byId(table, fromId);
  if (!from || from.out) return;
  if (from.cash - amount >= cashFloor(table)) {
    from.cash -= amount;
    give(table, to, amount, now);
    if (netWorth(table, from) <= 0) eliminate(table, from, now);
    return;
  }
  if (!table.settings.sellToSurvive || !hasAsset(table, from.id)) {
    if (from.cash > 0) give(table, to, from.cash, now);
    from.cash = 0;
    eliminate(table, from, now);
    return;
  }
  table.dues.push({ from: fromId, amount, to });
  table.phase = "debt";
  pushLog(table, `${from.name} must sell to pay ${money(amount)}.`, now);
}

function settle(table: Table, now: number): void {
  while (table.dues.length && table.phase !== "over") {
    const due = table.dues[0];
    if (!due) break;
    const from = byId(table, due.from);
    if (!from || from.out) {
      table.dues.shift();
      continue;
    }
    if (from.cash - due.amount >= cashFloor(table)) {
      table.dues.shift();
      from.cash -= due.amount;
      give(table, due.to, due.amount, now);
      if (netWorth(table, from) <= 0) eliminate(table, from, now);
      continue;
    }
    if (!table.settings.sellToSurvive || !hasAsset(table, from.id)) {
      table.dues.shift();
      if (from.cash > 0) give(table, due.to, from.cash, now);
      from.cash = 0;
      eliminate(table, from, now);
      continue;
    }
    table.phase = "debt";
    return;
  }
  if (table.phase === "over") return;
  if (table.phase === "debt") table.phase = "turn";
  finishLanding(table, now);
}

function finishLanding(table: Table, now: number): void {
  if (table.phase === "over" || table.dues.length) return;
  // A Fortune travel is still in flight: the token sits on Fortune while
  // the announcement shows, and the destination has not resolved yet. The
  // turn must not pass until the fly lands and resolveTravel settles it —
  // otherwise the destination's Buy/Pass opens on the next player's turn
  // and nobody can act.
  if (table.pendingTravel) return;
  if (table.phase === "spin" || table.phase === "buy" || table.phase === "chest" || table.phase === "chest-done" || table.phase === "auction" || table.phase === "offer" || table.phase === "bids" || table.phase === "pick" || table.phase === "card" || table.phase === "debt") return;
  const seat = table.seats[table.turn];
  if (!seat || seat.out) {
    nextPlayer(table, now);
    return;
  }
  if (seat.justJailed && seat.jail > 0) {
    table.phase = "turn";
    table.locked = false;
    table.held = false;
    table.turnStartedAt = now;
    return;
  }
  if (table.held) {
    // Rolling a 6 (one die) or a double (two dice) gives you another roll,
    // and the roll-again turn is a clean turn for actions: the player can
    // buy, sell and build on it exactly as on their first roll, instead of
    // being locked out once they have rolled.
    table.phase = "turn";
    table.locked = false;
    table.turnStartedAt = now;
    const card = table.fortune && !("kind" in table.fortune) ? table.fortune.text : "";
    const resolved = table.log[0] ?? "";
    // Don't overwrite a fortune card's resolution (a steal, an Annex, a
    // Summer house, a shop buy) with "rolls again" — the resolution is the
    // announcement the players need to see, and the Roll button already
    // says "Roll again".
    const isResolution = / steals |adds an Annex|adds a Summer house|bought .* for /.test(resolved);
    if (!((card && resolved === card) || isResolution)) pushLog(table, `${seat.name} rolls again.`, now);
    return;
  }
  seat.missed = 0;
  nextPlayer(table, now);
}

function nextPlayer(table: Table, now: number): void {
  if (table.phase === "over") return;
  const leaving = table.seats[table.turn];
  if (leaving && !leaving.out) {
    if ((leaving.rentShield ?? 0) > 0) leaving.rentShield = (leaving.rentShield ?? 0) - 1;
    if ((leaving.stealShield ?? 0) > 0) leaving.stealShield = (leaving.stealShield ?? 0) - 1;
    if ((leaving.doubleRent ?? 0) > 0) leaving.doubleRent = (leaving.doubleRent ?? 0) - 1;
  }
  if (living(table).length <= 1) {
    crownLast(table, now);
    return;
  }
  const count = table.seats.length;
  const start = table.turn;
  let wrapped = false;
  for (let step = 1; step <= count; step += 1) {
    const index = (start + step) % count;
    if (index === 0) wrapped = true;
    if (!table.seats[index]?.out) {
      table.turn = index;
      break;
    }
  }
  if (wrapped) table.lap += 1;
  if (table.settings.rounds > 0 && table.lap >= table.settings.rounds) {
    endByWorth(table, now);
    return;
  }
  if (wrapped) snapshotWorth(table);
  table.held = false;
  table.locked = false;
  table.die = null;
  table.die2 = null;
  table.auction = null;
  table.phase = "turn";
  table.turnStartedAt = now;
  skipJail(table, now);
  if (wrapped && table.settings.spinCash !== false && table.settings.spinEveryRound !== true && !table.winnerId && (table.lap + 1) % 10 === 9) {
    pushLog(table, "Spin or Cash next round!", now, 0);
  }
}

function skipJail(table: Table, now: number, depth = 0): void {
  if (depth > 16 || table.phase === "over") return;
  const seat = current(table);
  if (seat.jail <= 0 || seat.justJailed || seat.out) return;
  const left = seat.jail;
  seat.jail -= 1;
  seat.walkiesTurns = (seat.walkiesTurns ?? 0) + 1;
  if (seat.jail === 0) seat.doubles = 0;
  seat.missed = 0;
  // Serving the last turn frees them: say so (the happy broke-out
  // announcer keys off this line), instead of "1 turn left" when the
  // count has just reached zero.
  if (seat.jail === 0) pushLog(table, `${seat.name} is out of jail — time served.`, now);
  else pushLog(table, `${seat.name} is in jail (${left} turn${left === 1 ? "" : "s"} left)`, now);
  nextPlayer(table, now);
}

function expire(table: Table, now: number, roll: () => number): void {
  if (table.phase === "spin" && table.spin) {
    const seat = byId(table, table.spin.seatId) ?? current(table);
    if (table.spin.stage === "choice") { runSpin(table, seat, { type: "spinCash" }, now, Math.random); return; }
    if (table.spin.stage === "wheel") { runSpin(table, seat, { type: "spinStop" }, now, Math.random); return; }
    if (table.spin.stage === "pick" && table.spin.pickKind) {
      const choices = spinChoices(table, seat, table.spin.pickKind);
      if (choices.length) { runSpin(table, seat, { type: "spinPick", space: choices[0] }, now, Math.random); return; }
    }
    // collect/gold/landing/flash/result advance on their own timers in
    // tick(); a turn timeout must never skip the arrow landing, the
    // 2.5s section flash, or applying the result.
    if (table.spin.stage !== "pick") return;
    resumeFromGo(table, seat, now, Math.random);
    return;
  }
  if (table.phase === "debt") {
    const due = table.dues[0];
    table.dues.shift();
    const debtor = due ? byId(table, due.from) : null;
    if (debtor) eliminate(table, debtor, now);
    if (table.winnerId) return;
    table.phase = "turn";
    settle(table, now);
    return;
  }
  if (table.phase === "turn" && current(table).justJailed) {
    current(table).justJailed = false;
    current(table).missed = 0;
    nextPlayer(table, now);
    return;
  }
  if (table.phase === "card") {
    const seat = current(table);
    table.fortune = null;
    table.phase = "turn";
    pushLog(table, `${seat.name} passes.`, now);
    finishLanding(table, now);
    return;
  }
  if (table.phase === "auction") {
    const seat = byId(table, table.auction?.landerId ?? "") ?? current(table);
    table.auction = null;
    table.phase = "turn";
    pushLog(table, `${seat.name} passes. The auction ends.`, now);
    finishLanding(table, now);
    return;
  }
  if (table.phase === "buy") {
    decideBuy(table, current(table), false, now);
    return;
  }
  if (table.phase === "turn") {
    const seat = current(table);
    if (!seat.justJailed && seat.jail <= 0) {
      doRoll(table, seat, now, Math.random, roll);
      return;
    }
  }
  const seat = current(table);
  seat.missed += 1;
  table.held = false;
  table.auction = null;
  pushLog(table, `${seat.name} missed a turn.`, now);
  if (seat.missed >= 3) {
    pushLog(table, `${seat.name} forfeits.`, now);
    eliminate(table, seat, now);
    if (table.phase === "over") return;
  }
  nextPlayer(table, now);
}

function chestNext(table: Table, playerId: string, now: number): void {
  if (table.phase !== "chest-done") throw new BoardError("The chest isn't finished.");
  if (!byId(table, playerId)) throw new BoardError("You're not at this table.");
  table.phase = "turn";
  table.chest = null;
  finishLanding(table, now);
}

function eliminate(table: Table, seat: Seat, now: number): void {
  if (seat.out) return;
  seat.out = true;
  seat.cash = 0;
  seat.jail = 0;
  table.lots.forEach((lot) => {
    if (lot.owner === seat.id) {
      lot.owner = null;
      lot.buildings = 0;
      lot.annex = 0;
      lot.summer = false;
      lot.super = 0;
    }
  });
  pushLog(table, `${seat.name} is out. Properties return to the bank.`, now);
  crownLast(table, now);
}

function crownLast(table: Table, now: number): void {
  const left = living(table);
  if (left.length === 1 && left[0]) end(table, left[0], `${left[0].name} is the last player standing.`, now);
}

function endByWorth(table: Table, now: number): void {
  const ranked = living(table).sort((a, b) => netWorth(table, b) - netWorth(table, a) || b.cash - a.cash || propertyCount(table, b.id) - propertyCount(table, a.id));
  const winner = ranked[0];
  if (winner) end(table, winner, `${winner.name} has the highest net worth.`, now);
}

function end(table: Table, seat: Seat, note: string, now: number): void {
  snapshotWorth(table);
  table.phase = "over";
  table.winnerId = seat.id;
  table.endNote = note;
  table.held = false;
  pushLog(table, note, now);
}

function checkGoal(table: Table, seat: Seat, now: number): void {
  if (table.phase === "over" || seat.out) return;
  if (netWorth(table, seat) >= table.settings.goal) end(table, seat, `${seat.name} reaches ${money(table.settings.goal)}.`, now);
}

function give(table: Table, to: string | "bank", amount: number, now: number): void {
  if (to === "bank" || amount <= 0) return;
  const seat = byId(table, to);
  if (!seat || seat.out) return;
  seat.cash += amount;
  checkGoal(table, seat, now);
}

function fillBotScores(table: Table, scores: ChestScore[], now: number): ChestScore[] {
  const chest = table.chest;
  if (table.phase !== "chest" || !chest?.playAt || now < chest.playAt + 1200) return scores;
  const have = new Set(scores.map((score) => score.playerId));
  const extra = table.seats.filter((seat) => seat.bot && !seat.out && !have.has(seat.id));
  if (chest.game === "quiz" || chest.game === "spelling") {
    // Decide each bot's final mark as soon as play starts, then drip-feed
    // it into the live bottom scores over the 30s round (monotonic, never
    // above the final mark), so bot pills move like everyone else's. The
    // final mark only joins the score list at the bot's usual landing
    // time, so award timing is unchanged.
    const kept = chest.botMarks ?? [];
    const keptIds = new Set(kept.map((score) => score.playerId));
    const fresh: ChestScore[] = [];
    for (const seat of extra) {
      if (keptIds.has(seat.id)) continue;
      fresh.push(botQuizScore(seat.id, chest.questions?.length ?? 12, Math.random));
    }
    if (fresh.length) chest.botMarks = [...kept, ...fresh];
    const elapsed = now - chest.playAt;
    const live = { ...(chest.liveScores ?? {}) };
    for (const mark of chest.botMarks ?? []) {
      if (have.has(mark.playerId)) continue;
      const shown = botLiveScore(mark.native, elapsed, quizBotDelay(mark.playerId));
      if (shown > (live[mark.playerId] ?? 0)) live[mark.playerId] = shown;
    }
    chest.liveScores = live;
    const playAt = chest.playAt;
    const bots = (chest.botMarks ?? []).filter((score) => !have.has(score.playerId) && now >= playAt + quizBotDelay(score.playerId));
    return bots.length ? scores.concat(bots) : scores;
  }
  if (extra.length === 0) return scores;
  return scores.concat(extra.map((seat) => botChestScore(chest.game, seat.id, Math.random)));
}

/** How much of a bot's final quiz mark is showing live at this point in
 * the round: nothing in the first moments, then a steady drip that reaches
 * the full mark by the bot's landing time. Monotonic in elapsed time. */
export function botLiveScore(finalNative: number, elapsedMs: number, delayMs: number): number {
  const final = Math.max(0, Math.floor(finalNative) || 0);
  if (final === 0 || elapsedMs <= 1500) return 0;
  const span = Math.max(4000, delayMs - 1500);
  const fraction = Math.min(1, (elapsedMs - 1500) / span);
  return Math.min(final, Math.floor(final * fraction));
}

/** Stable 14–26s so a bot's quiz score lands while the 30s round is still going. */
export function quizBotDelay(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (Math.imul(hash, 33) + id.charCodeAt(i)) >>> 0;
  return 14000 + (hash % 12000);
}

/** A bot answers until the 30s clock runs out. The score is correct answers only, so a tie ignores speed. */
export function botQuizScore(playerId: string, questionCount: number, rng: Rng): ChestScore {
  const skill = 0.52 + rng() * 0.26;
  const gap = 2500 + Math.floor(rng() * 2500);
  let time = 0;
  let correct = 0;
  const total = Math.max(0, Math.floor(questionCount));
  for (let i = 0; i < total; i += 1) {
    const step = gap * (0.8 + rng() * 0.4);
    if (time + step > 30000) break;
    time += step;
    if (rng() < skill) correct += 1;
  }
  return { playerId, native: correct, text: correct === 1 ? "1 correct" : `${correct} correct` };
}

export function botChestScore(game: GameId, playerId: string, rng: Rng): ChestScore {
  const spread = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
  if (game === "count") {
    const guesses = [spread(4, 11), spread(5, 14), spread(6, 16)];
    return { playerId, native: encodeGuesses(guesses), text: guesses.join(" ") };
  }
  if (game === "change") {
    // Same count-first encoding as Number Prompt: most correct rounds wins,
    // ties go to the lowest total time of the correct rounds.
    const done = spread(0, 3);
    const total = done ? spread(500 * done, 3000 * done) : 0;
    return { playerId, native: changeNative(done, total), text: `${done}/3 · ${(total / 1000).toFixed(2)}s` };
  }
  if (game === "memgrid") {
    const rounds = [0, 1, 2].map(() => ({ acc: spread(45, 100), ds: spread(40, 140) }));
    const acc = Math.round(rounds.reduce((sum, round) => sum + round.acc, 0) / rounds.length);
    return { playerId, native: acc, text: rounds.map((round) => `${round.acc}/${round.ds}`).join(" ") };
  }
  if (game === "fast") {
    const taps = spread(8, 26);
    return { playerId, native: taps, text: `£${taps}` };
  }
  if (game === "bugs") {
    const points = spread(20, 130);
    return { playerId, native: points, text: `£${points}` };
  }
  if (game === "numbers") {
    const points = spread(4, 18);
    return { playerId, native: points, text: String(points) };
  }
  if (game === "pattern") {
    const done = spread(1, 3);
    return { playerId, native: done * 1_000_000 + spread(20000, 120000), text: `${done}/3` };
  }
  if (game === "swipe") {
    const hits = spread(4, 14);
    return { playerId, native: hits * 1000 + spread(1000, 12000), text: `${hits} swipes` };
  }
  if (game === "prompt") {
    const done = spread(0, 3);
    const total = done ? spread(500 * done, 3000 * done) : 0;
    return { playerId, native: done * 1_000_000 + Math.max(0, 180000 - total), text: `${done}/3 · ${(total / 1000).toFixed(2)}s` };
  }
  if (game === "draw" || game === "holdtime" || game === "marble") {
    const ms = game === "marble" ? spread(3500, 11000) : game === "draw" ? spread(280, 850) : spread(350, 1600);
    return { playerId, native: ms, text: `${(ms / 1000).toFixed(2)}s` };
  }
  const points = spread(8, 40);
  return { playerId, native: points, text: String(points) };
}

function botActor(table: Table): Seat | null {
  if (table.phase === "spin" && table.spin && (table.spin.stage === "choice" || table.spin.stage === "wheel" || table.spin.stage === "pick")) {
    const seat = byId(table, table.spin.seatId);
    return seat?.bot && !seat.out ? seat : null;
  }
  if (table.phase === "chest" && table.chest && !table.chest.playAt) {
    return table.seats.find((seat) => seat.bot && !seat.out && !table.chest?.ready.includes(seat.id)) ?? null;
  }
  if (table.phase === "auction" && table.auction) {
    const a = table.auction;
    // Forced auction: the lander picks the partner's property, so the
    // lander — not the (still unset) partner — acts at the partner step.
    // TV Mode: the partner decides the swap at the accept step.
    const id = a.step === "offer" ? a.landerId : a.step === "partner" ? (a.forced === true ? a.landerId : a.partnerId)
      : a.step === "accept" ? (a.acceptBy === "partner" ? a.partnerId : a.landerId)
      : a.landerId;
    const seat = id ? byId(table, id) : null;
    return seat?.bot ? seat : null;
  }
  if (table.phase === "debt") {
    const seat = byId(table, table.dues[0]?.from ?? "");
    return seat?.bot ? seat : null;
  }
  if (table.phase === "turn" || table.phase === "buy" || table.phase === "card") {
    const seat = table.seats[table.turn];
    return seat?.bot && !seat.out ? seat : null;
  }
  return null;
}

function ownedSpace(table: Table, id: string): number | null {
  const index = table.lots.findIndex((lot) => lot.owner === id);
  return index >= 0 ? index : null;
}

// First owned city/public lot that is NOT part of a complete set — the
// property a bot offers in an auction. (ownedSpace is kept for debt sales,
// where selling a set property to survive is allowed.)
function tradeableOwnedSpace(table: Table, id: string): number | null {
  const index = table.lots.findIndex((lot, i) => lot.owner === id && (SPACES[i]?.kind === "city" || SPACES[i]?.kind === "public") && !ownsSet(table, id, i));
  return index >= 0 ? index : null;
}

// First city/public lot owned by anyone other than `id` that is NOT part
// of a complete set — the property a bot lander picks at the partner step
// of a forced auction.
function tradeableRivalSpace(table: Table, id: string): number | null {
  const index = table.lots.findIndex((lot, i) => lot.owner != null && lot.owner !== id && (SPACES[i]?.kind === "city" || SPACES[i]?.kind === "public") && !ownsSet(table, lot.owner, i));
  return index >= 0 ? index : null;
}

function cheapestOpen(indexes: number[]): number {
  return indexes.slice().sort((a, b) => {
    const left = SPACES[a];
    const right = SPACES[b];
    const price = (space: Space | undefined) => (space && (space.kind === "city" || space.kind === "public") ? space.price : 0);
    return price(left) - price(right);
  })[0] ?? indexes[0];
}

function botCommand(table: Table, seat: Seat, rng: Rng): Command | null {
  if (table.phase === "spin" && table.spin) {
    if (table.spin.stage === "choice") {
      const worths = living(table).map((s) => netWorth(table, s)).sort((a, b) => a - b);
      const median = worths[Math.floor(worths.length / 2)] ?? 0;
      return netWorth(table, seat) >= median ? { type: "spinCash" } : { type: "spinSpin" };
    }
    if (table.spin.stage === "wheel") return { type: "spinStop" };
    if (table.spin.stage === "pick" && table.spin.pickKind) {
      const choices = spinChoices(table, seat, table.spin.pickKind);
      return choices.length ? { type: "spinPick", space: choices[choices.length - 1] } : null;
    }
    return null;
  }
  if (table.phase === "chest") return { type: "ready" };
  if (table.phase === "turn") {
    if (seat.justJailed && seat.jail > 0) return seat.cash >= 300 ? { type: "jailPay" } : { type: "jailStay" };
    if (seat.jail > 0) return null;
    return { type: "roll" };
  }
  if (table.phase === "buy") {
    const space = SPACES[seat.pos];
    const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 99999;
    return seat.cash - price >= 200 ? { type: "buy" } : { type: "pass" };
  }
  if (table.phase === "card" && table.fortune && "kind" in table.fortune) {
    const play = table.fortune;
    if (play.pick == null) {
      const choices = cardChoices(table, seat, play.kind, play.step);
      if (choices.length === 0) return { type: "cardPass" };
      const space = play.kind === "shop" ? cheapestOpen(choices) : choices[Math.floor(rng() * choices.length)] ?? choices[0];
      return { type: "cardPick", space };
    }
    return { type: "cardConfirm" };
  }
  if (table.phase === "auction" && table.auction) {
    const auction = table.auction;
    if (auction.step === "offer" && seat.id === auction.landerId) return tradeableCount(table, seat.id) > 0 ? { type: "auctionStart" } : { type: "auctionPass" };
    if (auction.step === "who" && auction.tvFlow && seat.id === auction.landerId) {
      const partner = living(table).find((other) => other.id !== seat.id && other.jail <= 0 && tradeableCount(table, other.id) > 0);
      if (!partner) return { type: "auctionPass" };
      const space = tradeableOwnedSpace(table, partner.id);
      return space == null ? { type: "auctionPass" } : { type: "auctionPickPartner", playerId: partner.id, space };
    }
    if (auction.step === "who" && seat.id === auction.landerId) {
      const partner = living(table).find((other) => other.id !== seat.id && other.jail <= 0 && tradeableCount(table, other.id) > 0);
      return partner ? { type: "auctionWho", playerId: partner.id } : { type: "auctionPass" };
    }
    if ((auction.step === "lander" && seat.id === auction.landerId) || (auction.step === "partner" && seat.id === auction.partnerId)) {
      if (auction.pick == null) {
        const space = tradeableOwnedSpace(table, seat.id);
        return space == null ? { type: "auctionPass" } : { type: "auctionSelect", space };
      }
      return { type: "auctionConfirm" };
    }
    // Forced auction: the lander picks the partner's property at the
    // partner step — a rival's property, not their own, and never one
    // that is part of a complete set.
    if (auction.step === "partner" && auction.forced === true && seat.id === auction.landerId) {
      if (auction.pick == null) {
        const space = tradeableRivalSpace(table, seat.id);
        return space == null ? { type: "auctionPass" } : { type: "auctionSelect", space };
      }
      return { type: "auctionConfirm" };
    }
    // TV Mode: the partner decides the swap at the accept step.
    if (auction.step === "accept" && seat.id === (auction.acceptBy === "partner" ? auction.partnerId : auction.landerId)) return { type: "auctionConfirm" };
  }
  if (table.phase === "debt" && table.dues[0]?.from === seat.id && table.settings.sellToSurvive) {
    const space = ownedSpace(table, seat.id);
    return space == null ? null : { type: "sell", space };
  }
  return null;
}

// How long the announcement bubble shows a log line for, mirroring the
// announcer art in Table.tsx: 3500ms when the line has an announcer image,
// 2500ms for a text-only (dome) line, 0 when it is suppressed and never
// shows in either bubble. Bots act on the server, so they are not held back
// by the bubble the way a human's Roll button is; runBots uses this so a bot
// does not overwrite an announcement before anyone has seen it. Tax
// ("paid ... tax", art 03) was the gap: the next bot could act after ~1s
// and wipe the tax announcement. The dome lines were the same gap: they
// returned 0, so a bot overwrote them after ~1.1s and the 1s poll cadence
// could swallow them entirely. Dice-roll lines stay 0 — both bubbles
// suppress them, so holding for one would only slow the bots down.
function announcementHoldMs(line: string): number {
  if (!line || /goes first|Waiting for players|opens the auction|chooses someone to trade with/.test(line)) return 0;
  if (/^.+ rolled [\d +]+\.$/.test(line) || /rolls again\.$/.test(line) || /rolled a double/.test(line)) return 0;
  if (
    line.includes("built a house on ") || line.includes("received £") || line.includes("received $") ||
    line.includes("bought ") || line.includes("jail") || line.includes("has built ") ||
    line.includes("Unlucky!") || (line.includes(" paid ") && (line.includes(" rent") || line.includes(" tax"))) ||
    line.includes("trade and each collect") || line.includes("passes") || line.includes("nothing to trade") ||
    line.includes("nothing to auction") || line.includes("Nobody has a property") || line.includes("Nobody else has a property") ||
    line.includes(" draws ") || line.includes(" found £") || line.includes(" found $") ||
    line.includes("goes back to the bank") || line.includes(" steals ") || line.includes("Annex") ||
    line.includes("Summer house") || line.includes(" travels to ") || line.includes("won the Party Chest") ||
    line.includes("is in luck") || line.includes("Spin or Cash")
  ) return 3500;
  return 2500;
}

function runBots(table: Table, now: number, rng: Rng, roll: () => number): boolean {
  const seat = botActor(table);
  if (!seat) return false;
  const started = table.phase === "chest" && table.chest ? table.chest.startedAt : table.turnStartedAt;
  const wait = table.phase === "turn" && table.held ? 1600 : table.phase === "chest" ? 700 : 1100;
  if (now - started < wait) return false;
  // The announcement hold is measured from when the line was written
  // (logAt), not from the turn start: a dome line written mid-turn — after
  // the roll, the landing, the card — still gets its full display time
  // before the next bot overwrites it. (Tables saved before logAt existed
  // fall back to the turn start.)
  const hold = announcementHoldMs(table.log[0] ?? "");
  if (hold > 0 && now - (table.logAt ?? started) < hold) return false;
  const command = botCommand(table, seat, rng);
  if (!command) return false;
  try {
    apply(table, seat.id, command, now, rng, roll);
    return true;
  } catch {
    const bail = table.phase === "auction" ? { type: "auctionPass" as const } : table.phase === "card" ? { type: "cardPass" as const } : table.phase === "buy" ? { type: "pass" as const } : null;
    if (!bail) return false;
    try {
      apply(table, seat.id, bail, now, rng, roll);
      return true;
    } catch {
      return false;
    }
  }
}

function timed(phase: Phase): boolean {
  return phase === "spin" || phase === "turn" || phase === "buy" || phase === "debt" || phase === "auction" || phase === "offer" || phase === "bids" || phase === "pick" || phase === "card";
}

function living(table: Table): Seat[] {
  return table.seats.filter((seat) => !seat.out);
}

function current(table: Table): Seat {
  const seat = table.seats[table.turn];
  if (!seat) throw new BoardError("Nobody is at the table.");
  return seat;
}

function byId(table: Table, id: string): Seat | null {
  return table.seats.find((seat) => seat.id === id) ?? null;
}

function groupOwned(table: Table, seatId: string, index: number): number {
  const space = SPACES[index];
  if (space?.kind !== "city") return 0;
  return SPACES.filter((other, otherIndex) => other.kind === "city" && other.group === space.group && table.lots[otherIndex]?.owner === seatId).length;
}

/** Set-complete announcement (Kiren 2026-12-30): when a player captures
 *  the last property of a colour — by buying, trading or stealing — the
 *  announcement reads "[player] has built [region]!" with the player name
 *  in their colour (colorNames in Table.tsx). Pushed after the buy/trade
 *  line so it is the announcement shown; the earlier line stays in the feed. */
function announceSetIfComplete(table: Table, seat: Seat, index: number, now: number): void {
  const space = SPACES[index];
  if (!space || space.kind !== "city") return;
  if (!ownsSet(table, seat.id, index)) return;
  pushLog(table, `${seat.name} has built ${GROUP_REGION[space.group]}!`, now, index);
}

export function ownsSet(table: Table, seatId: string, index: number): boolean {
  const space = SPACES[index];
  if (space.kind !== "city") return false;
  return SPACES.every((other, otherIndex) => other.kind !== "city" || other.group !== space.group || table.lots[otherIndex]?.owner === seatId);
}

function publicCount(table: Table, seatId: string): number {
  return table.lots.filter((lot, index) => lot.owner === seatId && SPACES[index].kind === "public").length;
}

function hasAsset(table: Table, seatId: string): boolean {
  return table.lots.some((lot, index) => lot.owner === seatId && (SPACES[index]?.kind === "city" || SPACES[index]?.kind === "public"));
}

function makeSeat(id: string, name: string, now: number, index: number): Seat {
  return { id, name, joinedAt: now, lastSeen: now, cash: 0, pos: 0, jail: 0, doubles: 0, justJailed: false, freeCard: false, missed: 0, out: false, hue: HUES[index] ?? HUES[0], chestWins: 0, rentPaid: 0, rentCollected: 0, spacesMoved: 0, fortuneDrawn: 0, taxLands: 0, walkiesTrips: 0, walkiesTurns: 0, chestStreak: 0, bestChestStreak: 0, bigRentCount: 0, biggestRentPaid: 0, biggestRentSpace: null, housesBuilt: 0, worthLog: [], worthNote: [] };
}

function pushLog(table: Table, text: string, now: number, space?: number | null): void {
  table.log = [text, ...table.log].slice(0, 8);
  table.logAt = now;
  // Stamp the triggering space alongside the line. Default attribution:
  // the player whose turn it is is standing on the space that triggered
  // the line — their landing, buy, rent, tax, fortune draw, chest game
  // and so on all happen on their own square, and their pos is already
  // the landed square by the time these lines are written. Call sites
  // where that default is wrong pass the space explicitly (three doubles
  // to Jail: the square rolled from, not Jail itself; resign: the
  // resigning player's square, not the next player's).
  table.logSpace = space !== undefined ? space : (table.seats[table.turn]?.pos ?? null);
}
