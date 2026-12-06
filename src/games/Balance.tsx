import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { buzz } from "../feedback.ts";
import { balanceTune, balanceWobble, scoreBalance } from "../shared/party.ts";
import type { GameProps } from "./types.ts";

export function Balance({ seed, difficulty, initialElapsedMs, sample, live, onComplete }: GameProps) {
  const towerRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const drag = useRef({ on: false, input: 0 });
  const tune = balanceTune(difficulty);
  const [left, setLeft] = useState(tune.maxMs / 1000);
  const [danger, setDanger] = useState(false);

  useEffect(() => {
    let dead = false;
    let done = false;
    let raf = 0;
    let dangerTime = 0;
    let last = performance.now();
    let lastUi = 0;
    let key = 0;
    const baseline = { gamma: null as number | null };
    const t0 = performance.now() - Math.min(Math.max(0, initialElapsedMs), tune.maxMs);

    const finish = (ms: number) => {
      if (done || dead) return;
      done = true;
      buzz(20);
      onCompleteRef.current({
        native: Math.round(ms),
        text: `${(ms / 1000).toFixed(1)} s`,
        better: "higher",
        lines: [{ label: "Time standing", text: `${(ms / 1000).toFixed(1)} s` }],
        points: scoreBalance(ms, tune.maxMs),
      });
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") key = -1;
      if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") key = 1;
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") key = key === -1 ? 0 : key;
      if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") key = key === 1 ? 0 : key;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const frame = (now: number) => {
      if (dead || done) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - t0;
      const sensor = sample.current;
      let raw = 0;
      if (key !== 0) raw = key;
      else if (sensor.live && sensor.hasTilt) {
        if (baseline.gamma === null) baseline.gamma = sensor.gamma;
        raw = clamp((sensor.gamma - baseline.gamma) / 28, -1, 1);
      } else if (drag.current.on) {
        raw = drag.current.input;
      }
      const input = Math.abs(raw) < tune.deadzone ? 0 : raw;
      const angle = balanceWobble((elapsed / 1000) * tune.speed, seed) * tune.wobble + input * 0.85;
      if (towerRef.current) {
        Array.from(towerRef.current.children).forEach((child, index) => {
          (child as HTMLElement).style.transform = `translateX(${angle * (index + 1) * 16}px) rotate(${angle * (index + 1) * 5}deg)`;
        });
      }
      if (Math.abs(angle) > tune.fall) dangerTime += dt;
      else dangerTime = Math.max(0, dangerTime - dt * 0.35);
      if (now - lastUi > 80) {
        lastUi = now;
        setLeft(Math.max(0, (tune.maxMs - elapsed) / 1000));
        setDanger(dangerTime > tune.hold * 0.45);
      }
      if (Math.abs(angle) > tune.fall + 0.55 || dangerTime > tune.hold) {
        finish(Math.max(0, elapsed));
        return;
      }
      if (elapsed >= tune.maxMs) {
        finish(tune.maxMs);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const timer = window.setTimeout(() => finish(tune.maxMs), tune.maxMs);

    return () => {
      dead = true;
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [difficulty, seed, initialElapsedMs, sample]);

  function pointInput(event: ReactPointerEvent<HTMLDivElement>) {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    drag.current.input = clamp((x - 0.5) * 2, -1, 1);
  }

  return (
    <div className="balance">
      <div
        className={`level ${danger ? "is-danger" : ""}`}
        data-testid="balance-pad"
        ref={padRef}
        onPointerDown={(event) => {
          drag.current.on = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointInput(event);
        }}
        onPointerMove={(event) => {
          if (drag.current.on) pointInput(event);
        }}
        onPointerUp={() => {
          drag.current.on = false;
        }}
        onPointerCancel={() => {
          drag.current.on = false;
        }}
      >
        <div className="block-stack" ref={towerRef} data-testid="tower">
          {["#ff5a5a", "#ffc247", "#3c9dff", "#20c36a", "#f0c27a"].map((color) => (
            <span key={color} style={{ background: color }} />
          ))}
        </div>
        <div className="ground" />
      </div>
      <p>{live ? "Tilt left and right" : "Drag to steady it"}</p>
      <p className="readout" data-testid="balance-time">
        {left.toFixed(1)}s
      </p>
    </div>
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
