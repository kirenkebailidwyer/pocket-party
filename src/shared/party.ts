/**
 * Player-facing name. Change this string to rename the game in the app.
 * If you rename it, also update public/manifest.webmanifest and the <title> in index.html.
 */
export const GAME_NAME = "Monoparty";

export const GAME_IDS = [
  "shake",
  "marble",
  "draw",
  "balance",
  "stack",
  "bugs",
  "cut",
  "simon",
  "memory",
  "frog",
  "fast",
  "numbers",
  "count",
  "change",
  "prompt",
  "pattern",
  "holdtime",
  "swipe",
  "memgrid",
  "quiz",
  "spelling",
] as const;
export type GameId = (typeof GAME_IDS)[number];
export type BoardId = GameId | "tournament";
export type Difficulty = "easy" | "medium" | "hard";
export type PickMode = "random" | "host" | "vote";
export type RoundCount = 3 | 5 | 8;
export type RoomStatus = "lobby" | "active" | "podium";
export type Gate = "play" | "pick" | "vote";

export const BEAT_MS = 700;
export const COUNTDOWN_MS = BEAT_MS * 4;
export const SUBMIT_GRACE_MS = 15000;
export const DISCONNECT_MS = 12000;
export const ROOM_TTL_MS = 4 * 60 * 60 * 1000;
export const MAX_PLAYERS = 8;
export const NUMBER_MS = 30000;

export type Better = "lower" | "higher";

export type ScoreLine = { label: string; text: string };

/** Native result shown to the player, plus 0–100 points used only by the single-player tournament. */
export type GameOutcome = {
  native: number;
  text: string;
  better: Better;
  lines: ScoreLine[];
  points: number;
};

export type GameMeta = {
  id: GameId;
  code: string;
  name: string;
  blurb: string;
  how: string;
  durationMs: Record<Difficulty, number>;
  needsMotion: boolean;
  hue: string;
  /** Small screenshot shown with the first rules on the Party Chest announcement. */
  shot: string;
  /** Hidden from menus. Flip to false to bring the game back. */
  parked: boolean;
  better: Better;
};

const D = (easy: number, medium: number, hard: number): Record<Difficulty, number> => ({ easy, medium, hard });

