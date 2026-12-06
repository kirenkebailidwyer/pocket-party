import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { buzz } from "../feedback.ts";
import { needsMotionPermission } from "../motion.ts";
import { averageScore, buildMaze, formatSeconds, marbleLimit, mulberry32, scoreMarble, type GameOutcome, type Maze } from "../shared/party.ts";
import type { GameProps } from "./types.ts";

const RADIUS = 0.26;

function MarbleRound({
  seed,
  difficulty,
  initialElapsedMs,
  sample,
  live,
  onComplete,
  flat,
  round,
}: Omit<GameProps, "onComplete"> & { onComplete: (timeMs: number, points: number) => void; flat: { gamma: number; beta: number } | null; round: number }) {
  const limit = marbleLimit(difficulty);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const pad = useRef({ x: 0, y: 0 });
  const [left, setLeft] = useState(limit / 1000);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let dead = false;
    let done = false;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const maze = buildMaze(seed);
    const traps = vaultTraps(maze, seed);
    const pos = { x: maze.start.x + 0.5, y: maze.start.y + 0.5 };
    const vel = { x: 0, y: 0 };
    const startDist = Math.hypot(maze.goal.x + 0.5 - pos.x, maze.goal.y + 0.5 - pos.y) || 1;
    const baseline = { gamma: flat?.gamma ?? null, beta: flat?.beta ?? null };
    const keys = { l: false, r: false, u: false, d: false };
    const t0 = performance.now() - Math.min(Math.max(0, initialElapsedMs), limit);

    const finish = (finished: boolean, timeLeft: number) => {
      if (done || dead) return;
      done = true;
      if (finished) buzz(12);
      const dist = Math.hypot(maze.goal.x + 0.5 - pos.x, maze.goal.y + 0.5 - pos.y);
      const progress = Math.max(0, Math.min(1, 1 - dist / startDist));
      const timeUsed = finished ? Math.max(0, limit - timeLeft) : limit;
      onCompleteRef.current(timeUsed, scoreMarble(finished, finished ? Math.max(0, timeLeft) : 0, limit, progress));
    };

    const onKey = (event: KeyboardEvent, down: boolean) => {
      const key = event.key.toLowerCase();
      if (key === "arrowleft" || key === "a") keys.l = down;
      else if (key === "arrowright" || key === "d") keys.r = down;
      else if (key === "arrowup" || key === "w") keys.u = down;
      else if (key === "arrowdown" || key === "s") keys.d = down;
      else return;
      event.preventDefault();
    };
    const down = (event: KeyboardEvent) => onKey(event, true);
    const up = (event: KeyboardEvent) => onKey(event, false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);

    const frame = (now: number) => {
      if (dead || done) return;
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const elapsed = now - t0;
      const timeLeft = limit - elapsed;
      const sensor = sample.current;
      let x = 0;
      let y = 0;
      if (keys.l) x -= 1;
      if (keys.r) x += 1;
      if (keys.u) y -= 1;
      if (keys.d) y += 1;
      if (x === 0 && y === 0 && sensor.live && sensor.hasTilt) {
        if (baseline.gamma === null) {
          baseline.gamma = sensor.gamma;
          baseline.beta = sensor.beta;
        }
        x = clamp((sensor.gamma - (baseline.gamma ?? 0)) / 16, -1, 1);
        y = clamp((sensor.beta - (baseline.beta ?? 0)) / 16, -1, 1);
      } else if (x === 0 && y === 0) {
        x = pad.current.x;
        y = pad.current.y;
      }

      vel.x += x * 22 * dt;
      vel.y += y * 22 * dt;
      const drag = Math.exp(-3.4 * dt);
      vel.x *= drag;
      vel.y *= drag;
      const speed = Math.hypot(vel.x, vel.y);
      if (speed > 4.2) {
        vel.x = (vel.x / speed) * 4.2;
        vel.y = (vel.y / speed) * 4.2;
      }
      const doorShut = Math.floor(elapsed / 1100) % 2 === 1;
      const steps = Math.max(1, Math.ceil((speed * dt) / 0.12));
      const step = dt / steps;
      for (let i = 0; i < steps; i += 1) {
        const nx = pos.x + vel.x * step;
        if (!blocked(maze.grid, nx, pos.y, doorShut ? traps.doors : [])) pos.x = nx;
        else vel.x = 0;
        const ny = pos.y + vel.y * step;
        if (!blocked(maze.grid, pos.x, ny, doorShut ? traps.doors : [])) pos.y = ny;
        else vel.y = 0;
      }

      draw(context, canvas, maze.grid, pos, maze.goal, traps, doorShut);
      if (Math.hypot(pos.x - (maze.goal.x + 0.5), pos.y - (maze.goal.y + 0.5)) < 0.38) {
        finish(true, Math.max(0, timeLeft));
        return;
      }
      if (timeLeft <= 0) {
        finish(false, 0);
        return;
      }
      if (now - lastUi > 100) {
        lastUi = now;
        setLeft(timeLeft / 1000);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [flat, limit, seed, initialElapsedMs, sample]);

  function hold(x: number, y: number) {
    return {
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        pad.current = { x, y };
      },
      onPointerUp: () => {
        pad.current = { x: 0, y: 0 };
      },
      onPointerCancel: () => {
        pad.current = { x: 0, y: 0 };
      },
    };
  }

  return (
    <div className="marble" data-testid="marble-round" data-round={round}>
      <canvas ref={canvasRef} data-testid="marble-canvas" />
      <p>{live ? "Tilt the phone" : "Steer with the pad or arrow keys"}</p>
      <p className="readout" data-testid="marble-time">
        {left.toFixed(1)}s
      </p>
      {!live ? (
        <div className="dpad">
          <button type="button" data-testid="dpad-up" aria-label="Up" {...hold(0, -1)}>
            ↑
          </button>
          <div>
            <button type="button" data-testid="dpad-left" aria-label="Left" {...hold(-1, 0)}>
              ←
            </button>
            <button type="button" data-testid="dpad-down" aria-label="Down" {...hold(0, 1)}>
              ↓
            </button>
            <button type="button" data-testid="dpad-right" aria-label="Right" {...hold(1, 0)}>
              →
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function vaultTraps(maze: Maze, seed: number): { doors: { x: number; y: number }[] } {
  const rand = mulberry32((seed || 1) + 91);
  const open: { x: number; y: number }[] = [];
  maze.grid.forEach((row, y) => {
    [...row].forEach((cell, x) => {
      if (cell === "#" || cell === "S" || cell === "G") return;
      if (Math.abs(x - maze.start.x) + Math.abs(y - maze.start.y) < 2) return;
      if (Math.abs(x - maze.goal.x) + Math.abs(y - maze.goal.y) < 2) return;
      open.push({ x, y });
    });
  });
  const take = (count: number) => {
    const picked: { x: number; y: number }[] = [];
    while (picked.length < count && open.length) {
      const index = Math.floor(rand() * open.length);
      const cell = open.splice(index, 1)[0];
      if (cell) picked.push(cell);
    }
    return picked;
  };
  return { doors: take(2) };
}

function blocked(grid: string[], x: number, y: number, doors: { x: number; y: number }[] = []): boolean {
  const minX = Math.floor(x - RADIUS);
  const maxX = Math.floor(x + RADIUS);
  const minY = Math.floor(y - RADIUS);
  const maxY = Math.floor(y + RADIUS);
  for (let cy = minY; cy <= maxY; cy += 1) {
    for (let cx = minX; cx <= maxX; cx += 1) {
      const cell = grid[cy]?.[cx];
      const shut = doors.some((door) => door.x === cx && door.y === cy);
      if (cell && cell !== "#" && !shut) continue;
      const nearestX = Math.max(cx, Math.min(x, cx + 1));
      const nearestY = Math.max(cy, Math.min(y, cy + 1));
      const dx = x - nearestX;
      const dy = y - nearestY;
      if (dx * dx + dy * dy < RADIUS * RADIUS) return true;
    }
  }
  return false;
}

function draw(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  grid: string[],
  pos: { x: number; y: number },
  goal: { x: number; y: number },
  traps: { doors: { x: number; y: number }[] },
  doorShut: boolean,
) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.floor(rect.width * dpr));
  const height = Math.max(1, Math.floor(rect.height * dpr));
  if (width < 2 || height < 2) return;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const cols = grid[0]?.length ?? 1;
  const rows = grid.length;
  const cell = Math.min((width - 16) / cols, (height - 16) / rows);
  const ox = (width - cell * cols) / 2;
  const oy = (height - cell * rows) / 2;
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#1c262c";
  context.fillRect(0, 0, width, height);
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (grid[y][x] !== "#") continue;
      roundRect(context, ox + x * cell + 1, oy + y * cell + 1, cell - 2, cell - 2, 6);
      context.fillStyle = "#b7c0c6";
      context.fill();
      context.strokeStyle = "#f5c400";
      context.lineWidth = 1;
      context.stroke();
    }
  }
  traps.doors.forEach((door) => {
    const open = doorShut ? 0.15 : 0.85;
    context.fillStyle = doorShut ? "#c9a227" : "#5c6570";
    context.fillRect(ox + door.x * cell + 2, oy + (door.y + (1 - open) * 0.5) * cell, cell - 4, cell * open);
  });
  const gx = ox + (goal.x + 0.5) * cell;
  const gy = oy + (goal.y + 0.5) * cell;
  context.beginPath();
  context.arc(gx, gy, cell * 0.28, 0, Math.PI * 2);
  context.strokeStyle = "#2eaf4a";
  context.lineWidth = Math.max(3, cell * 0.08);
  context.stroke();
  const mx = ox + pos.x * cell;
  const my = oy + pos.y * cell;
  context.beginPath();
  context.arc(mx, my, cell * RADIUS, 0, Math.PI * 2);
  context.fillStyle = "#f5c400";
  context.fill();
  context.beginPath();
  context.arc(mx - cell * 0.07, my - cell * 0.07, cell * 0.08, 0, Math.PI * 2);
  context.fillStyle = "rgba(255,255,255,0.85)";
  context.fill();
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function MarbleTilt(props: GameProps) {
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"count" | "run">("count");
  const [n, setN] = useState(3);
  const [times, setTimes] = useState<number[]>([]);
  const [points, setPoints] = useState<number[]>([]);
  const [flat, setFlat] = useState<{ gamma: number; beta: number } | null>(null);
  const onCompleteRef = useRef(props.onComplete);
  onCompleteRef.current = props.onComplete;
  const motionReady = props.live || !needsMotionPermission();

  useEffect(() => {
    if (!motionReady || phase !== "count") return;
    setN(3);
    let left = 3;
    const timer = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(timer);
        const sensor = props.sample.current;
        setFlat(sensor.hasTilt ? { gamma: sensor.gamma, beta: sensor.beta } : null);
        setPhase("run");
        return;
      }
      setN(left);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [motionReady, phase, props.sample, round]);

  function done(timeMs: number, pts: number) {
    const nextTimes = [...times, timeMs];
    const nextPoints = [...points, pts];
    if (round >= 2) {
      const average = nextTimes.reduce((sum, time) => sum + time, 0) / nextTimes.length;
      const outcome: GameOutcome = {
        // Keep the unrounded average so that, if two players tie, the
        // fastest true time wins instead of both winning on a rounded tie.
        native: average,
        text: formatSeconds(average, 2),
        better: "lower",
        lines: [
          ...nextTimes.map((time, index) => ({ label: `Vault ${index + 1}`, text: formatSeconds(time, 2) })),
          { label: "Average", text: formatSeconds(average, 2) },
        ],
        points: averageScore(nextPoints),
      };
      onCompleteRef.current(outcome);
      return;
    }
    setTimes(nextTimes);
    setPoints(nextPoints);
    setRound(round + 1);
    setPhase("count");
  }

  if (phase === "count") {
    return (
      <div className="card stack" data-testid="marble-round" data-round={round + 1}>
        <p className="eyebrow">Vault {round + 1} of 3</p>
        <p className="big-score" data-testid="vault-count">{motionReady ? n : "…"}</p>
        <p>{motionReady ? "Get the phone flat." : "Enable motion to start."}</p>
      </div>
    );
  }

  return (
    <MarbleRound
      {...props}
      key={`${props.seed}-${round}`}
      round={round + 1}
      seed={props.seed + round * 17}
      flat={flat}
      initialElapsedMs={0}
      onComplete={done}
    />
  );
}
