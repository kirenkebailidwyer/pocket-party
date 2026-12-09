import { useEffect, useRef, useState } from "react";
import { click } from "../feedback.ts";
import { clampScore, mulberry32 } from "../shared/party.ts";
import type { GameProps } from "./types.ts";

const NOTES = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319];
const LIGHTS = ["#e03131", "#f5c400", "#2eaf4a", "#1a73e8", "#8e44d6", "#ef7a12", "#0e9e98", "#e84380", "#f4f1f6", "#b06a32"];
const DIRS = ["up", "down", "left", "right"] as const;
type Dir = (typeof DIRS)[number];

function useDone(onComplete: GameProps["onComplete"]) {
  const ref = useRef(onComplete);
  ref.current = onComplete;
  return ref;
}

export function NumberPrompt({ seed, onComplete }: GameProps) {
  const done = useDone(onComplete);
  const codes = useRef(vaultCodes(seed)).current;
  const results = useRef<{ correct: boolean; ms: number }[]>([]);
  const started = useRef(0);
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"show" | "fly" | "enter">("show");
  const [typed, setTyped] = useState("");
  const [jumble, setJumble] = useState("");
  const showMs = [1500, 1200, 900][round] ?? 900;

  useEffect(() => {
    if (phase === "show") {
      const timer = window.setTimeout(() => setPhase("fly"), showMs);
      return () => window.clearTimeout(timer);
    }
    if (phase === "fly") {
      const timer = window.setTimeout(() => {
        started.current = performance.now();
        setTyped("");
        setPhase("enter");
      }, 1200);
      return () => window.clearTimeout(timer);
    }
    return;
  }, [phase, round, showMs]);

  // While the code is hidden, the plate jumbles: the digits flicker through
  // random values so the real code is never readable. The jumble is never
  // allowed to land on the real code, even by chance.
  useEffect(() => {
    if (phase !== "fly") return;
    const code = codes[round] ?? "0000";
    const tick = () => {
      let next = "";
      for (let i = 0; i < 4; i++) next += String(Math.floor(Math.random() * 10));
      if (next === code) next = `${next.slice(0, 3)}${(Number(next[3]) + 1) % 10}`;
      setJumble(next);
    };
    tick();
    const timer = window.setInterval(tick, 90);
    return () => window.clearInterval(timer);
  }, [phase, round, codes]);

  function finish(all: { correct: boolean; ms: number }[]) {
    const correctCount = all.filter((item) => item.correct).length;
    const totalCorrectMs = all.filter((item) => item.correct).reduce((sum, item) => sum + item.ms, 0);
    done.current({
      // Most codes correct wins; ties go to the lowest total time of the
      // correct rounds. Wrong rounds add nothing. Same count-first encoding
      // as Code Buster (count dominates, time breaks ties).
      native: correctCount * 1_000_000 + Math.max(0, 180000 - Math.round(totalCorrectMs)),
      text: `${correctCount}/3 · ${(totalCorrectMs / 1000).toFixed(2)}s`,
      better: "higher",
      lines: [
        ...all.map((item, index) => ({ label: `Round ${index + 1}`, text: item.correct ? `${(item.ms / 1000).toFixed(2)}s` : "Wrong" })),
        { label: "Correct", text: `${correctCount}/3` },
        { label: "Total time", text: `${(totalCorrectMs / 1000).toFixed(2)}s` },
      ],
      points: clampScore((100 * correctCount) / 3),
    });
  }

  function pressKey(key: string) {
    if (phase !== "enter") return;
    const next = key === "⌫" ? typed.slice(0, -1) : `${typed}${key}`.slice(0, 4);
    setTyped(next);
    if (key !== "⌫" && next.length === 4) {
      const ms = performance.now() - started.current;
      const all = [...results.current, { correct: next === codes[round], ms }];
      results.current = all;
      if (round >= 2) finish(all);
      else {
        setRound(round + 1);
        setPhase("show");
      }
    }
  }

  return (
    <div className="vault-prompt" data-testid="number-prompt">
      <p>Round {round + 1} of 3</p>
      {phase === "show" ? <p className="brass-plate" data-testid="vault-code">{codes[round]}</p> : <p className="brass-plate" data-testid={phase === "fly" ? "code-distract" : undefined}>{phase === "enter" ? typed || "····" : jumble || "····"}</p>}
      {phase === "enter" ? (
        <div className="numpad">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((key) => (
            <button key={key} type="button" data-testid={`key-${key}`} onPointerDown={(event) => { event.preventDefault(); pressKey(key); }}>{key}</button>
          ))}
        </div>
      ) : <p>Remember the code</p>}
    </div>
  );
}