export const GAMES: Record<GameId, GameMeta> = {
  shake: { id: "shake", code: "A1", name: "Shake Off", blurb: "Shake the dog clean", how: "Shake hard until the dog is clean.", durationMs: D(6000, 5500, 5000), needsMotion: true, hue: "red", shot: "", parked: true, better: "higher" },
  marble: { id: "marble", code: "A2", name: "Vault Tilt", blurb: "Three vault times", how: "Tilt your phone to roll the gold coin through the maze to the goal. Three vaults, 3-2-1 before each. Lowest average time wins — touch controls if you would rather not tilt.", durationMs: D(50000, 44000, 38000), needsMotion: true, hue: "gold", shot: "/chest/marble.jpg", parked: false, better: "lower" },
  draw: { id: "draw", code: "A3", name: "Turn Off the Alarm", blurb: "Three reaction times", how: "Wait for the alarm… then hit ALARM the instant it sounds. Tap too early and that try scores a penalty time. Three tries — lowest average reaction wins.", durationMs: D(24000, 20000, 16000), needsMotion: false, hue: "gold", shot: "/chest/draw.jpg", parked: false, better: "lower" },
  balance: { id: "balance", code: "A4", name: "Balance", blurb: "Keep the stack standing", how: "Keep the stack of blocks upright.", durationMs: D(16000, 14000, 12000), needsMotion: true, hue: "green", shot: "", parked: true, better: "higher" },
  stack: { id: "stack", code: "A5", name: "Stack", blurb: "Drop blocks, trim the overhang", how: "Tap to drop the sliding block. Overhang is cut off.", durationMs: D(32000, 28000, 24000), needsMotion: false, hue: "red", shot: "", parked: true, better: "higher" },
  bugs: { id: "bugs", code: "B1", name: "Counterfeit Drop", blurb: "Tap the green cash", how: "Tap the green genuine cash — £20s, £10s and £5 gold coins add to your total. Red forgeries take money away, so leave them falling. Highest total in 30 seconds wins.", durationMs: D(30000, 30000, 30000), needsMotion: false, hue: "green", shot: "/chest/bugs.jpg", parked: false, better: "higher" },
  cut: { id: "cut", code: "B2", name: "Signature Trace", blurb: "Trace match percent", how: "Trace the glowing signature. Lift your finger to see the match. Three designs, 50 seconds. Highest average wins.", durationMs: D(50000, 50000, 50000), needsMotion: false, hue: "gold", shot: "", parked: true, better: "higher" },
  simon: { id: "simon", code: "B3", name: "Simon Says", blurb: "Do the prompt in time", how: "Do what the prompt says before time runs out. Skip the trick ones.", durationMs: D(22000, 20000, 18000), needsMotion: true, hue: "green", shot: "", parked: true, better: "higher" },
  memory: { id: "memory", code: "B4", name: "Memory Match", blurb: "Accuracy percent", how: "Memorise the layout, then drag the shapes back. Three rounds.", durationMs: D(80000, 70000, 60000), needsMotion: false, hue: "red", shot: "", parked: true, better: "higher" },
  frog: { id: "frog", code: "B5", name: "Frog Hop", blurb: "Jump the rope", how: "Tap to hop the frog over the rope.", durationMs: D(26000, 22000, 18000), needsMotion: false, hue: "blue", shot: "", parked: true, better: "higher" },
  fast: { id: "fast", code: "C1", name: "Cash Count Frenzy", blurb: "10 seconds of cash", how: "One finger only. After 3-2-1, hammer TAP for 10 seconds — every tap counts £1 into the till. Most cash wins.", durationMs: D(12000, 12000, 12000), needsMotion: false, hue: "gold", shot: "/chest/fast.jpg", parked: false, better: "higher" },
  numbers: { id: "numbers", code: "C2", name: "Rent Count", blurb: "Correct answers in 30s", how: "Work out each receipt and tap the right answer. Right answers score 1, wrong answers cost 1. Highest score in 30 seconds wins.", durationMs: D(NUMBER_MS, NUMBER_MS, NUMBER_MS), needsMotion: false, hue: "green", shot: "/chest/numbers.jpg", parked: false, better: "higher" },
  count: { id: "count", code: "C3", name: "Money Count", blurb: "Closest coin count", how: "The vault door opens — count the coins before it shuts. The keypad slides in: enter your count. The door opens again and counts them one by one. Closest guess wins each round; most rounds out of 3 wins.", durationMs: D(70000, 60000, 40000), needsMotion: false, hue: "gold", shot: "/chest/count.jpg", parked: false, better: "higher" },
  change: { id: "change", code: "C4", name: "Change Counter", blurb: "Add up the change", how: "Add up the coins on the table and enter the total on the keypad, then press ✓. Three rounds, getting harder. Most correct rounds wins — a tie goes to the fastest total time.", durationMs: D(45000, 45000, 45000), needsMotion: false, hue: "gold", shot: "/chest/change.jpg", parked: false, better: "higher" },
  prompt: { id: "prompt", code: "D1", name: "Number Prompt", blurb: "Most codes correct wins", how: "Memorise the 4-digit code, then enter it on the keypad. Three rounds, shown for less time each round. A wrong code costs nothing. Most codes correct wins — a tie goes to the fastest total time.", durationMs: D(45000, 45000, 45000), needsMotion: false, hue: "gold", shot: "/chest/prompt.jpg", parked: false, better: "higher" },
  pattern: { id: "pattern", code: "D2", name: "Code Buster", blurb: "Repeat the lights", how: "Watch the vault tumblers light up, then tap them back in the same order. Patterns of 3, then 5, then 7. One wrong tap ends that round. Most patterns completed wins — a tie goes to the fastest total time.", durationMs: D(50000, 50000, 50000), needsMotion: false, hue: "gold", shot: "/chest/pattern.jpg", parked: false, better: "higher" },
  holdtime: { id: "holdtime", code: "D3", name: "Time Hold", blurb: "Match the glow", how: "Watch the coin glow, then press and hold it for exactly as long as it glowed — no clock to help you. 3-2-1 before each of the three rounds. Smallest average difference wins.", durationMs: D(40000, 40000, 40000), needsMotion: false, hue: "gold", shot: "/chest/holdtime.jpg", parked: false, better: "lower" },
  swipe: { id: "swipe", code: "D4", name: "Direction Swipe", blurb: "Swipe the safe door", how: "Swipe the arrow sequence. Lengths 4, then 6, then 8. Most correct swipes wins, with a small speed bonus.", durationMs: D(45000, 45000, 45000), needsMotion: false, hue: "gold", shot: "", parked: true, better: "higher" },
  memgrid: { id: "memgrid", code: "D5", name: "Memory Grid", blurb: "Find the gold bars", how: "Memorise where the gold bars light up, then tap those squares when they go dark and lock in. Wrong squares count against you. Grids grow 3×3, 4×4, then 5×5. Highest average accuracy wins.", durationMs: D(50000, 50000, 50000), needsMotion: false, hue: "gold", shot: "/chest/memgrid.jpg", parked: false, better: "higher" },
  quiz: { id: "quiz", code: "E1", name: "Kuiz Time!", blurb: "30 seconds, most correct", how: "General knowledge, four answers each. You have 30 seconds — most correct answers wins, and everyone tied on the top score takes the prize. Live scores are at the bottom.", durationMs: D(30000, 30000, 30000), needsMotion: false, hue: "gold", shot: "/chest/quiz.jpg", parked: false, better: "higher" },
  spelling: { id: "spelling", code: "E2", name: "Spelling Bee", blurb: "30 seconds, most correct", how: "Pick the correct British spelling from the four options. You have 30 seconds — most correct answers wins, and everyone tied on the top score takes the prize. Live scores are at the bottom.", durationMs: D(30000, 30000, 30000), needsMotion: false, hue: "gold", shot: "/chest/spelling.jpg", parked: false, better: "higher" },
};

