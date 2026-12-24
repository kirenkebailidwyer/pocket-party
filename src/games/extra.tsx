import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { buzz, click, sfx } from "../feedback.ts";
import {
  billPlan,
  bugPoints,
  bugTune,
  CHANGE_COIN_SIZE,
  CHANGE_LABELS,
  changeLayouts,
  changeNative,
  clampScore,
  cutTolerance,
  encodeGuesses,
  formatPence,
  moneyLayouts,
  fastPoints,
  fastTune,
  frogTarget,
  memoryTune,
  mulberry32,
  numberPoints,
  numberQuestion,
  scoreHeight,
  scorePlacement,
  scoreSimon,
  scoreTrace,
  simonPlan,
  stackTarget,
  fromPoints,
  NUMBER_MS,
  type Difficulty,
  type GameOutcome,
  type SimonAction,
} from "../shared/party.ts";
import type { GameProps } from "./types.ts";

function useFinish(onComplete: (outcome: GameOutcome) => void) {
  const ref = useRef(onComplete);
  ref.current = onComplete;
  const done = useRef(false);
  const finish = useRef((value: number | GameOutcome) => {
    if (done.current) return;
    done.current = true;
    ref.current(typeof value === "number" ? fromPoints(value) : value);
  });
  return finish.current;
}

export function StackGame({ difficulty, seed, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const target = stackTarget(difficulty);
  const speed = difficulty === "easy" ? 1.25 : difficulty === "hard" ? 2.5 : 1.8;
  const [layers, setLayers] = useState([{ center: 50, width: 42 }]);
  const [x, setX] = useState(50);
  const xRef = useRef(50);
  const layersRef = useRef(layers);
  layersRef.current = layers;

  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const width = layersRef.current[layersRef.current.length - 1]?.width ?? 42;
      const pace = speed + layersRef.current.length * (difficulty === "hard" ? 0.28 : 0.16);
      const next = 50 + Math.sin(((now - t0) / 1000) * pace + seed) * Math.max(8, 40 - width / 2);
      xRef.current = next;
      setX(next);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [difficulty, seed, speed]);

  function drop() {
    const current = layersRef.current;
    const prev = current[current.length - 1];
    if (!prev) return;
    const width = prev.width;
    const left = xRef.current - width / 2;
    const right = xRef.current + width / 2;
    const overlapLeft = Math.max(left, prev.center - prev.width / 2);
    const overlapRight = Math.min(right, prev.center + prev.width / 2);
    const overlap = overlapRight - overlapLeft;
    const placed = current.length - 1;
    if (overlap < 7) {
      finish(scoreHeight(placed, target));
      return;
    }
    const next = [...current, { center: (overlapLeft + overlapRight) / 2, width: overlap }];
    if (next.length - 1 >= target) {
      setLayers(next);
      finish(100);
      return;
    }
    setLayers(next);
  }

  const top = layers[layers.length - 1];
  return (
    <button type="button" className="plain-play" data-testid="stack-drop" onPointerDown={(event) => { event.preventDefault(); drop(); }}>
      <div className="tower-well">
        {layers.map((layer, index) => (
          <i key={index} style={{ left: `${layer.center - layer.width / 2}%`, width: `${layer.width}%`, bottom: `${index * 22}px` }} />
        ))}
        {top ? <i className="mover" style={{ left: `${x - top.width / 2}%`, width: `${top.width}%` }} /> : null}
      </div>
      <p>Placed {Math.max(0, layers.length - 1)} / {target}</p>
    </button>
  );
}