export function PatternTap({ seed, onComplete }: GameProps) {
  const done = useDone(onComplete);
  const patterns = useRef(lightPatterns(seed)).current;
  const [round, setRound] = useState(0);
  const [lit, setLit] = useState(-1);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [flash, setFlash] = useState(-1);
  const flashTimer = useRef(0);
  const times = useRef<number[]>([]);
  const started = useRef(0);
  const pattern = patterns[round] ?? [];

  useEffect(() => {
    let timer = 0;
    let i = 0;
    setPlaying(true);
    setStep(0);
    setFlash(-1);
    const show = () => {
      if (i >= pattern.length) {
        setLit(-1);
        setPlaying(false);
        started.current = performance.now();
        return;
      }
      setLit(pattern[i] ?? -1);
      click(NOTES[pattern[i] ?? 0] ?? 660);
      timer = window.setTimeout(() => {
        setLit(-1);
        i += 1;
        timer = window.setTimeout(show, 180);
      }, 420);
    };
    timer = window.setTimeout(show, 400);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(flashTimer.current);
    };
  }, [pattern, round]);

  function finish(all: number[]) {
    const doneCount = all.filter((time) => time < 60000).length;
    const total = all.reduce((sum, time) => sum + time, 0);
    done.current({
      native: doneCount * 1_000_000 + Math.max(0, 180000 - Math.round(total)),
      text: `${doneCount}/3`,
      better: "higher",
      lines: [{ label: "Patterns", text: `${doneCount}/3` }],
      points: clampScore((100 * doneCount) / 3),
    });
  }

  function tap(index: number) {
    if (playing) return;
    click(NOTES[index] ?? 660);
    // A tap flashes its light briefly, then it goes dark again. Tapped
    // lights do not stay lit — "Repeat n/N" is the progress marker.
    window.clearTimeout(flashTimer.current);
    setFlash(index);
    flashTimer.current = window.setTimeout(() => setFlash(-1), 200);
    if (pattern[step] !== index) {
      const all = [...times.current, 60000];
      times.current = all;
      if (round >= 2) finish(all);
      else setRound(round + 1);
      return;
    }
    const next = step + 1;
    if (next >= pattern.length) {
      const all = [...times.current, performance.now() - started.current];
      times.current = all;
      if (round >= 2) finish(all);
      else setRound(round + 1);
      return;
    }
    setStep(next);
  }

  return (
    <div className="vault-door" data-testid="pattern-tap">
      <p>{playing ? "Watch" : `Repeat ${step + 1}/${pattern.length}`}</p>
      <div className="vault-ring">
        {NOTES.map((note, index) => (
          <button
            key={note}
            type="button"
            className={lit === index ? "vault-light is-on" : "vault-light"}
            style={{ transform: `rotate(${index * 36}deg) translateY(-108px)`, background: (playing ? lit === index : flash === index) ? LIGHTS[index] : undefined, boxShadow: !playing && flash === index ? `0 0 16px ${LIGHTS[index]}` : undefined }}
            data-testid="vault-light"
            onPointerDown={(event) => { event.preventDefault(); tap(index); }}
          />
        ))}
      </div>
    </div>
  );
}