export const GAME_LIST: GameMeta[] = GAME_IDS.map((id) => GAMES[id]);

const preloadedShots = new Set<string>();
/** Warm the browser cache with Party Chest announcement screenshots during
 * the lobby, so the small shot is already there when the announcement
 * appears on a phone controller instead of popping in late. */
export function preloadChestShots(ids: readonly GameId[] = ACTIVE_IDS): void {
  if (typeof window === "undefined" || typeof Image === "undefined") return;
  for (const id of ids) {
    const shot = GAMES[id]?.shot;
    if (!shot || preloadedShots.has(shot)) continue;
    preloadedShots.add(shot);
    const img = new Image();
    img.decoding = "async";
    img.src = shot;
  }
}
export const ACTIVE_LIST: GameMeta[] = GAME_LIST.filter((game) => !game.parked);
export const ACTIVE_IDS: GameId[] = ACTIVE_LIST.map((game) => game.id);

export function isGameId(value: unknown): value is GameId {
  return typeof value === "string" && (GAME_IDS as readonly string[]).includes(value);
}

export function isActiveId(value: unknown): value is GameId {
  return isGameId(value) && !GAMES[value].parked;
}

export function isBoardId(value: unknown): value is BoardId {
  return value === "tournament" || isGameId(value);
}

export function isDifficulty(value: unknown): value is Difficulty {
  return value === "easy" || value === "medium" || value === "hard";
}

export function isPickMode(value: unknown): value is PickMode {
  return value === "random" || value === "host" || value === "vote";
}

