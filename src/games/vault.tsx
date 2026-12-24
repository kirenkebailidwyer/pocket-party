import { useEffect, useRef, useState } from "react";
import { click } from "../feedback.ts";
import { clampScore, mulberry32 } from "../shared/party.ts";
import type { GameProps } from "./types.ts";

const NOTES = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319];
const LIGHTS = ["#e03131", "#f5c400", "#2eaf4a", "#1a73e8", "#8e44d6", "#ef7a12", "#0e9e98", "#e84380", "#f4f1f6", "#b06a32"];
// Each light keeps its own colour, lit in the mock-up's radial style
// (pale highlight top-left, colour at 55%, deep shade at the bottom).
const LIGHTS_HI = ["#ff9d94", "#fdf0a6", "#8ff5a8", "#8db8f5", "#c79bf2", "#ffc27d", "#7de8e0", "#ffb0cc", "#ffffff", "#e8b07d"];
const LIGHTS_DEEP = ["#8f130d", "#a87e14", "#0e6e28", "#0d3f8f", "#4d1a80", "#8f4a08", "#055e5a", "#8f1f4d", "#8f8a96", "#5e3a18"];
// The mock-up's dial centres (viewBox 0 0 300 300), scaled to the 308px dial.
const TUMBLER_CENTRES: Array<[number, number]> = [
  [150, 38], [216, 59], [257, 115], [257, 185], [216, 241],
  [150, 262], [84, 241], [43, 185], [43, 115], [84, 59],
];
const DIAL_SCALE = 308 / 300;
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
      <div className="hud">
        <span className="pill">ROUND {round + 1} OF 3</span>
      </div>
      <div className="brass-plate">
        <i className="rivet tl" aria-hidden="true" />
        <i className="rivet tr" aria-hidden="true" />
        <i className="rivet bl" aria-hidden="true" />
        <i className="rivet br" aria-hidden="true" />
        <p className="p-brand">PARK CITY VAULT Co.</p>
        {phase === "show" ? (
          <p className="p-code" data-testid="vault-code">{codes[round]}</p>
        ) : (
          <p className="p-code" data-testid={phase === "fly" ? "code-distract" : undefined}>{phase === "enter" ? "····" : jumble || "····"}</p>
        )}
      </div>
      {phase === "enter" ? (
        <>
          <div className="key-display" aria-hidden="true">{typed.padEnd(4, "•").split("").join(" ")}</div>
          <div className="numpad">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((key) => (
              <button key={key} type="button" data-testid={`key-${key}`} onPointerDown={(event) => { event.preventDefault(); pressKey(key); }}>{key}</button>
            ))}
          </div>
        </>
      ) : (
        <p className="sub-line" style={{ fontSize: 16, color: "#fdf6df", fontWeight: 700 }}>Remember the code</p>
      )}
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
  const [shown, setShown] = useState(0);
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
    setShown(0);
    const show = () => {
      if (i >= pattern.length) {
        setLit(-1);
        setPlaying(false);
        started.current = performance.now();
        return;
      }
      setLit(pattern[i] ?? -1);
      setShown(i + 1);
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

  // Progress through the pattern: lights shown while watching, taps made
  // while repeating. The mock-up shows this as "SEQUENCE 3 / 5" + step pips.
  const progress = playing ? shown : step;
  const litIndex = playing ? lit : flash;
  return (
    <div className="vault-door" data-testid="pattern-tap">
      <div className="hud">
        <span className="pill" data-testid="pattern-status">{playing ? "Watch the dial" : `Repeat ${step + 1}/${pattern.length}`}</span>
        <span className="pill">SEQUENCE {progress} / {pattern.length}</span>
      </div>
      <div className="dial-wrap">
        <div className="code-dial">
          <svg viewBox="0 0 300 300" aria-hidden="true">
            <defs>
              <radialGradient id="tumblerOff" cx="38%" cy="30%" r="75%">
                <stop offset="0%" stopColor="#4b5563" />
                <stop offset="100%" stopColor="#232a35" />
              </radialGradient>
              <radialGradient id="tumblerLit" cx="35%" cy="30%" r="75%">
                <stop offset="0%" stopColor="#fdf0a6" />
                <stop offset="55%" stopColor="#eec93f" />
                <stop offset="100%" stopColor="#a87e14" />
              </radialGradient>
            </defs>
            <circle cx="150" cy="150" r="118" fill="none" stroke="#79828f" strokeWidth="9" />
            <circle cx="150" cy="150" r="118" fill="none" stroke="#2a313c" strokeWidth="2.5" strokeDasharray="3 7" />
            {litIndex >= 0 ? (
              <circle cx={TUMBLER_CENTRES[litIndex]?.[0]} cy={TUMBLER_CENTRES[litIndex]?.[1]} r="33" fill="none" stroke="#f3d97b" strokeWidth="2" opacity="0.65" />
            ) : null}
            <circle cx="150" cy="150" r="40" fill="#1b222d" stroke="#77683f" strokeWidth="5" />
            <line x1="150" y1="150" x2="150" y2="120" stroke="#c9a227" strokeWidth="6" strokeLinecap="round" />
            <line x1="150" y1="150" x2="176" y2="165" stroke="#c9a227" strokeWidth="6" strokeLinecap="round" />
            <line x1="150" y1="150" x2="124" y2="165" stroke="#c9a227" strokeWidth="6" strokeLinecap="round" />
            <circle cx="150" cy="150" r="9" fill="url(#tumblerLit)" stroke="#8a6410" strokeWidth="2" />
          </svg>
          {NOTES.map((note, index) => {
            const cx = (TUMBLER_CENTRES[index]?.[0] ?? 150) * DIAL_SCALE;
            const cy = (TUMBLER_CENTRES[index]?.[1] ?? 150) * DIAL_SCALE;
            const isLit = playing ? lit === index : flash === index;
            return (
              <button
                key={note}
                type="button"
                className={lit === index ? "vault-light is-on" : "vault-light"}
                style={{ left: cx - 25, top: cy - 25, background: isLit ? `radial-gradient(circle at 35% 30%, ${LIGHTS_HI[index]}, ${LIGHTS[index]} 55%, ${LIGHTS_DEEP[index]})` : undefined, boxShadow: !playing && flash === index ? `0 0 16px ${LIGHTS[index]}` : undefined }}
                data-testid="vault-light"
                onPointerDown={(event) => { event.preventDefault(); tap(index); }}
              />
            );
          })}
        </div>
      </div>
      <div className="step-pips" aria-hidden="true">
        {pattern.map((_, i) => (<span key={i} className={i < progress ? "step-pip on" : "step-pip"} />))}
      </div>
      <p className="sub-line">Watch the tumblers light, then repeat the sequence</p>
    </div>
  );
}