export function TimeHold({ seed, onComplete }: GameProps) {
  const done = useDone(onComplete);
  const targets = useRef(holdTargets(seed)).current;
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"glow" | "hold">("glow");
  const downAt = useRef(0);
  const diffs = useRef<number[]>([]);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    if (phase !== "glow") return;
    const timer = window.setTimeout(() => setPhase("hold"), targets[round] ?? 2500);
    return () => window.clearTimeout(timer);
  }, [phase, round, targets]);

  function finish(all: number[]) {
    const average = all.reduce((sum, time) => sum + time, 0) / all.length;
    done.current({
      // Keep the unrounded average so that, if two players tie, the
      // fastest true time wins instead of both winning on a rounded tie.
      native: average,
      text: `${(average / 1000).toFixed(2)}s off`,
      better: "lower",
      lines: [
        ...all.map((time, index) => ({ label: `Round ${index + 1}`, text: `${(time / 1000).toFixed(2)}s` })),
        { label: "Average", text: `${(average / 1000).toFixed(2)}s` },
      ],
      points: clampScore(100 - average / 40),
    });
  }

  function release() {
    if (phase !== "hold" || !downAt.current) return;
    const held = performance.now() - downAt.current;
    downAt.current = 0;
    setHolding(false);
    const all = [...diffs.current, Math.abs(held - (targets[round] ?? 0))];
    diffs.current = all;
    if (round >= 2) finish(all);
    else {
      setRound(round + 1);
      setPhase("glow");
    }
  }

  return (
    <div className="time-hold" data-testid="time-hold">
      <p>Round {round + 1} of 3</p>
      <div className="hold-wrap">
        {phase === "glow" ? (
          <svg className="hold-sweep" viewBox="0 0 260 260" aria-hidden="true">
            <circle className="hold-track" cx="130" cy="130" r="126" />
            <circle className="hold-arc" cx="130" cy="130" r="126" style={{ animationDuration: `${targets[round] ?? 2500}ms` }} />
          </svg>
        ) : null}
        <button
          type="button"
          className={phase === "glow" || holding ? "hold-orb is-on" : "hold-orb"}
          data-testid="hold-button"
        onPointerDown={(event) => {
          if (phase !== "hold") return;
          event.preventDefault();
          downAt.current = performance.now();
          setHolding(true);
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        {phase === "glow" ? "Watch" : "Hold"}
        </button>
      </div>
    </div>
  );
}

export function DirectionSwipe({ seed, onComplete }: GameProps) {
  const done = useDone(onComplete);
  const rounds = useRef(swipeRounds(seed)).current;
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"show" | "go" | "mark">("show");
  const [showAt, setShowAt] = useState(0);
  const [at, setAt] = useState(0);
  const [marks, setMarks] = useState<boolean[]>([]);
  const marksRef = useRef<boolean[]>([]);
  const correct = useRef(0);
  const started = useRef(performance.now());
  const origin = useRef<{ x: number; y: number } | null>(null);
  const sequence = rounds[round] ?? [];

  useEffect(() => {
    if (phase !== "show") return;
    setShowAt(0);
    let i = 0;
    const timer = window.setInterval(() => {
      i += 1;
      if (i >= sequence.length) {
        window.clearInterval(timer);
        setPhase("go");
        setAt(0);
        return;
      }
      setShowAt(i);
    }, 700);
    return () => window.clearInterval(timer);
  }, [phase, round, sequence.length]);

  function finish() {
    const elapsed = performance.now() - started.current;
    const hits = correct.current;
    done.current({
      native: hits * 1000 + Math.max(0, Math.round(20000 - elapsed)),
      text: `${hits} swipes`,
      better: "higher",
      lines: [
        { label: "Swipes", text: String(hits) },
        { label: "Time", text: `${(elapsed / 1000).toFixed(1)}s` },
      ],
      points: clampScore((100 * hits) / 18),
    });
  }

  function take(dir: Dir) {
    if (phase !== "go") return;
    const ok = sequence[at] === dir;
    if (ok) correct.current += 1;
    const nextMarks = [...marksRef.current, ok];
    marksRef.current = nextMarks;
    const next = at + 1;
    if (next >= sequence.length) {
      setMarks(nextMarks);
      setPhase("mark");
      window.setTimeout(() => {
        if (round >= 2) finish();
        else {
          setRound(round + 1);
          marksRef.current = [];
          setMarks([]);
          setPhase("show");
          setAt(0);
        }
      }, 1600);
      return;
    }
    setMarks(nextMarks);
    setAt(next);
  }

  return (
    <div
      className="safe-door"
      data-testid="direction-swipe"
      onPointerDown={(event) => { origin.current = { x: event.clientX, y: event.clientY }; }}
      onPointerUp={(event) => {
        const from = origin.current;
        origin.current = null;
        if (!from) return;
        const dx = event.clientX - from.x;
        const dy = event.clientY - from.y;
        if (Math.hypot(dx, dy) < 24) return;
        take(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
      }}
    >
      <p>{phase === "show" ? "Watch" : phase === "go" ? "Go" : "Your swipes"}</p>
      {phase === "show" ? <strong className="arrow" data-testid="swipe-arrow">{arrow(sequence[showAt])}</strong> : null}
      {phase === "mark" ? (
        <div className="swipe-marks" data-testid="swipe-marks">
          {sequence.map((dir, index) => <span key={index} className={marks[index] ? "is-right" : "is-wrong"}>{arrow(dir)}</span>)}
        </div>
      ) : null}
    </div>
  );
}

export function MemoryGrid({ seed, onComplete }: GameProps) {
  const done = useDone(onComplete);
  const rounds = useRef(gridRounds(seed)).current;
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<"show" | "tap">("show");
  const [picked, setPicked] = useState<number[]>([]);
  const scores = useRef<{ acc: number; ds: number }[]>([]);
  const asked = useRef(0);
  const pack = rounds[round] ?? rounds[0];
  const size = pack?.size ?? 3;

  useEffect(() => {
    if (phase !== "show") return;
    const timer = window.setTimeout(() => {
      asked.current = performance.now();
      setPhase("tap");
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [phase, round]);

  function finish(all: { acc: number; ds: number }[]) {
    const average = Math.round(all.reduce((sum, value) => sum + value.acc, 0) / all.length);
    done.current({
      native: average,
      text: all.map((value) => `${value.acc}/${value.ds}`).join(" "),
      better: "higher",
      lines: all.map((value, index) => ({ label: `Round ${index + 1}`, text: `${value.acc}%` })),
      points: clampScore(average),
    });
  }

  function lock() {
    const gold = new Set(pack?.bars ?? []);
    const chosen = new Set(picked);
    const hits = [...gold].filter((cell) => chosen.has(cell)).length;
    const misses = [...chosen].filter((cell) => !gold.has(cell)).length;
    const score = gold.size ? Math.max(0, ((hits - misses) / gold.size) * 100) : 0;
    const all = [...scores.current, { acc: Math.round(score), ds: Math.min(999, Math.round((performance.now() - asked.current) / 100)) }];
    scores.current = all;
    if (round >= 2) finish(all);
    else {
      setRound(round + 1);
      setPicked([]);
      setPhase("show");
    }
  }

  return (
    <div className="mem-grid" data-testid="memory-grid">
      <p>Round {round + 1} of 3</p>
      <div className="grid-pad" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
        {Array.from({ length: size * size }, (_, index) => {
          const gold = pack?.bars.includes(index);
          const on = phase === "show" ? gold : picked.includes(index);
          return (
            <button
              key={index}
              type="button"
              className={on ? "bar is-gold" : "bar"}
              data-testid="grid-cell"
              onPointerDown={(event) => {
                event.preventDefault();
                if (phase !== "tap") return;
                setPicked((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index]);
              }}
            />
          );
        })}
      </div>
      {phase === "tap" ? <button type="button" className="primary" data-testid="grid-lock" onClick={lock}>Lock in</button> : <p>Remember the bars</p>}
    </div>
  );
}

function vaultCodes(seed: number): string[] {
  const rand = mulberry32(seed || 1);
  return [0, 1, 2].map(() => String(1000 + Math.floor(rand() * 9000)));
}

function lightPatterns(seed: number): number[][] {
  const rand = mulberry32(seed || 1);
  return [3, 5, 7].map((length) => Array.from({ length }, () => Math.floor(rand() * 10)));
}

function holdTargets(seed: number): number[] {
  const rand = mulberry32(seed || 1);
  return [0, 1, 2].map(() => 2200 + Math.floor(rand() * 2800));
}

function swipeRounds(seed: number): Dir[][] {
  const rand = mulberry32(seed || 1);
  return [4, 6, 8].map((length) => Array.from({ length }, () => DIRS[Math.floor(rand() * DIRS.length)] ?? "up"));
}

function gridRounds(seed: number): { size: number; bars: number[] }[] {
  const rand = mulberry32(seed || 1);
  return [
    { size: 3, count: 4 },
    { size: 4, count: 6 },
    { size: 5, count: 10 },
  ].map(({ size, count }) => {
    const cells = Array.from({ length: size * size }, (_, index) => index);
    const bars: number[] = [];
    while (bars.length < count && cells.length) {
      const index = Math.floor(rand() * cells.length);
      const cell = cells.splice(index, 1)[0];
      if (cell != null) bars.push(cell);
    }
    return { size, bars };
  });
}

function arrow(dir: Dir | undefined): string {
  if (dir === "up") return "↑";
  if (dir === "down") return "↓";
  if (dir === "left") return "←";
  if (dir === "right") return "→";
  return "•";
}