export function isRoundCount(value: unknown): value is RoundCount {
  return value === 3 || value === 5 || value === 8;
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function roundDuration(game: GameId, difficulty: Difficulty): number {
  return GAMES[game].durationMs[difficulty];
}

const SHAKE_CURVE: Record<Difficulty, number> = { easy: 4200, medium: 7800, hard: 12000 };

/** 100 needs a long, very hard shake. Desktop taps use the same curve and land much lower. */
export function scoreShake(energy: number, difficulty: Difficulty = "medium"): number {
  if (!Number.isFinite(energy) || energy <= 0) return 0;
  return clampScore(100 * (1 - Math.exp(-energy / SHAKE_CURVE[difficulty])));
}

export function shakeMs(difficulty: Difficulty): number {
  return GAMES.shake.durationMs[difficulty];
}

export function scoreMarble(finished: boolean, timeLeftMs: number, timeLimitMs: number, progress: number): number {
  if (finished) return clampScore((100 * Math.max(0, timeLeftMs)) / timeLimitMs);
  return clampScore(30 * Math.max(0, Math.min(1, progress)));
}

export function marbleLimit(difficulty: Difficulty): number {
  if (difficulty === "easy") return 12000;
  if (difficulty === "hard") return 8000;
  return 10000;
}

export function reactionBounds(difficulty: Difficulty): { fastest: number; slowest: number } {
  if (difficulty === "easy") return { fastest: 220, slowest: 980 };
  if (difficulty === "hard") return { fastest: 130, slowest: 450 };
  return { fastest: 150, slowest: 700 };
}

export function scoreReaction(ms: number, foul: boolean, difficulty: Difficulty = "medium"): number {
  if (foul || !Number.isFinite(ms)) return 0;
  const { fastest, slowest } = reactionBounds(difficulty);
  if (ms <= fastest) return 100;
  if (ms >= slowest) return 0;
  return clampScore((100 * (slowest - ms)) / (slowest - fastest));
}

export function bestScore(scores: number[]): number {
  return scores.reduce((best, score) => Math.max(best, clampScore(score)), 0);
}

export function averageScore(scores: number[]): number {
  if (scores.length === 0) return 0;
  return clampScore(scores.reduce((sum, score) => sum + clampScore(score), 0) / scores.length);
}

export function scoreBalance(survivedMs: number, maxMs: number): number {
  if (!Number.isFinite(survivedMs) || survivedMs <= 0 || maxMs <= 0) return 0;
  return clampScore((100 * survivedMs) / maxMs);
}

export function balanceTune(difficulty: Difficulty): { wobble: number; speed: number; deadzone: number; fall: number; hold: number; maxMs: number } {
  if (difficulty === "easy") return { wobble: 0.62, speed: 0.42, deadzone: 0.36, fall: 0.55, hold: 1.1, maxMs: 16000 };
  if (difficulty === "hard") return { wobble: 0.95, speed: 0.9, deadzone: 0.1, fall: 0.9, hold: 0.4, maxMs: 12000 };
  return { wobble: 0.68, speed: 0.66, deadzone: 0.24, fall: 1.05, hold: 0.62, maxMs: 14000 };
}

export function stackTarget(difficulty: Difficulty): number {
  if (difficulty === "easy") return 6;
  if (difficulty === "hard") return 10;
  return 8;
}

export function scoreHeight(placed: number, target: number): number {
  if (target <= 0) return 0;
  return clampScore((100 * Math.max(0, placed)) / target);
}

export function bugTune(difficulty: Difficulty): { ms: number; life: number; gap: number; greenChance: number } {
  if (difficulty === "easy") return { ms: 30000, life: 1900, gap: 780, greenChance: 0.34 };
  if (difficulty === "hard") return { ms: 30000, life: 700, gap: 300, greenChance: 0.6 };
  return { ms: 30000, life: 1250, gap: 480, greenChance: 0.46 };
}

export function scoreBugs(redHits: number, greenHits: number, redTotal: number): number {
  if (redTotal <= 0) return 0;
  return clampScore((100 * Math.max(0, redHits - greenHits)) / redTotal);
}

export function scoreTrace(avgDist: number, coverage: number, tolerance: number): number {
  const closeness = Math.max(0, Math.min(1, 1 - avgDist / Math.max(0.02, tolerance)));
  const cover = Math.max(0, Math.min(1, coverage));
  if (cover < 0.82 || avgDist > tolerance) return clampScore(28 * closeness * cover);
  return clampScore(100 * closeness * cover);
}

export function cutTolerance(difficulty: Difficulty): number {
  if (difficulty === "easy") return 0.055;
  if (difficulty === "hard") return 0.026;
  return 0.038;
}

export const SIMON_ACTIONS = ["left", "right", "both", "shake", "up", "down", "dont", "tilt-left", "tilt-right", "hold"] as const;
export type SimonAction = (typeof SIMON_ACTIONS)[number];

export function simonPlan(seed: number, difficulty: Difficulty): { actions: SimonAction[]; ms: number } {
  const count = difficulty === "easy" ? 6 : difficulty === "hard" ? 10 : 8;
  const ms = difficulty === "easy" ? 2400 : difficulty === "hard" ? 1200 : 1700;
  const rand = mulberry32(seed || 1);
  const actions = Array.from({ length: count }, () => SIMON_ACTIONS[Math.floor(rand() * SIMON_ACTIONS.length)]);
  return { actions, ms };
}

export function scoreSimon(correct: number, total: number): number {
  if (total <= 0) return 0;
  return clampScore((100 * correct) / total);
}

export function memoryTune(difficulty: Difficulty): { pieces: number; showMs: number; placeMs: number } {
  if (difficulty === "easy") return { pieces: 3, showMs: 2600, placeMs: 12000 };
  if (difficulty === "hard") return { pieces: 5, showMs: 1200, placeMs: 8000 };
  return { pieces: 4, showMs: 1800, placeMs: 10000 };
}

export function scorePlacement(errors: number[], radius: number): number {
  if (errors.length === 0) return 0;
  const mean = errors.reduce((sum, error) => sum + Math.max(0, Math.min(1, 1 - error / radius)), 0) / errors.length;
  return clampScore(100 * mean);
}

export function frogTarget(difficulty: Difficulty): number {
  if (difficulty === "easy") return 6;
  if (difficulty === "hard") return 12;
  return 8;
}

export function fastFingers(difficulty: Difficulty): number {
  if (difficulty === "hard") return 3;
  if (difficulty === "medium") return 2;
  return 1;
}

export function fastTune(_difficulty: Difficulty): { ms: number; fingers: number } {
  return { ms: 10000, fingers: 1 };
}

export function scoreTaps(taps: number, target: number): number {
  if (target <= 0) return 0;
  return clampScore((100 * Math.max(0, taps)) / target);
}

export function numberTarget(difficulty: Difficulty): number {
  if (difficulty === "easy") return 12;
  if (difficulty === "hard") return 8;
  return 10;
}

export type NumberQuestion = { prompt: string; choices: number[]; answer: number };

export function numberQuestion(seed: number, index: number, difficulty: Difficulty): NumberQuestion {
  const rand = mulberry32((seed || 1) + index * 97);
  const roll = Math.floor(rand() * 4);
  let prompt = "";
  let answer = 0;
  if (difficulty === "easy") {
    const a = 18 + Math.floor(rand() * 70);
    const b = 12 + Math.floor(rand() * 50);
    if (roll % 2 === 0) {
      prompt = `${a} + ${b}`;
      answer = a + b;
    } else {
      prompt = `${a + b} − ${b}`;
      answer = a;
    }
  } else if (difficulty === "medium") {
    if (roll < 2) {
      const a = 40 + Math.floor(rand() * 160);
      const b = 25 + Math.floor(rand() * 90);
      prompt = roll === 0 ? `${a} + ${b}` : `${a + b} − ${a}`;
      answer = roll === 0 ? a + b : b;
    } else {
      const left = 6 + Math.floor(rand() * 12);
      const right = 4 + Math.floor(rand() * 8);
      prompt = `${left} × ${right}`;
      answer = left * right;
    }
  } else {
    const a = 8 + Math.floor(rand() * 14);
    const b = 3 + Math.floor(rand() * 8);
    const c = 12 + Math.floor(rand() * 40);
    if (roll === 0) {
      prompt = `${a} × ${b} + ${c}`;
      answer = a * b + c;
    } else if (roll === 1) {
      prompt = `${c + a * b} − ${a} × ${b}`;
      answer = c;
    } else if (roll === 2) {
      const big = 120 + Math.floor(rand() * 380);
      const small = 40 + Math.floor(rand() * 80);
      prompt = `${big} + ${small}`;
      answer = big + small;
    } else {
      prompt = `${a + 6} × ${b} − ${c}`;
      answer = (a + 6) * b - c;
    }
  }
  const choices = [answer];
  let guard = 0;
  while (choices.length < 4 && guard < 30) {
    guard += 1;
    const drift = answer + guard * (guard % 2 === 0 ? 1 : -1);
    if (!choices.includes(drift)) choices.push(drift);
  }
  for (let i = choices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const swap = choices[i];
    choices[i] = choices[j] ?? choices[i];
    choices[j] = swap;
  }
  return { prompt, choices, answer };
}

export function countTune(difficulty: Difficulty): { flashMs: number; min: number; max: number } {
  if (difficulty === "easy") return { flashMs: 3250, min: 3, max: 5 };
  if (difficulty === "hard") return { flashMs: 325, min: 6, max: 10 };
  return { flashMs: 2600, min: 4, max: 7 };
}

export function scoreCount(guess: number, actual: number): number {
  const miss = Math.abs(guess - actual);
  if (miss === 0) return 100;
  if (miss === 1) return 55;
  if (miss === 2) return 25;
  return 0;
}

export function sumScores(scores: number[]): number {
  return scores.reduce((sum, score) => sum + clampScore(score), 0);
}

export function tournamentTotal(scores: Partial<Record<GameId, number>>): number {
  return GAME_IDS.reduce((sum, id) => sum + clampScore(scores[id] ?? 0), 0);
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function drawDelays(seed: number, difficulty: Difficulty = "medium"): number[] {
  const rand = mulberry32(seed || 1);
  const span = difficulty === "easy" ? [1600, 2600] : difficulty === "hard" ? [700, 1400] : [1300, 2400];
  return [0, 1, 2].map(() => span[0] + Math.floor(rand() * span[1]));
}

export function balanceWobble(tSec: number, seed: number): number {
  const rand = mulberry32(seed || 1);
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const p3 = rand() * Math.PI * 2;
  const ramp = Math.min(1, tSec / 1.4);
  return ramp * (Math.sin(tSec * 1.15 + p1) * 0.7 + Math.sin(tSec * 2.2 + p2) * 0.45 + Math.sin(tSec * 0.55 + p3) * 0.3);
}

export function planRoundGames(count: number, seed: number): GameId[] {
  const rand = mulberry32(seed || 1);
  const bag = [...ACTIVE_IDS];
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const swap = bag[i];
    bag[i] = bag[j] ?? bag[i];
    bag[j] = swap;
  }
  const planned: GameId[] = [];
  while (planned.length < count) planned.push(...bag);
  return planned.slice(0, count);
}

export const MAZE_ROWS: string[][] = [
  ["#########", "#S......#", "#######.#", "#.......#", "#.#######", "#.......#", "#######.#", "#......G#", "#########"],
  ["#########", "#S#.....#", "#.#.###.#", "#.#...#.#", "#.###.#.#", "#.....#.#", "#####...#", "#......G#", "#########"],
  ["#########", "#S......#", "#.####..#", "#.#.....#", "#.#.###.#", "#.#.#...#", "#...#...#", "#......G#", "#########"],
  ["#########", "#S..#...#", "###.#.#.#", "#...#.#.#", "#.###.#.#", "#.#...#.#", "#.#.###.#", "#...#..G#", "#########"],
  ["#########", "#S#.#...#", "#.#.#.#.#", "#...#.#.#", "###.#.#.#", "#.....#.#", "#.#####.#", "#......G#", "#########"],
  ["#########", "#S......#", "#.#####.#", "#.#...#.#", "#.#.###.#", "#.#.....#", "#.#####.#", "#......G#", "#########"],
  ["#########", "#S..###.#", "###.#...#", "#...#.#.#", "#.###.#.#", "#.....#.#", "#####.#.#", "#......G#", "#########"],
  ["#########", "#S#.....#", "#.#.###.#", "#.#.#...#", "#.#.#.###", "#...#...#", "#.###.#.#", "#.....#G#", "#########"],
];

export function moneyLayouts(seed: number): { count: number; lightMs: number; coins: { shelf: number; x: number }[] }[] {
  const rand = mulberry32(seed || 1);
  const specs = [
    { min: 4, max: 9, lightMs: 2500 },
    { min: 6, max: 12, lightMs: 2000 },
    { min: 8, max: 15, lightMs: 1800 },
  ];
  return specs.map((spec) => {
    const count = spec.min + Math.floor(rand() * (spec.max - spec.min + 1));
    const coins: { shelf: number; x: number }[] = [];
    let guard = 0;
    while (coins.length < count && guard < 500) {
      guard += 1;
      const shelf = Math.floor(rand() * 4);
      const x = 10 + Math.floor(rand() * 76);
      if (coins.some((coin) => coin.shelf === shelf && Math.abs(coin.x - x) < 12)) continue;
      coins.push({ shelf, x });
    }
    return { count: coins.length, lightMs: spec.lightMs, coins };
  });
}

export function encodeGuesses(guesses: number[]): number {
  const pack = (value: number) => Math.max(0, Math.min(999, Math.round(value)));
  return pack(guesses[0] ?? 0) * 1_000_000 + pack(guesses[1] ?? 0) * 1000 + pack(guesses[2] ?? 0);
}

/** Change Counter denominations in pence, largest first. */
export const CHANGE_DENOMS = [200, 100, 50, 20, 10, 5, 2] as const;
export const CHANGE_LABELS: Record<number, string> = { 200: "£2", 100: "£1", 50: "50p", 20: "20p", 10: "10p", 5: "5p", 2: "2p" };
/**
 * Change Counter coin sizes in px, biggest for the highest value down to the
 * smallest for 2p — like real coins on a table. The table is 340x230px in
 * the UI (aspect-ratio locked), so coin positions are stored as % of the
 * table width/height.
 */
export const CHANGE_COIN_SIZE: Record<number, number> = { 200: 52, 100: 48, 50: 44, 20: 40, 10: 36, 5: 32, 2: 28 };
export const CHANGE_TABLE_W = 340;
export const CHANGE_TABLE_H = 230;

export type ChangeCoin = { x: number; y: number; value: number };
export type ChangeLayout = { coins: ChangeCoin[]; total: number; showMs: number };

/**
 * Change Counter rounds: coins scattered on the table, add up the total.
 * All seven denominations can appear in any round, but round 1 has fewer
 * coins and a higher chance of higher-value coins; later rounds have more
 * coins and more small denominations.
 */
export function changeLayouts(seed: number): ChangeLayout[] {
  const rand = mulberry32(seed || 1);
  const specs = [
    { min: 4, max: 5, showMs: 5500, weights: [30, 25, 15, 10, 8, 7, 5] },
    { min: 5, max: 7, showMs: 7000, weights: [18, 20, 16, 14, 12, 10, 10] },
    { min: 7, max: 9, showMs: 8500, weights: [8, 12, 14, 16, 18, 16, 16] },
  ];
  return specs.map((spec) => {
    const count = spec.min + Math.floor(rand() * (spec.max - spec.min + 1));
    const totalWeight = spec.weights.reduce((sum, weight) => sum + weight, 0);
    const pick = () => {
      let roll = rand() * totalWeight;
      for (let i = 0; i < spec.weights.length; i += 1) {
        roll -= spec.weights[i] ?? 0;
        if (roll <= 0) return CHANGE_DENOMS[i] ?? 2;
      }
      return 2;
    };
    // Scatter the coins on the table so none overlap: sample a centre in px,
    // keep it a radius + a 3px margin inside the table and a radius + 2px
    // clear of every coin already placed. If random sampling stalls, scan a
    // coarse grid for the first spot that fits, so a round never comes up
    // short.
    const placed: { px: number; py: number; value: number }[] = [];
    const fits = (px: number, py: number, value: number) => {
      const r = (CHANGE_COIN_SIZE[value] ?? 28) / 2;
      if (px < r + 3 || px > CHANGE_TABLE_W - r - 3) return false;
      if (py < r + 3 || py > CHANGE_TABLE_H - r - 3) return false;
      return placed.every((coin) => {
        const other = (CHANGE_COIN_SIZE[coin.value] ?? 28) / 2;
        const dx = px - coin.px;
        const dy = py - coin.py;
        return dx * dx + dy * dy >= (r + other + 2) * (r + other + 2);
      });
    };
    const coins: ChangeCoin[] = [];
    while (coins.length < count) {
      const value = pick();
      let spot: { px: number; py: number } | null = null;
      let guard = 0;
      while (!spot && guard < 2000) {
        guard += 1;
        const px = 6 + rand() * (CHANGE_TABLE_W - 12);
        const py = 6 + rand() * (CHANGE_TABLE_H - 12);
        if (fits(px, py, value)) spot = { px, py };
      }
      if (!spot) {
        outer: for (let gy = 12; gy <= CHANGE_TABLE_H - 12; gy += 10) {
          for (let gx = 12; gx <= CHANGE_TABLE_W - 12; gx += 10) {
            if (fits(gx, gy, value)) { spot = { px: gx, py: gy }; break outer; }
          }
        }
      }
      if (!spot) break; // table full — cannot happen at these counts/sizes
      placed.push({ px: spot.px, py: spot.py, value });
      coins.push({ x: (spot.px / CHANGE_TABLE_W) * 100, y: (spot.py / CHANGE_TABLE_H) * 100, value });
    }
    const total = coins.reduce((sum, coin) => sum + coin.value, 0);
    return { coins, total, showMs: spec.showMs };
  });
}

/**
 * Change Counter scoring, same count-first encoding as Number Prompt:
 * most correct rounds wins; ties go to the lowest total time of the
 * correct rounds. Wrong rounds add nothing.
 */
export function changeNative(correct: number, totalCorrectMs: number): number {
  return Math.max(0, Math.round(correct)) * 1_000_000 + Math.max(0, 180000 - Math.round(totalCorrectMs));
}

/** Pence to a till-style display: 380 -> "£3.80", null -> the empty LED "£ – – . – –". */
export function formatPence(pence: number | null): string {
  if (pence == null) return "£ – – . – –";
  return `£${(Math.max(0, pence) / 100).toFixed(2)}`;
}

export function decodeGuesses(native: number): number[] {
  const n = Math.max(0, Math.floor(native));
  return [Math.floor(n / 1_000_000) % 1000, Math.floor(n / 1000) % 1000, n % 1000];
}

export type Maze = { grid: string[]; cols: number; rows: number; start: { x: number; y: number }; goal: { x: number; y: number } };

export function buildMaze(seed: number): Maze {
  const safe = Math.abs(Math.floor(seed)) || 1;
  const index = safe % MAZE_ROWS.length;
  const flip = Math.floor(safe / MAZE_ROWS.length) % 2 === 1;
  const grid = MAZE_ROWS[index].map((row) => (flip ? [...row].reverse().join("") : row));
  let start = { x: 1, y: 1 };
  let goal = { x: 1, y: 1 };
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < grid[y].length; x += 1) {
      if (grid[y][x] === "S") start = { x, y };
      if (grid[y][x] === "G") goal = { x, y };
    }
  }
  return { grid, cols: grid[0]?.length ?? 0, rows: grid.length, start, goal };
}

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeRoomCode(): string {
  const bytes = new Uint32Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => ROOM_ALPHABET[n % ROOM_ALPHABET.length]).join("");
}

