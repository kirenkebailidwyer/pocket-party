import { useEffect, useRef, useState } from "react";
import { buzz } from "../feedback.ts";
import { fromPoints, scoreShake, shakeMs } from "../shared/party.ts";
import type { GameProps } from "./types.ts";

export function ShakeOff({ difficulty, initialElapsedMs, sample, live, onComplete }: GameProps) {
  const padRef = useRef<HTMLButtonElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const limit = shakeMs(difficulty);
  const [left, setLeft] = useState(limit);
  const [score, setScore] = useState(0);
  const [popped, setPopped] = useState(false);

  useEffect(() => {
    const pad = padRef.current;
    if (!pad) return;
    let dead = false;
    let done = false;
    let energy = 0;
    let lastUi = 0;
    let down = false;
    let lastPoint: { x: number; y: number } | null = null;
    const t0 = performance.now() - Math.min(Math.max(0, initialElapsedMs), limit);

    const add = (amount: number) => {
      if (amount > 0) energy += amount;
    };

    const finish = () => {
      if (done || dead) return;
      done = true;
      onCompleteRef.current(fromPoints(scoreShake(energy, difficulty)));
    };

    const onDown = (event: PointerEvent) => {
      down = true;
      lastPoint = { x: event.clientX, y: event.clientY };
      add(42);
      buzz(8);
    };
    const onMove = (event: PointerEvent) => {
      if (!down || !lastPoint) return;
      const dist = Math.hypot(event.clientX - lastPoint.x, event.clientY - lastPoint.y);
      lastPoint = { x: event.clientX, y: event.clientY };
      if (dist > 2) add(dist * 0.16);
    };
    const onUp = () => {
      down = false;
      lastPoint = null;
    };
    const onKey = (event: KeyboardEvent) => {
      add(event.repeat ? 22 : 42);
    };

    pad.addEventListener("pointerdown", onDown);
    pad.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey);

    let raf = 0;
    const frame = (now: number) => {
      if (dead || done) return;
      const impulse = sample.current.impulse;
      sample.current.impulse = 0;
      if (impulse > 1.2) add(impulse);
      const elapsed = now - t0;
      const next = scoreShake(energy, difficulty);
      if (now - lastUi > 70) {
        lastUi = now;
        setScore(next);
        setLeft(Math.max(0, limit - elapsed));
        if (next >= 100) setPopped(true);
      }
      if (elapsed >= limit) {
        finish();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const timer = window.setTimeout(finish, Math.max(400, limit - Math.min(initialElapsedMs, limit)));

    return () => {
      dead = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      pad.removeEventListener("pointerdown", onDown);
      pad.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
    };
  }, [difficulty, initialElapsedMs, limit, sample]);

  return (
    <button type="button" className="shake-pad" data-testid="shake-pad" ref={padRef}>
      <Dog cleanliness={score} popped={popped} />
      <p>{live ? "Shake the dog clean" : "Tap and wiggle the dog"}</p>
      <p className="readout" data-testid="shake-score">
        {score} · {(left / 1000).toFixed(1)}s
      </p>
    </button>
  );
}

function Dog({ cleanliness, popped }: { cleanliness: number; popped: boolean }) {
  const dirt = Math.max(0, 1 - cleanliness / 100);
  return (
    <svg className={`dog ${popped ? "is-clean" : ""}`} viewBox="0 0 160 140" aria-hidden="true">
      <ellipse cx="78" cy="96" rx="42" ry="26" fill={dirt > 0.45 ? "#8a6239" : "#f0c27a"} stroke="#1c1424" strokeWidth="4" />
      <circle cx="112" cy="70" r="24" fill={dirt > 0.45 ? "#8a6239" : "#f0c27a"} stroke="#1c1424" strokeWidth="4" />
      <path d="M96 52 L88 28 L108 48" fill="#d98a4a" stroke="#1c1424" strokeWidth="4" />
      <path d="M124 50 L140 30 L132 56" fill="#d98a4a" stroke="#1c1424" strokeWidth="4" />
      <circle cx="120" cy="68" r="3" fill="#1c1424" />
      <path d="M40 100 q-16 8 -8 18" fill="none" stroke="#1c1424" strokeWidth="4" strokeLinecap="round" />
      {Array.from({ length: 7 }, (_, index) => {
        const angle = (index / 7) * Math.PI * 2;
        const fly = (1 - dirt) * 28;
        return (
          <circle
            key={index}
            cx={78 + Math.cos(angle) * (18 + fly)}
            cy={90 + Math.sin(angle) * (12 + fly * 0.6)}
            r={3.2}
            fill="#6b4423"
            opacity={dirt}
          />
        );
      })}
    </svg>
  );
}