export function TimeHold({ seed, onComplete }: GameProps) {
  const done = useDone(onComplete);
  const targets = useRef(holdTargets(seed)).current;
  const [round, setRound] = useState(0);
  // Order (Kiren): rules announcement at the bottom first, then the coin
  // appears with Watch and a 3-2-1, then the glow starts. 3-2-1 before
  // every round; the rules intro only before round 1.
  const [phase, setPhase] = useState<"intro" | "count" | "glow" | "hold">("intro");
  const [count, setCount] = useState(3);
  const downAt = useRef(0);
  const diffs = useRef<number[]>([]);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    if (phase === "intro") {
      const timer = window.setTimeout(() => { setCount(3); setPhase("count"); }, 1600);
      return () => window.clearTimeout(timer);
    }
    if (phase === "count") {
      if (count <= 0) { setPhase("glow"); return; }
      const timer = window.setTimeout(() => setCount(count - 1), 700);
      return () => window.clearTimeout(timer);
    }
    if (phase !== "glow") return;
    const timer = window.setTimeout(() => setPhase("hold"), targets[round] ?? 2500);
    return () => window.clearTimeout(timer);
  }, [phase, round, targets, count]);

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
      setCount(3);
      setPhase("count");
    }
  }

  return (
    <div className="time-hold" data-testid="time-hold">
      <div className="hud">
        <span className="pill">ROUND {round + 1} OF 3</span>
      </div>
      <div className="hold-wrap" data-phase={phase}>
        {phase === "glow" ? (
          <svg className="hold-sweep" viewBox="0 0 284 284" aria-hidden="true">
            <circle className="hold-track" cx="142" cy="142" r="136" />
            <circle className="hold-arc" cx="142" cy="142" r="136" style={{ animationDuration: `${targets[round] ?? 2500}ms` }} />
          </svg>
        ) : null}
        {phase === "intro" ? null : (
        <div className="coin-medal">
          <button
            type="button"
            className={phase === "glow" || holding ? "coin-face is-on" : "coin-face"}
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
            <span className="cf-pound">£</span>
            <span className="cf-word">{phase === "count" ? String(count) : phase === "glow" ? "Watch" : "Hold"}</span>
            <span className="cf-sub">PRESS &amp; HOLD</span>
          </button>
        </div>
        )}
      </div>
      <p className="sub-line hold-rules" data-testid="hold-rules">Hold the coin for exactly <b style={{ color: "var(--bk-gold-pale)" }}>as long as it glowed</b> — no clock to help you</p>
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
      <div className="hud">
        <span className="pill">ROUND {round + 1} OF 3</span>
        <span className="pill">{pack?.bars.length ?? 0} BARS LIT</span>
      </div>
      <div className="ingot-tray">
        <div className={`ingot-grid size-${size}`} style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}>
          {Array.from({ length: size * size }, (_, index) => {
            const gold = pack?.bars.includes(index);
            const on = phase === "show" ? gold : picked.includes(index);
            return (
              <button
                key={index}
                type="button"
                className={phase === "show" ? (on ? "ingot lit" : "ingot") : (on ? "ingot sel" : "ingot")}
                data-testid="grid-cell"
                onPointerDown={(event) => {
                  event.preventDefault();
                  if (phase !== "tap") return;
                  setPicked((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index]);
                }}
              >
                Au
              </button>
            );
          })}
        </div>
      </div>
      {phase === "tap" ? (
        <button type="button" className="goldbtn" data-testid="grid-lock" onClick={lock} style={{ minWidth: 180, minHeight: 52, fontSize: 18 }}>Lock in</button>
      ) : (
        <>
          <p className="sub-line" style={{ fontSize: 16, color: "#fdf6df", fontWeight: 700 }}>Remember the bars</p>
          <p className="sub-line">The lit bars go dark — tap the ones that shone</p>
        </>
      )}
      <div className="hud" style={{ marginTop: "auto" }}>
        <span className="pill">ROUND {round + 1} · {phase === "show" ? "WATCHING" : "YOUR PICK"}</span>
      </div>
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