export function normalizeCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/.test(code)) return null;
  return code;
}

export function validPlayerId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function sanitizeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/[^a-zA-Z0-9 ' -]/g, "").replace(/\s+/g, " ").trim().slice(0, 12);
  return name.length > 0 ? name : null;
}

export function sanitizeInitials(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const initials = value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
  return initials.length === 3 ? initials : null;
}

export type ScoreMark = { round: number; game: GameId; native: number; text: string; better: Better };

export function formatMs(ms: number): string {
  return `${Math.max(0, Math.round(ms))} ms`;
}

export function formatSeconds(ms: number, digits = 2): string {
  return `${(Math.max(0, ms) / 1000).toFixed(digits)}s`;
}

export function fromPoints(points: number, text = String(clampScore(points))): GameOutcome {
  const safe = clampScore(points);
  return { native: safe, text, better: "higher", lines: [{ label: "Score", text }], points: safe };
}

export function billPlan(seed: number, tune: { ms: number; gap: number; greenChance: number }): { id: number; at: number; x: number; green: boolean; spin: number; value: number; coin: boolean }[] {
  const rand = mulberry32(seed || 1);
  const bills: { id: number; at: number; x: number; green: boolean; spin: number; value: number; coin: boolean }[] = [];
  let at = 360;
  let id = 1;
  while (at < tune.ms - 200) {
    const green = rand() > tune.greenChance;
    const roll = rand();
    // Green: mostly £10s, then £5 gold coins, fewest £20s. Red: mostly £10s, odd £20.
    const value = green ? (roll < 0.5 ? 10 : roll < 0.8 ? 5 : 20) : (roll < 0.85 ? 10 : 20);
    bills.push({ id, at, x: 8 + rand() * 72, green, spin: rand() * 28 - 14, value, coin: green && value === 5 });
    id += 1;
    at += tune.gap * (0.8 + rand() * 0.4);
  }
  return bills;
}

