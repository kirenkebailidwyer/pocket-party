import { useEffect, useRef, useState } from "react";
import { buzz, click, isMuted } from "../feedback.ts";
import { averageScore, drawDelays, formatSeconds, reactionBounds, roundDuration, scoreReaction } from "../shared/party.ts";
import type { GameProps } from "./types.ts";

type Mode = "wait" | "go" | "early" | "hit";

export function QuickDraw({ seed, difficulty, initialElapsedMs, onComplete }: GameProps) {
  const padRef = useRef<HTMLButtonElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const [round, setRound] = useState(1);
  const [mode, setMode] = useState<Mode>("wait");
  const [detail, setDetail] = useState("Wait");
  const [best, setBest] = useState("0.000s");
  const [minBest, setMinBest] = useState<string | null>(null);

  useEffect(() => {
    const pad = padRef.current;
    if (!pad) return;
    let dead = false;
    let done = false;
    let index = 0;
    let goAt = 0;
    let timer = 0;
    const scores: number[] = [];
    const times: number[] = [];
    const penalty = reactionBounds(difficulty).slowest + 400;
    const delays = drawDelays(seed, difficulty);
    delays[0] = Math.max(250, delays[0] - Math.max(0, initialElapsedMs));
    const modeRef = { current: "wait" as Mode };
    const started = performance.now() - Math.max(0, initialElapsedMs);

    const finish = () => {
      if (done || dead) return;
      done = true;
      window.clearTimeout(timer);
      const used = times.filter((time) => Number.isFinite(time));
      const average = used.length ? used.reduce((sum, time) => sum + time, 0) / used.length : penalty;
      onCompleteRef.current({
        // Keep the unrounded average so that, if two players tie, the
        // fastest true time wins instead of both winning on a rounded tie.
        native: average,
        text: formatSeconds(average, 3),
        better: "lower",
        lines: [
          ...[0, 1, 2].map((index) => ({
            label: `Try ${index + 1}`,
            text: times[index] === penalty ? `Early · ${formatSeconds(penalty, 3)}` : formatSeconds(times[index] ?? penalty, 3),
          })),
          { label: "Average", text: formatSeconds(average, 3) },
        ],
        points: averageScore(scores),
      });
    };

    const show = (next: Mode, text: string) => {
      modeRef.current = next;
      setMode(next);
      setDetail(text);
    };

    const arm = () => {
      if (dead || done) return;
      if (index >= 3) {
        finish();
        return;
      }
      setRound(index + 1);
      show("wait", "Wait");
      timer = window.setTimeout(() => {
        if (dead || done) return;
        goAt = performance.now();
        show("go", "DRAW");
        click();
        timer = window.setTimeout(() => {
          if (modeRef.current !== "go" || dead || done) return;
          const ms = performance.now() - goAt;
          scores[index] = scoreReaction(ms, false, difficulty);
          times[index] = ms;
          index += 1;
          setBest(formatSeconds(times.reduce((sum, time) => sum + time, 0) / times.length, 3));
          setMinBest((prev) => (prev === null || ms < parseFloat(prev) ? formatSeconds(ms, 3) : prev));
          show("hit", formatSeconds(ms, 3));
          timer = window.setTimeout(arm, 600);
        }, 1200);
      }, delays[index] ?? 1500);
    };

    const onDown = (event: PointerEvent) => {
      event.preventDefault();
      if (dead || done) return;
      if (modeRef.current === "wait") {
        window.clearTimeout(timer);
        scores[index] = 0;
        times[index] = penalty;
        index += 1;
        setBest(formatSeconds(times.reduce((sum, time) => sum + time, 0) / times.length, 3));
        show("early", "Early");
        buzz(24);
        click(180);
        timer = window.setTimeout(arm, 650);
      } else if (modeRef.current === "go") {
        window.clearTimeout(timer);
        const ms = performance.now() - goAt;
        scores[index] = scoreReaction(ms, false, difficulty);
        times[index] = ms;
        index += 1;
        setBest(formatSeconds(times.reduce((sum, time) => sum + time, 0) / times.length, 3));
        setMinBest((prev) => (prev === null || ms < parseFloat(prev) ? formatSeconds(ms, 3) : prev));
        show("hit", formatSeconds(ms, 3));
        buzz(12);
        click();
        timer = window.setTimeout(arm, 650);
      }
    };

    pad.addEventListener("pointerdown", onDown);
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      onDown(new PointerEvent("pointerdown"));
    };
    window.addEventListener("keydown", onKey);
    arm();
    const cap = window.setTimeout(finish, Math.max(800, roundDuration("draw", difficulty) - (performance.now() - started)));

    return () => {
      dead = true;
      window.clearTimeout(timer);
      window.clearTimeout(cap);
      pad.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [difficulty, seed, initialElapsedMs]);

  useEffect(() => {
    if (mode !== "go") return;
    return startAlarm();
  }, [mode]);

  const status = mode === "wait" ? "· · · Wait for it · · ·" : mode === "go" ? "· · · Tap now · · ·" : mode === "early" ? "Early — foul" : detail;
  return (
    <div className="alarm-screen">
      <div className="alarm-hazard" aria-hidden="true" />
      <div className="hud">
        <span className="pill">TRY {round} / 3</span>
        <span className="pill">BEST {minBest ?? "—"}</span>
      </div>
      <p className={`alarm-clock${mode === "go" ? " is-go" : mode === "early" ? " is-early" : mode === "hit" ? " is-hit" : ""}`} data-testid="alarm-clock">
        AVG REACTION&nbsp;&nbsp;{best}
      </p>
      <p className={`alarm-status${mode === "go" ? " is-go" : mode === "early" ? " is-early" : mode === "hit" ? " is-hit" : ""}`} data-testid="alarm-status">
        {status}
      </p>
      <div className="alarm-bezel">
        <button type="button" className={mode === "go" ? "alarm-button is-hot" : "alarm-button"} data-testid="draw-pad" data-state={mode} ref={padRef}>
          ALARM
        </button>
      </div>
      <div className="alarm-dots" aria-hidden="true">
        {[0, 1, 2].map((i) => (<span key={i} className={i < round ? "alarm-dot on" : "alarm-dot"} />))}
      </div>
      <p className="alarm-foot">Tap the button the instant the alarm sounds</p>
      <div className="alarm-hazard" aria-hidden="true" />
    </div>
  );
}

function startAlarm(): () => void {
  if (isMuted()) return () => undefined;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => undefined;
  const ctx = new AudioCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(520, ctx.currentTime);
  gain.gain.setValueAtTime(0.04, ctx.currentTime);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  let high = false;
  const timer = window.setInterval(() => {
    high = !high;
    osc.frequency.setValueAtTime(high ? 880 : 440, ctx.currentTime);
  }, 180);
  return () => {
    window.clearInterval(timer);
    osc.stop();
    void ctx.close();
  };
}