export function BugTap({ seed, difficulty, initialElapsedMs, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const tune = bugTune(difficulty);
  const plan = useRef(billPlan(seed, tune)).current;
  const [alive, setAlive] = useState<number[]>([]);
  const [left, setLeft] = useState(tune.ms);
  const scoreRef = useRef({ red: 0, green: 0, total: 0 });
  const [net, setNet] = useState(0);
  const gone = useRef(new Set<number>());

  useEffect(() => {
    const t0 = performance.now() - Math.min(initialElapsedMs, tune.ms);
    let dead = false;
    const end = () => {
      if (dead) return;
      dead = true;
      const total = scoreRef.current.total;
      finish({
        native: total,
        text: `£${total}`,
        better: "higher",
        lines: [
          { label: "Green", text: `£${scoreRef.current.green}` },
          { label: "Red", text: `−£${scoreRef.current.red}` },
        ],
        points: bugPoints(total, difficulty),
      });
    };
    let raf = 0;
    const frame = (now: number) => {
      if (dead) return;
      const elapsed = now - t0;
      setLeft(Math.max(0, tune.ms - elapsed));
      if (elapsed >= tune.ms) {
        end();
        return;
      }
      const ids = plan.filter((bill) => elapsed >= bill.at && elapsed < bill.at + tune.life && !gone.current.has(bill.id)).map((bill) => bill.id);
      setAlive((current) => (current.length === ids.length && current.every((id, index) => id === ids[index]) ? current : ids));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const backup = window.setTimeout(end, Math.max(500, tune.ms - Math.min(initialElapsedMs, tune.ms)));
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(backup);
    };
  }, [difficulty, finish, initialElapsedMs, plan, tune.life, tune.ms]);

  const timePct = Math.max(0, Math.min(100, (left / tune.ms) * 100));
  return (
    <div className="bug-game">
      <div className="bug-hud">
        <span className="bug-pill" data-testid="bug-score">SCORE <b>£{net}</b></span>
        <span className="bug-pill">⏱ {(left / 1000).toFixed(0)}s</span>
      </div>
      <div className="bug-timer" aria-hidden="true"><i style={{ width: `${timePct}%` }} /></div>
      <div className="bug-field" data-testid="bug-field">
        <div className="bug-slot" aria-hidden="true" />
        <i className="bug-streak" style={{ left: "14.5%", height: 74 }} aria-hidden="true" />
        <i className="bug-streak" style={{ left: "54.7%", height: 52 }} aria-hidden="true" />
        <i className="bug-streak" style={{ left: "80.4%", height: 88 }} aria-hidden="true" />
        {plan.filter((bill) => alive.includes(bill.id)).map((bill) => (
          <button
            key={bill.id}
            type="button"
            className={bill.coin ? "bill is-coin" : bill.green ? "bill is-real" : "bill is-fake"}
            data-testid="bug"
            data-color={bill.green ? "green" : "red"}
            data-value={bill.value}
            data-kind={bill.coin ? "coin" : "note"}
            style={{ left: `${bill.x}%`, ["--life" as string]: `${tune.life}ms`, ["--spin" as string]: `${bill.spin}deg` }}
            onPointerDown={(event) => {
              event.preventDefault();
              if (gone.current.has(bill.id)) return;
              gone.current.add(bill.id);
              if (bill.green) {
                scoreRef.current.green += bill.value;
                scoreRef.current.total += bill.value;
                sfx("till");
              } else {
                scoreRef.current.red += bill.value;
                scoreRef.current.total -= bill.value;
              }
              setNet(scoreRef.current.total);
              setAlive((ids) => ids.filter((id) => id !== bill.id));
            }}
          >
            {bill.coin ? (
              <b className="bill-value">£5</b>
            ) : (
              <>
                <span className="bill-denom">£{bill.value}</span>
                <span className="bill-seal" aria-hidden="true" />
                <span className="bill-word">{bill.green ? "GENUINE" : "FORGERY"}</span>
              </>
            )}
          </button>
        ))}
        <p className="bug-legend"><span className="is-green">● Genuine — tap it</span> <span className="is-red">● Forgery — leave it</span></p>
      </div>
    </div>
  );
}

export function CrazyCutters({ seed, difficulty, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const shapes = useRef(cutShapes(seed)).current;
  const [round, setRound] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const [shown, setShown] = useState<number | null>(null);
  const scoresRef = useRef<number[]>([]);
  const shownRef = useRef<number | null>(null);
  const step = useRef(0);
  scoresRef.current = scores;
  shownRef.current = shown;
  const points = useRef<{ x: number; y: number }[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shape = shapes[round] ?? shapes[0];

  useEffect(() => {
    const timer = window.setTimeout(next, 7000);
    return () => window.clearTimeout(timer);
  }, [round]);

  function paint(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context || !shape) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#f6f1e4";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#8a7040";
    context.lineWidth = 3;
    context.setLineDash([6, 7]);
    context.beginPath();
    shape.forEach((point, index) => {
      const x = point.x * canvas.width;
      const y = point.y * canvas.height;
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    const first = shape[0];
    const last = shape[shape.length - 1];
    if (first && last && Math.hypot(first.x - last.x, first.y - last.y) < 0.08) context.closePath();
    context.stroke();
    context.setLineDash([]);
    context.strokeStyle = "#1a4fd6";
    context.lineWidth = 3;
    context.shadowBlur = 0;
    context.beginPath();
    points.current.forEach((point, index) => {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    });
    context.stroke();
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) paint(canvas);
  });

  function addPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (shown != null) return;
    const rect = event.currentTarget.getBoundingClientRect();
    points.current.push({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    paint(event.currentTarget);
  }

  function lift() {
    if (shown != null) return;
    const canvas = canvasRef.current;
    const outline = shape ?? [];
    const drawn = points.current;
    let dist = 0.2;
    let coverage = 0;
    if (canvas && drawn.length > 0 && outline.length > 0) {
      const samples = drawn.map((point) => ({ x: point.x / canvas.width, y: point.y / canvas.height }));
      dist = samples.reduce((sum, point) => sum + nearest(point, outline), 0) / samples.length;
      const hits = outline.filter((point) => samples.some((sample) => Math.hypot(sample.x - point.x, sample.y - point.y) < 0.032));
      coverage = hits.length / outline.length;
    }
    setShown(scoreTrace(dist, coverage, cutTolerance(difficulty)));
  }

  function next() {
    if (step.current !== round) return;
    step.current = round + 1;
    const scored = [...scoresRef.current, shownRef.current ?? 0];
    points.current = [];
    shownRef.current = null;
    scoresRef.current = scored;
    setShown(null);
    if (round >= 2) {
      const average = Math.round(scored.reduce((sum, value) => sum + value, 0) / scored.length);
      finish({
        native: average,
        text: `${average}%`,
        better: "higher",
        lines: [
          ...scored.map((value, index) => ({ label: `Shape ${index + 1}`, text: `${value}%` })),
          { label: "Average", text: `${average}%` },
        ],
        points: average,
      });
      return;
    }
    setScores(scored);
    setRound(round + 1);
  }

  return (
    <div className="cutter">
      <p>Signature {round + 1} of 3</p>
      <canvas
        ref={canvasRef}
        data-testid="cut-canvas"
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); addPoint(event); }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) addPoint(event); }}
        onPointerUp={lift}
      />
      {shown != null ? <p data-testid="cut-percent">{shown}% match</p> : <p>Draw, then lift</p>}
      {shown != null ? <button type="button" className="primary" data-testid="cut-next" onClick={next}>Next signature</button> : null}
    </div>
  );
}

function cutShapes(seed: number): { x: number; y: number }[][] {
  const wave = (amp: number, freq: number) => Array.from({ length: 48 }, (_, i) => {
    const t = i / 47;
    return { x: 0.12 + t * 0.76, y: 0.55 + Math.sin(t * Math.PI * freq) * amp };
  });
  const note = [
    { x: 0.18, y: 0.22 }, { x: 0.82, y: 0.22 }, { x: 0.82, y: 0.78 }, { x: 0.18, y: 0.78 },
  ];
  const oval = Array.from({ length: 36 }, (_, i) => ({ x: 0.5 + Math.cos((i / 36) * Math.PI * 2) * 0.34, y: 0.5 + Math.sin((i / 36) * Math.PI * 2) * 0.22 }));
  const loop = Array.from({ length: 42 }, (_, i) => {
    const t = (i / 42) * Math.PI * 2;
    return { x: 0.5 + Math.cos(t) * 0.28 + Math.cos(2 * t) * 0.06, y: 0.5 + Math.sin(t) * 0.22 };
  });
  const flourish = Array.from({ length: 40 }, (_, i) => {
    const t = i / 39;
    return { x: 0.14 + t * 0.72, y: 0.62 - Math.sin(t * Math.PI) * 0.34 + Math.sin(t * Math.PI * 3) * 0.06 };
  });
  const vault = [
    { x: 0.22, y: 0.28 }, { x: 0.5, y: 0.16 }, { x: 0.78, y: 0.28 }, { x: 0.78, y: 0.72 }, { x: 0.5, y: 0.84 }, { x: 0.22, y: 0.72 },
  ];
  const bank = [wave(0.16, 2), wave(0.22, 3), note, oval, loop, flourish, vault];
  const rand = mulberry32(seed || 1);
  const bag = [...bank];
  return [0, 1, 2].map(() => {
    const index = Math.floor(rand() * bag.length);
    return bag.splice(index, 1)[0] ?? oval;
  });
}