export function bugPoints(net: number, difficulty: Difficulty): number {
  const target = difficulty === "easy" ? 160 : difficulty === "hard" ? 90 : 120;
  return clampScore((100 * Math.max(0, net)) / target);
}

export function fastPoints(taps: number, difficulty: Difficulty): number {
  const target = difficulty === "easy" ? 70 : difficulty === "hard" ? 28 : 45;
  return scoreTaps(taps, target);
}

export function numberPoints(correct: number, difficulty: Difficulty): number {
  const target = difficulty === "easy" ? 14 : difficulty === "hard" ? 6 : 9;
  return scoreTaps(correct, target);
}

export function countPoints(exact: number): number {
  return clampScore((100 * exact) / 3);
}

export function gameWinners(players: Player[], roundIndex: number, game: GameId): string[] {
  const marks = players
    .map((player) => ({ id: player.id, mark: player.scores.find((score) => score.round === roundIndex) }))
    .filter((entry): entry is { id: string; mark: ScoreMark } => Boolean(entry.mark));
  if (marks.length === 0) return [];
  const higher = GAMES[game].better === "higher";
  const best = marks.reduce((top, entry) => (higher ? Math.max(top, entry.mark.native) : Math.min(top, entry.mark.native)), marks[0].mark.native);
  return marks.filter((entry) => entry.mark.native === best).map((entry) => entry.id);
}

