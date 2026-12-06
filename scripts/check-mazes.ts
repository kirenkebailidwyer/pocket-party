import assert from "node:assert/strict";
import {
  MAZE_ROWS,
  buildMaze,
  planRoundGames,
  scoreBalance,
  scoreMarble,
  scoreReaction,
  scoreShake,
  bestScore,
  tournamentTotal,
  roomPhase,
  type Room,
} from "../src/shared/party.ts";

function reachable(grid: string[]): boolean {
  let start: { x: number; y: number } | null = null;
  let goal: { x: number; y: number } | null = null;
  let starts = 0;
  let goals = 0;
  const width = grid[0]?.length ?? 0;
  for (const row of grid) {
    if (row.length !== width) return false;
  }
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < grid[y].length; x += 1) {
      const cell = grid[y][x];
      if (cell === "S") {
        starts += 1;
        start = { x, y };
      } else if (cell === "G") {
        goals += 1;
        goal = { x, y };
      } else if (cell !== "#" && cell !== ".") {
        return false;
      }
      if ((y === 0 || x === 0 || y === grid.length - 1 || x === width - 1) && cell !== "#") return false;
    }
  }
  if (starts !== 1 || goals !== 1 || !start || !goal) return false;
  const queue = [start];
  const seen = new Set([`${start.x},${start.y}`]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    if (current.x === goal.x && current.y === goal.y) return true;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      const cell = grid[ny]?.[nx];
      if (!cell || cell === "#") continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return false;
}

for (let i = 0; i < MAZE_ROWS.length; i += 1) {
  assert.equal(reachable(MAZE_ROWS[i]), true, `maze ${i} has no path`);
}

for (let seed = 1; seed <= 24; seed += 1) {
  const maze = buildMaze(seed);
  assert.equal(reachable(maze.grid), true, `built maze ${seed} has no path`);
  assert.equal(maze.grid[maze.start.y][maze.start.x], "S");
  assert.equal(maze.grid[maze.goal.y][maze.goal.x], "G");
}

assert.equal(scoreShake(0, "medium"), 0);
assert.equal(scoreShake(-5, "medium"), 0);
assert.equal(scoreShake(1_000_000, "hard"), 100);
assert.ok(scoreShake(7800, "medium") > 60 && scoreShake(7800, "medium") < 70);
assert.ok(scoreShake(7800, "easy") > scoreShake(7800, "hard"));

assert.equal(scoreReaction(120, false), 100);
assert.equal(scoreReaction(150, false), 100);
assert.equal(scoreReaction(700, false), 0);
assert.equal(scoreReaction(900, false), 0);
assert.equal(scoreReaction(140, true), 0);
assert.equal(bestScore([20, 80, 0]), 80);

assert.equal(scoreMarble(true, 9000, 18000, 0), 50);
assert.equal(scoreMarble(true, 0, 18000, 1), 0);
assert.equal(scoreMarble(false, 0, 18000, 1), 30);
assert.equal(scoreMarble(false, 0, 18000, 0), 0);
assert.equal(scoreMarble(true, 18000, 18000, 0), 100);

assert.equal(scoreBalance(0, 15000), 0);
assert.equal(scoreBalance(15000, 15000), 100);
assert.equal(scoreBalance(7500, 15000), 50);
assert.equal(tournamentTotal({ shake: 10, marble: 20, draw: 30, balance: 40 }), 100);
assert.equal(tournamentTotal({ shake: 999, marble: -4, draw: 1, balance: 1 }), 102);

const startedAt = 10_000;
const room: Room = {
  code: "ABCD",
  createdAt: 0,
  expiresAt: 99_000,
  hostId: "p1",
  status: "active",
  settings: { rounds: 3, pick: "random", difficulty: "medium" },
  gate: "play",
  playlist: ["shake", "draw", "fast"],
  history: ["shake"],
  votes: [],
  round: { index: 0, game: "shake", seed: 1, startedAt },
  players: [
    { id: "p1", name: "A", joinedAt: 1, lastSeen: startedAt, scores: [] },
    { id: "p2", name: "B", joinedAt: startedAt + 5_000, lastSeen: startedAt, scores: [] },
  ],
};

assert.equal(roomPhase(room, startedAt + 1000), "countdown");
assert.equal(roomPhase(room, startedAt + 2800), "playing");
room.players[0].scores.push({ round: 0, game: "shake", score: 40 });
assert.equal(roomPhase(room, startedAt + 3000), "results");

const planned = planRoundGames(7, 7);
assert.equal(planned.length, 7);
assert.equal(new Set(planned).size, 7);

console.log("shared checks ok");