function nearest(point: { x: number; y: number }, outline: { x: number; y: number }[]): number {
  return outline.reduce((best, other) => Math.min(best, Math.hypot(point.x - other.x, point.y - other.y)), 1);
}

export function SimonSays({ seed, difficulty, sample, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const plan = useRef(simonPlan(seed, difficulty)).current;
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const correctRef = useRef(0);
  const indexRef = useRef(0);
  const action = plan.actions[index];

  useEffect(() => {
    if (!action) {
      finish(scoreSimon(correctRef.current, plan.actions.length));
      return;
    }
    const timer = window.setTimeout(() => settle(action === "dont"), plan.ms);
    return () => window.clearTimeout(timer);
    function settle(ok: boolean) {
      if (indexRef.current !== index) return;
      if (ok) correctRef.current += 1;
      const next = index + 1;
      indexRef.current = next;
      setCorrect(correctRef.current);
      setIndex(next);
    }
  }, [action, finish, index, plan.actions.length, plan.ms]);

  function act(kind: SimonAction) {
    if (kind !== action) {
      indexRef.current = index + 1;
      setIndex(index + 1);
      return;
    }
    if (kind === "hold") return;
    indexRef.current = index + 1;
    correctRef.current += 1;
    setCorrect(correctRef.current);
    setIndex(index + 1);
  }

  useEffect(() => {
    if (action !== "shake" && action !== "tilt-left" && action !== "tilt-right") return;
    let raf = 0;
    const started = { gamma: sample.current.gamma };
    const frame = () => {
      if (action === "shake" && sample.current.impulse > 8) {
        sample.current.impulse = 0;
        act("shake");
        return;
      }
      const delta = sample.current.gamma - started.gamma;
      if (action === "tilt-left" && delta < -12) {
        act("tilt-left");
        return;
      }
      if (action === "tilt-right" && delta > 12) {
        act("tilt-right");
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [action, sample]);

  const labels: Record<SimonAction, string> = {
    left: "Tap left",
    right: "Tap right",
    both: "Tap both",
    shake: "Shake",
    up: "Swipe up",
    down: "Swipe down",
    dont: "Don't tap!",
    "tilt-left": "Tilt left",
    "tilt-right": "Tilt right",
    hold: "Hold",
  };

  return (
    <div className="simon" data-testid="simon" onPointerDown={(event) => swipe(event, act)} onPointerUp={(event) => swipeEnd(event, act)}>
      <p data-testid="simon-prompt" data-action={action ?? "done"}>{action ? labels[action] : "Done"}</p>
      <p>{correct} right</p>
      <div className="simon-grid">
        <button type="button" data-testid="simon-left" onPointerDown={(event) => { event.stopPropagation(); act("left"); }}>Left</button>
        <button type="button" data-testid="simon-right" onPointerDown={(event) => { event.stopPropagation(); act("right"); }}>Right</button>
        <button type="button" data-testid="simon-both" onPointerDown={(event) => { event.stopPropagation(); act("both"); }}>Both</button>
        <button type="button" data-testid="simon-shake" onPointerDown={(event) => { event.stopPropagation(); act("shake"); }}>Shake</button>
        <button type="button" data-testid="simon-up" onPointerDown={(event) => { event.stopPropagation(); act("up"); }}>Up</button>
        <button type="button" data-testid="simon-down" onPointerDown={(event) => { event.stopPropagation(); act("down"); }}>Down</button>
        <button type="button" data-testid="simon-tilt-left" onPointerDown={(event) => { event.stopPropagation(); act("tilt-left"); }}>Tilt left</button>
        <button type="button" data-testid="simon-tilt-right" onPointerDown={(event) => { event.stopPropagation(); act("tilt-right"); }}>Tilt right</button>
        <button
          type="button"
          data-testid="simon-hold"
          onPointerDown={(event) => {
            event.stopPropagation();
            const target = event.currentTarget;
            const timer = window.setTimeout(() => act("hold"), 500);
            const up = () => { window.clearTimeout(timer); target.removeEventListener("pointerup", up); };
            target.addEventListener("pointerup", up);
          }}
        >
          Hold
        </button>
      </div>
    </div>
  );
}

const swipeStart = { x: 0, y: 0, on: false };

function swipe(event: ReactPointerEvent<HTMLDivElement>, _act: (kind: SimonAction) => void) {
  swipeStart.x = event.clientX;
  swipeStart.y = event.clientY;
  swipeStart.on = true;
}

function swipeEnd(event: ReactPointerEvent<HTMLDivElement>, act: (kind: SimonAction) => void) {
  if (!swipeStart.on) return;
  swipeStart.on = false;
  const dx = event.clientX - swipeStart.x;
  const dy = event.clientY - swipeStart.y;
  if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) act(dy < 0 ? "up" : "down");
}

export function MemoryMatch({ seed, difficulty, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const [round, setRound] = useState(0);
  const [scores, setScores] = useState<number[]>([]);

  function scored(value: number) {
    const next = [...scores, value];
    if (round >= 2) {
      const average = Math.round(next.reduce((sum, item) => sum + item, 0) / next.length);
      finish({
        native: average,
        text: `${average}%`,
        better: "higher",
        lines: [
          ...next.map((item, index) => ({ label: `Round ${index + 1}`, text: `${item}%` })),
          { label: "Average", text: `${average}%` },
        ],
        points: average,
      });
      return;
    }
    setScores(next);
    setRound(round + 1);
  }

  return (
    <div className="memory">
      <p>Round {round + 1} of 3</p>
      <MemoryRound key={`${seed}-${round}`} seed={seed + round * 17} difficulty={difficulty} onScored={scored} />
    </div>
  );
}

function MemoryRound({ seed, difficulty, onScored }: { seed: number; difficulty: Difficulty; onScored: (percent: number) => void }) {
  const tune = memoryTune(difficulty);
  const layout = useRef(memoryLayout(seed, tune.pieces)).current;
  const [phase, setPhase] = useState<"show" | "place" | "score">("show");
  const [placed, setPlaced] = useState<{ id: number; x: number; y: number }[]>([]);
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const drag = useRef<number | null>(null);
  const [result, setResult] = useState<number | null>(null);
  const [shown, setShown] = useState(0);
  const sent = useRef(false);

  useEffect(() => {
    if (phase !== "show") return;
    const timer = window.setTimeout(() => setPhase("place"), tune.showMs);
    return () => window.clearTimeout(timer);
  }, [phase, tune.showMs]);

  useEffect(() => {
    if (phase !== "place") return;
    const timer = window.setTimeout(scoreNow, tune.placeMs);
    return () => window.clearTimeout(timer);
  }, [phase, tune.placeMs]);

  useEffect(() => {
    if (result == null) return;
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / 700);
      setShown(Math.round(result * t));
      if (t < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [result]);

  function scoreNow() {
    if (sent.current) return;
    sent.current = true;
    const errors = layout.map((slot) => {
      const piece = placedRef.current.find((item) => item.id === slot.id);
      if (!piece) return 1;
      return Math.hypot(piece.x - slot.x, piece.y - slot.y);
    });
    setResult(scorePlacement(errors, 0.22));
    setPhase("score");
  }

  const pieces = phase === "show"
    ? layout
    : layout.map((slot) => {
      const at = placed.find((item) => item.id === slot.id) ?? { id: slot.id, x: slot.homeX, y: slot.homeY };
      return { ...slot, x: at.x, y: at.y };
    });

  return (
    <>
      <div
        className="memory-stage"
        data-testid="memory-board"
        onPointerMove={(event) => {
          if (drag.current == null || phase !== "place") return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - rect.left) / rect.width;
          const y = (event.clientY - rect.top) / rect.height;
          const id = drag.current;
          setPlaced((prev) => [...prev.filter((item) => item.id !== id), { id, x, y }]);
        }}
        onPointerUp={() => { drag.current = null; }}
      >
        {pieces.map((piece) => (
          <button
            key={piece.id}
            type="button"
            className={`piece shape-${piece.shape}`}
            data-testid="memory-piece"
            style={{ left: `${piece.x * 100}%`, top: `${piece.y * 100}%` }}
            onPointerDown={(event) => {
              if (phase !== "place") return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = piece.id;
            }}
          />
        ))}
      </div>
      <p>{phase === "show" ? "Remember" : phase === "place" ? "Drag them back" : "Accuracy"}</p>
      {phase === "place" ? <button type="button" className="primary" data-testid="memory-done" onClick={scoreNow}>Done</button> : null}
      {phase === "score" ? <p className="count-up" data-testid="memory-percent">{shown}%</p> : null}
      {phase === "score" && result != null && shown === result ? (
        <button type="button" className="primary" data-testid="memory-next" onClick={() => onScored(result)}>Next</button>
      ) : null}
    </>
  );
}

function memoryLayout(seed: number, count: number) {
  const rand = mulberry32(seed || 1);
  const spots = [
    { x: 0.25, y: 0.28 },
    { x: 0.72, y: 0.26 },
    { x: 0.3, y: 0.62 },
    { x: 0.7, y: 0.66 },
    { x: 0.48, y: 0.44 },
  ];
  return Array.from({ length: count }, (_, id) => ({
    id,
    shape: (["circle", "square", "triangle"] as const)[id % 3],
    x: spots[id]?.x ?? 0.5,
    y: spots[id]?.y ?? 0.5,
    homeX: 0.15 + id * 0.18,
    homeY: 0.88,
  })).map((slot) => ({ ...slot, x: slot.x + (rand() - 0.5) * 0.04, y: slot.y + (rand() - 0.5) * 0.04 }));
}

export function FrogHop({ difficulty, seed, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const target = frogTarget(difficulty);
  const [jumps, setJumps] = useState(0);
  const [bar, setBar] = useState(50);
  const jumpsRef = useRef(0);
  const barRef = useRef(50);
  const overRef = useRef(false);

  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const speed = (difficulty === "easy" ? 1.5 : difficulty === "hard" ? 2.8 : 2.1) + jumpsRef.current * 0.18;
      const x = 50 + Math.sin(((now - t0) / 1000) * speed + seed) * 38;
      barRef.current = x;
      overRef.current = Math.abs(x - 50) < (difficulty === "easy" ? 8 : difficulty === "hard" ? 14 : 11);
      setBar(x);
      if (now - t0 > 20000) {
        finish(scoreHeight(jumpsRef.current, target));
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const timer = window.setTimeout(() => finish(scoreHeight(jumpsRef.current, target)), 20000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [difficulty, finish, seed, target]);

  function hop() {
    if (overRef.current) {
      finish(scoreHeight(jumpsRef.current, target));
      return;
    }
    jumpsRef.current += 1;
    setJumps(jumpsRef.current);
    if (jumpsRef.current >= target) finish(100);
  }

  return (
    <button type="button" className="plain-play" data-testid="frog-jump" onPointerDown={(event) => { event.preventDefault(); hop(); }}>
      <div className="rope-lane">
        <i style={{ left: `${bar}%` }} />
        <b data-testid="frog">Frog</b>
      </div>
      <p>{jumps} / {target}</p>
    </button>
  );
}

export function FastTap({ difficulty, initialElapsedMs, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const tune = fastTune(difficulty);
  const [taps, setTaps] = useState(0);
  const [left, setLeft] = useState(tune.ms);
  const [count, setCount] = useState(3);
  const [live, setLive] = useState(false);
  const [flights, setFlights] = useState<{ id: number; x: number; y: number; coin: boolean }[]>([]);
  const tapsRef = useRef(0);
  const down = useRef(new Set<number>());
  const lastTap = useRef(0);

  useEffect(() => {
    setCount(3);
    let left = 3;
    const timer = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(timer);
        setLive(true);
        return;
      }
      setCount(left);
    }, 700);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!live) return;
    const t0 = performance.now() - Math.min(initialElapsedMs, tune.ms);
    const remain = Math.max(400, tune.ms - Math.min(initialElapsedMs, tune.ms));
    const timer = window.setTimeout(() => {
      const count = tapsRef.current;
      finish({
        native: count,
        text: `£${count}`,
        better: "higher",
        lines: [{ label: "Counted", text: `£${count}` }],
        points: fastPoints(count, difficulty),
      });
    }, remain);
    let raf = 0;
    const frame = (now: number) => {
      const elapsed = now - t0;
      setLeft(Math.max(0, tune.ms - elapsed));
      if (elapsed < tune.ms) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [difficulty, finish, initialElapsedMs, live, tune.ms]);

  function press(pointerId: number, downNow: boolean, point?: { x: number; y: number }) {
    if (!live) return;
    if (downNow) {
      down.current.add(pointerId);
      if (down.current.size === 1) {
        tapsRef.current += 1;
        const id = tapsRef.current;
        const now = performance.now();
        const gap = now - lastTap.current;
        lastTap.current = now;
        const burst = gap > 0 && gap < 140 ? 4 : gap < 260 ? 3 : 2;
        click();
        setTaps(id);
        setFlights((items) => [
          ...items,
          ...Array.from({ length: burst }, (_, index) => ({
            id: id * 10 + index,
            x: (point?.x ?? 50) + (index - 1) * 6,
            y: point?.y ?? 60,
            coin: (id + index) % 2 === 0,
          })),
        ].slice(-24));
      }
      return;
    }
    down.current.delete(pointerId);
  }

  return (
    <div
      className="cash-register"
      data-testid="fast-pad"
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const rect = event.currentTarget.getBoundingClientRect();
        press(event.pointerId, true, { x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 });
      }}
      onPointerUp={(event) => press(event.pointerId, false)}
      onPointerCancel={(event) => press(event.pointerId, false)}
    >
      {live ? null : <p className="big-score" data-testid="cash-count">{count}</p>}
      <div className="till-tags">
        <span className="till-tag">⏱ {(left / 1000).toFixed(1)}s LEFT</span>
        <span className="till-tag">ONE FINGER ONLY</span>
      </div>
      <div className="till-timer" aria-hidden="true">
        <i className="till-timer-fill" style={{ width: `${Math.max(0, Math.min(100, (left / tune.ms) * 100))}%` }} />
      </div>
      <div className="tap-well" aria-hidden="true">
        <button type="button" className="register-key">TAP</button>
      </div>
      {flights.map((item) => <i key={item.id} className={item.coin ? "fly-cash is-coin" : "fly-cash is-bill"} style={{ left: `${item.x}%`, top: `${item.y}%` }} />)}
      <div className="till-frame">
        <strong className="till-led" data-testid="cash-total">£{taps}</strong>
      </div>
      <p className="till-caption">Every tap counts another note into the till</p>
    </div>
  );
}

export function NumberDash({ seed, difficulty, initialElapsedMs, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [left, setLeft] = useState(NUMBER_MS);
  const [mark, setMark] = useState<"tick" | "cross" | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const correctRef = useRef(0);
  const wrongRef = useRef(0);
  const wait = useRef(0);
  const question = numberQuestion(seed, index, difficulty);

  useEffect(() => {
    const t0 = performance.now() - Math.min(initialElapsedMs, NUMBER_MS);
    const timer = window.setInterval(() => {
      const remain = NUMBER_MS - (performance.now() - t0);
      setLeft(Math.max(0, remain));
      if (remain <= 0) {
        window.clearInterval(timer);
        const right = correctRef.current - wrongRef.current;
        finish({
          native: right,
          text: String(right),
          better: "higher",
          lines: [
            { label: "Right", text: String(correctRef.current) },
            { label: "Wrong", text: String(wrongRef.current) },
            { label: "Final", text: String(right) },
          ],
          points: numberPoints(Math.max(0, right), difficulty),
        });
      }
    }, 200);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(wait.current);
    };
  }, [difficulty, finish, initialElapsedMs]);

  function pick(choice: number) {
    if (mark) return;
    setPicked(choice);
    const ok = choice === question.answer;
    if (ok) {
      correctRef.current += 1;
      setCorrect(correctRef.current);
      sfx("till");
    } else {
      wrongRef.current += 1;
      setWrong(wrongRef.current);
      buzz(30);
    }
    setMark(ok ? "tick" : "cross");
    wait.current = window.setTimeout(() => {
      setMark(null);
      setPicked(null);
      setIndex((value) => value + 1);
    }, 320);
  }

  return (
    <div className="dash">
      <div className="hud">
        <span className="pill" data-testid="rent-timer">⏱ {Math.ceil(left / 1000)}s</span>
        <span className="pill ok" data-testid="rent-right">{correct} RIGHT</span>
        <span className="pill bad" data-testid="rent-wrong">{wrong} WRONG</span>
      </div>
      <div className="timerbar" aria-hidden="true"><i style={{ width: `${Math.max(0, (left / NUMBER_MS) * 100)}%` }} /></div>
      <div className="receipts" data-testid="rent-desk">
        <article className="receipt">
          <p className="r-label">RECEIPT · No 0417</p>
          <p className="r-sum">{question.prompt}</p>
          <p className="r-foot">PARK CITY LETTINGS — THANK YOU</p>
        </article>
        <article className="working">
          <small>WORKING</small>
          <p className="r-q">{picked == null ? "?" : picked}</p>
          <div className="r-lines" aria-hidden="true"><i style={{ width: "82%" }} /><i style={{ width: "58%" }} /><i style={{ width: "70%" }} /></div>
        </article>
      </div>
      <p className="big-sum" data-testid="dash-prompt">{question.prompt}</p>
      {mark ? <p className={mark === "tick" ? "dash-mark tick" : "dash-mark cross"} data-testid="dash-mark">{mark === "tick" ? "✓" : "✗"}</p> : null}
      <div className="answers">
        {question.choices.map((choice) => (
          <button
            key={`${index}-${choice}`}
            type="button"
            className="goldbtn"
            data-testid="dash-choice"
            data-correct={choice === question.answer ? "1" : "0"}
            onClick={() => pick(choice)}
          >
            {choice}
          </button>
        ))}
      </div>
      <p className="sub-line" style={{ marginTop: 14 }}>Work it out, then tap your answer</p>
    </div>
  );
}

/** Money Count plain coins — no values, mixed minted sizes from the C3 mock-up (24–38px). */
const COIN_SIZE = 32; // Money Count coins are plain gold with no values — all the same size.

export function QuickCount({ seed, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const rounds = useRef(moneyLayouts(seed)).current;
  const guesses = useRef<number[]>([]);
  const [round, setRound] = useState(0);
  // No 3/2/1 — the door animation is the transition. One round runs:
  // reveal (door opens, coins shown, keypad locked) → closing (door
  // shuts, keypad still locked) → ask (door shut, keypad unlocked, type
  // the count) → tally (door opens, coins counted one by one) → reset
  // (door shuts again) → reveal for the next round. The vault, LED,
  // status line and keypad are rendered in every phase, so the game
  // stays exactly the same size the whole time.
  const [phase, setPhase] = useState<"reveal" | "closing" | "ask" | "tally" | "reset">("reveal");
  const [typed, setTyped] = useState("");
  const [seen, setSeen] = useState(0);
  const [handed, setHanded] = useState(false);
  const [doorOpen, setDoorOpen] = useState(false);
  const pack = rounds[round] ?? rounds[0];
  const shelves = [16, 34, 52, 70];

  // Door slide timings (see src/styles.css): opening, the wheel spins
  // 0.95s (pipes/pistons retract, lock bolts pull in), then the door
  // slides aside over 0.85s starting at 0.98s, fully open ~1.95s after
  // the unlock starts. Shutting runs the same machinery in reverse:
  // slide shut, wheel spins back, pipes and lock bolts drive home —
  // the keypad only slides in once the whole lock-up has played.
  const DOOR_OPEN_MS = 2000;
  const DOOR_SHUT_MS = 1900;

  // Reveal: open the door, show the coins for the round's light time
  // once the door is fully open, then shut the door again.
  useEffect(() => {
    if (phase !== "reveal" || !pack) return;
    const openTimer = window.setTimeout(() => setDoorOpen(true), 120);
    const shutTimer = window.setTimeout(() => {
      setDoorOpen(false);
      setPhase("closing");
    }, 120 + DOOR_OPEN_MS + pack.lightMs);
    return () => { window.clearTimeout(openTimer); window.clearTimeout(shutTimer); };
  }, [pack, phase, round]);

  // Closing: the door slides shut; the keypad stays locked until it has.
  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(() => setPhase("ask"), DOOR_SHUT_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  // Reset (between rounds): the door shuts, then opens again on the
  // next round's coins.
  useEffect(() => {
    if (phase !== "reset") return;
    const timer = window.setTimeout(() => setPhase("reveal"), DOOR_SHUT_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "tally" || !pack) return;
    setSeen(0);
    const timer = window.setInterval(() => {
      setSeen((value) => {
        if (value >= pack.coins.length) return value;
        return value + 1;
      });
    }, 280);
    return () => window.clearInterval(timer);
  }, [pack, phase]);

  // Drive the vault door: it opens during the reveal and again for the
  // tally. Closing/reset shut it via setDoorOpen(false) where the phase
  // changes (reveal timer / Next button).
  useEffect(() => {
    if (phase === "tally") { setDoorOpen(true); return; }
    return;
  }, [phase]);

  const statusText =
    phase === "reveal" ? "OPEN — COUNT THE COINS"
    : phase === "closing" ? "DOOR SHUTTING…"
    : phase === "ask" ? "DOOR SHUT — ENTER YOUR COUNT"
    : phase === "tally" ? "TALLY — COUNTING THE COINS"
    : "DOOR SHUT — NEXT ROUND";

  function finishGuesses() {
    if (handed) return;
    setHanded(true);
    const all = guesses.current;
    finish({
      native: encodeGuesses(all),
      text: all.join(" "),
      better: "higher",
      lines: all.map((guess, index) => ({ label: `Round ${index + 1}`, text: String(guess) })),
      points: 0,
    });
  }

  function key(digit: string) {
    // The keypad only exists in the ask phase, sliding over the vault
    // once the door has shut.
    if (phase !== "ask") return;
    if (digit === "⌫") {
      setTyped((current) => current.slice(0, -1));
      return;
    }
    setTyped((current) => {
      const next = (current + digit).slice(0, 2);
      const value = Number(next);
      if (next.length === 2 || (next.length === 1 && value >= 2)) window.setTimeout(() => submitValue(value), 80);
      return next;
    });
  }

  function submitValue(value: number) {
    if (guesses.current.length > round) return;
    guesses.current = [...guesses.current, value];
    setSeen(0);
    setPhase("tally");
  }

  if (handed) return <p className="note" data-testid="count-done">Scores locked in.</p>;

  return (
    <div className={`vault-room${doorOpen ? " door-open" : " door-shut"}${phase === "reveal" || phase === "tally" ? " is-lit" : ""}`} data-testid="count-game" data-phase={phase}>
      <div className="hud">
        <span className="pill">ROUND {round + 1} OF 3</span>
        <span className="pill">COUNT THE COINS</span>
      </div>
      <div className="vault-stage" data-testid="count-flash">
        <div className="vault-interior">
          <p className="vault-label">THE VAULT</p>
          {/* Brass rails mounted on the vault wall — one per shelf row. Each
              rail's top edge sits exactly at the bottom of the coins on
              that row (coin centre at shelf%, radius COIN_SIZE/2), so the
              coins rest on the rails instead of floating. Rails render
              before the coins, so the coins paint in front of them. */}
          {shelves.map((row) => (
            <i key={row} className="vault-rail" data-testid="count-rail" style={{ top: `calc(${row}% + ${COIN_SIZE / 2}px)` }} aria-hidden="true" />
          ))}
          {phase === "reveal" || phase === "tally" ? pack?.coins.map((coin, index) => {
            return (
              <b key={index} className={phase === "tally" && index < seen ? "vault-coin is-counted" : "vault-coin"} data-testid="count-coin" style={{ left: `${coin.x}%`, top: `${shelves[coin.shelf] ?? 16}%`, width: COIN_SIZE, height: COIN_SIZE }}>
                {phase === "tally" && index < seen ? index + 1 : ""}
              </b>
            );
          }) : null}
        </div>
        <div className="vault-door" aria-hidden="true">
          {/* The lock lamp lives ON the door, top left, so it slides with
              the door and stays on screen when the door is open. The
              clamps grip the slide tracks above and below the door and
              slide with it too. */}
          <span className="door-lamp" data-testid="door-lamp" />
          <span className="door-clamp top" data-testid="door-clamp" />
          <span className="door-clamp bottom" data-testid="door-clamp" />
          <span className="door-bolt b-tl" /><span className="door-bolt b-tr" /><span className="door-bolt b-bl" /><span className="door-bolt b-br" /><span className="door-bolt b-ml" /><span className="door-bolt b-mr" />
          <span className="door-lockbolt l1" /><span className="door-lockbolt l2" /><span className="door-lockbolt l3" />
          {/* Moving pipes: brass pistons running from the wheel hub out to
              the lock bolts and clamps. They retract as the wheel spins
              open and drive back out as it locks. */}
          <span className="door-pipe pipe-left" data-testid="door-pipe" aria-hidden="true"><i /></span>
          <span className="door-pipe pipe-right" data-testid="door-pipe" aria-hidden="true"><i /></span>
          <span className="door-pipe pipe-up" data-testid="door-pipe" aria-hidden="true"><i /></span>
          <span className="door-pipe pipe-down" data-testid="door-pipe" aria-hidden="true"><i /></span>
          <svg className="vault-wheel" viewBox="0 0 120 120" aria-hidden="true">
            <defs>
              <linearGradient id="vault-brass" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fbe98a" /><stop offset="52%" stopColor="#d9ab2d" /><stop offset="100%" stopColor="#8a6410" />
              </linearGradient>
              <radialGradient id="vault-hub" cx="0.35" cy="0.3" r="0.9">
                <stop offset="0%" stopColor="#fdf0a6" /><stop offset="55%" stopColor="#eec93f" /><stop offset="100%" stopColor="#8a6410" />
              </radialGradient>
            </defs>
            <circle cx="60" cy="60" r="50" fill="none" stroke="url(#vault-brass)" strokeWidth="11" />
            <line x1="60" y1="60" x2="60" y2="14" stroke="url(#vault-brass)" strokeWidth="9" strokeLinecap="round" />
            <line x1="60" y1="60" x2="100" y2="83" stroke="url(#vault-brass)" strokeWidth="9" strokeLinecap="round" />
            <line x1="60" y1="60" x2="20" y2="83" stroke="url(#vault-brass)" strokeWidth="9" strokeLinecap="round" />
            <circle cx="60" cy="14" r="9.5" fill="url(#vault-hub)" stroke="#6d4f0a" strokeWidth="1.5" />
            <circle cx="100" cy="83" r="9.5" fill="url(#vault-hub)" stroke="#6d4f0a" strokeWidth="1.5" />
            <circle cx="20" cy="83" r="9.5" fill="url(#vault-hub)" stroke="#6d4f0a" strokeWidth="1.5" />
            <circle cx="60" cy="60" r="17" fill="url(#vault-hub)" stroke="#6d4f0a" strokeWidth="1.5" />
            <circle cx="60" cy="60" r="5" fill="#5c4303" />
          </svg>
          <p className="door-plaque">PARK CITY VAULT Co.</p>
          <p className="door-sub">EST. 2026 · No. 03</p>
        </div>
        <i className="slide-track top" aria-hidden="true" />
        <i className="slide-track bottom" aria-hidden="true" />
        <span className="frame-bolt f-tl" /><span className="frame-bolt f-tr" /><span className="frame-bolt f-bl" /><span className="frame-bolt f-br" /><span className="frame-bolt f-tc" /><span className="frame-bolt f-bc" />
      </div>
      {/* Just the vault: no keypad taking space underneath, so the door
          keeps its full size. The status rides as a chip over the vault;
          in the ask phase a clean modern keypad panel slides up OVER the
          vault (not full screen), brass-plate readout on top like the
          code-remember game. */}
      {phase !== "ask" ? (
        <p className="vault-status vault-status-chip" data-testid="count-status"><i className={`dot${doorOpen ? " is-green" : ""}`} />{statusText}</p>
      ) : null}
      {phase === "ask" ? (
        <div className="count-keypad-panel" data-testid="count-keypad-panel">
          <p className="vault-status" data-testid="count-status"><i className="dot" />{statusText}</p>
          <p className="count-readout" data-testid="count-typed">{typed || "·"}</p>
          <div className="numpad" data-testid="count-numpad" data-locked="false">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((digit) => (
              <button key={digit} type="button" data-testid={`count-${digit}`} onPointerDown={(event) => { event.preventDefault(); key(digit); }}>{digit}</button>
            ))}
          </div>
        </div>
      ) : null}
      {phase === "tally" && seen >= (pack?.coins.length ?? 0) ? (
        <div className="count-score" data-testid="count-score">
          <p>There were <b>{pack?.coins.length}</b> — you said <b>{guesses.current[round]}</b></p>
          <button type="button" className="primary" data-testid="count-next" onClick={() => { if (round >= 2) finishGuesses(); else { setTyped(""); setSeen(0); setRound(round + 1); setDoorOpen(false); setPhase("reset"); } }}>{round >= 2 ? "Finish" : "Next round"}</button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Change Counter (C4): the Money Count C3 mock-up design, verbatim — four
 * brass rails with denominated gold coins, black LED display, ATM steel
 * keypad. Coins are laid out on the rails; add up the total, enter it on
 * the keypad and press ✓. Three rounds that get harder. Most correct rounds
 * wins; ties go to the lowest total time of the correct rounds.
 */
export function ChangeCounter({ seed, onComplete }: GameProps) {
  const finish = useFinish(onComplete);
  const layouts = useRef(changeLayouts(seed)).current;
  const results = useRef<{ correct: boolean; ms: number; entered: number; total: number }[]>([]);
  const started = useRef(0);
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"count" | "show" | "ask" | "tally">("count");
  const [n, setN] = useState(3);
  const [typed, setTyped] = useState("");
  const [seen, setSeen] = useState(0);
  const [handed, setHanded] = useState(false);
  const layout = layouts[round] ?? layouts[0];

  // 3-2-1 before each round.
  useEffect(() => {
    if (phase !== "count") return;
    setN(3);
    let left = 3;
    const timer = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(timer);
        setPhase("show");
        return;
      }
      setN(left);
    }, 700);
    return () => window.clearInterval(timer);
  }, [phase, round]);

  // Show the coins for the round's show time, then move to the ask phase
  // (the keypad is already on screen — see below — so this is just the
  // "still waiting" state, not the moment the keypad appears). The round
  // timer starts when the coins are on the table, and a typed answer is
  // never wiped by the show → ask transition.
  useEffect(() => {
    if (phase !== "show" || !layout) return;
    started.current = performance.now();
    const timer = window.setTimeout(() => {
      setPhase("ask");
    }, layout.showMs);
    return () => window.clearTimeout(timer);
  }, [layout, phase, round]);

  // Tally: reveal the coins one by one, counting the total up in the LED.
  useEffect(() => {
    if (phase !== "tally" || !layout) return;
    setSeen(0);
    const timer = window.setInterval(() => {
      setSeen((value) => (value >= layout.coins.length ? value : value + 1));
    }, 280);
    return () => window.clearInterval(timer);
  }, [layout, phase]);

  const tallyTotal = layout ? layout.coins.slice(0, seen).reduce((sum, coin) => sum + coin.value, 0) : 0;
  const last = results.current[round];

  function finishRounds(all: { correct: boolean; ms: number; entered: number; total: number }[]) {
    if (handed) return;
    setHanded(true);
    const correctCount = all.filter((item) => item.correct).length;
    const totalCorrectMs = all.filter((item) => item.correct).reduce((sum, item) => sum + item.ms, 0);
    finish({
      native: changeNative(correctCount, totalCorrectMs),
      text: `${correctCount}/3 · ${(totalCorrectMs / 1000).toFixed(2)}s`,
      better: "higher",
      lines: [
        ...all.map((item, index) => ({
          label: `Round ${index + 1}`,
          text: item.correct ? formatPence(item.total) : `You said ${formatPence(item.entered)} · was ${formatPence(item.total)}`,
        })),
        { label: "Correct", text: `${correctCount}/3` },
        { label: "Total time", text: `${(totalCorrectMs / 1000).toFixed(2)}s` },
      ],
      points: clampScore((100 * correctCount) / 3),
    });
  }

  function pressKey(key: string) {
    // The keypad is on screen from the start of the round, and the player
    // can answer as soon as the coins are on the table (show) or while
    // waiting (ask). During the 3/2/1 the coins are still animating in,
    // so keys are ignored until the show phase.
    if ((phase !== "show" && phase !== "ask") || !layout) return;
    if (key === "⌫") {
      setTyped((current) => current.slice(0, -1));
      return;
    }
    if (key === "✓") {
      if (!typed) return;
      const entered = Number(typed);
      const ms = performance.now() - started.current;
      const all = [...results.current, { correct: entered === layout.total, ms, entered, total: layout.total }];
      results.current = all;
      setSeen(0);
      setPhase("tally");
      return;
    }
    // Typed digits are pence: 3, 8, 0 becomes £3.80.
    setTyped((current) => (current + key).slice(0, 4));
  }

  if (handed) return <p className="note" data-testid="change-done">Scores locked in.</p>;

  return (
    <div className="change-counter" data-testid="change-game" data-phase={phase}>
      <div className="hud">
        <span className="pill">ROUND {round + 1} OF 3</span>
        <span className="pill">COUNT THE CHANGE</span>
      </div>
      {phase === "count" ? <p className="big-score">{n}</p> : null}
      <div className="change-table" data-testid="change-table">
        {(layout?.coins ?? []).map((coin, index) => {
          const size = CHANGE_COIN_SIZE[coin.value] ?? 28;
          const coinClass = phase === "count" ? "change-coin is-entering" : phase === "tally" ? "change-coin is-leaving" : "change-coin";
          return (
            <b
              key={index}
              className={coinClass}
              data-testid="change-coin"
              data-value={coin.value}
              style={{
                left: `${coin.x}%`,
                top: `${coin.y}%`,
                width: `${size}px`,
                height: `${size}px`,
                fontSize: `${Math.max(10, Math.round(size * 0.32))}px`,
                animationDelay: `${phase === "count" ? index * 160 : phase === "tally" ? index * 80 : 0}ms`,
              }}
            >
              {CHANGE_LABELS[coin.value] ?? `${coin.value}p`}
            </b>
          );
        })}
      </div>
      {/* The keypad is on screen from the start of the round — during the
          3/2/1 and while the coins are on the table — not appearing later
          in a separate ask phase. Change Counter is a table and a keypad
          (no door), unlike Money Count where the keypad comes up after
          the door shuts. */}
      {phase === "count" || phase === "show" || phase === "ask" ? (
        <>
          <div className="key-display" data-testid="change-typed">{typed ? formatPence(Number(typed)) : formatPence(null)}</div>
          <div className="numpad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓"].map((key) => (
              <button key={key} type="button" className={key === "✓" ? "gold" : undefined} data-testid={`change-key-${key}`} onPointerDown={(event) => { event.preventDefault(); pressKey(key); }}>
                {key}
              </button>
            ))}
          </div>
          <p className="sub-line">Add them up, then press ✓</p>
        </>
      ) : null}
      {phase === "tally" && layout ? (
        <>
          <div className="key-display" data-testid="change-tally">{formatPence(tallyTotal)}</div>
          {seen >= layout.coins.length ? (
            <>
              <p className="change-result" data-testid="change-result">
                {last?.correct ? "Correct!" : `The total was ${formatPence(layout.total)}`}
              </p>
              <button
                type="button"
                className="primary"
                data-testid="change-next"
                onClick={() => {
                  if (round >= 2) finishRounds(results.current);
                  else {
                    setTyped("");
                    setSeen(0);
                    setRound(round + 1);
                    setPhase("count");
                  }
                }}
              >
                Next
              </button>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