export function playerWins(player: Player, players: Player[], history: GameId[]): number {
  return history.reduce((wins, game, round) => wins + (gameWinners(players, round, game).includes(player.id) ? 1 : 0), 0);
}
export type Player = { id: string; name: string; joinedAt: number; lastSeen: number; scores: ScoreMark[] };
export type RoundState = { index: number; game: GameId; seed: number; startedAt: number };
export type Vote = { playerId: string; game: GameId };
export type RoomSettings = { rounds: RoundCount; pick: PickMode; difficulty: Difficulty };

export type Room = {
  code: string;
  createdAt: number;
  expiresAt: number;
  hostId: string;
  status: RoomStatus;
  settings: RoomSettings | null;
  gate: Gate;
  playlist: GameId[] | null;
  history: GameId[];
  votes: Vote[];
  round: RoundState | null;
  players: Player[];
};

export type Phase = "lobby" | "pick" | "vote" | "countdown" | "playing" | "results" | "podium";

export function playerTotal(player: Player): number {
  return player.scores.length;
}

export function roundMark(player: Player, roundIndex: number): ScoreMark | null {
  return player.scores.find((score) => score.round === roundIndex) ?? null;
}

export function connectedPlayers(room: Room, now: number): Player[] {
  return room.players.filter((player) => now - player.lastSeen < DISCONNECT_MS);
}

export function playersExpectedToScore(room: Room, now: number): Player[] {
  if (!room.round) return [];
  const start = room.round.startedAt;
  return room.players.filter((player) => {
    if (player.joinedAt > start + 800) return false;
    // Anyone in the room when the round started has until the deadline to score.
    return player.lastSeen <= now + DISCONNECT_MS;
  });
}

export function roomPhase(room: Room, now: number): Phase {
  if (room.status === "podium") return "podium";
  if (room.status !== "active") return "lobby";
  const gate = room.gate ?? "play";
  if (!room.round) {
    if (gate === "pick") return "pick";
    if (gate === "vote") return "vote";
    return "lobby";
  }
  const playAt = room.round.startedAt + COUNTDOWN_MS;
  if (now < playAt) return "countdown";
  const difficulty = room.settings?.difficulty ?? "medium";
  const deadline = playAt + roundDuration(room.round.game, difficulty) + SUBMIT_GRACE_MS;
  const expected = playersExpectedToScore(room, now);
  const allIn = expected.length > 0 && expected.every((player) => player.scores.some((score) => score.round === room.round!.index));
  if (allIn || now >= deadline) return "results";
  return "playing";
}

export function effectiveHostId(room: Room, now: number): string {
  const live = connectedPlayers(room, now);
  if (live.some((player) => player.id === room.hostId)) return room.hostId;
  return live[0]?.id ?? room.hostId;
}

export function countdownLabel(msUntilPlay: number): "3" | "2" | "1" | "GO" {
  if (msUntilPlay > BEAT_MS * 3) return "3";
  if (msUntilPlay > BEAT_MS * 2) return "2";
  if (msUntilPlay > BEAT_MS) return "1";
  return "GO";
}

export function randomSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] || 1;
}

export function openRound(index: number, game: GameId, now: number): RoundState {
  return { index, game, seed: randomSeed(), startedAt: now };
}

export type BoardEntry = { initials: string; score: number; at: number };

export function utcMidnight(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function rankEntries(entries: BoardEntry[], period: "all" | "today", now: number): BoardEntry[] {
  const start = period === "today" ? utcMidnight(now) : 0;
  return entries
    .filter((entry) => entry.at >= start && Number.isFinite(entry.score))
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, 50);
}
