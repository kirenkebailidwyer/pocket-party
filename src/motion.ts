import { useEffect, useRef, useState, type MutableRefObject } from "react";

export type MotionSample = {
  impulse: number;
  gamma: number;
  beta: number;
  hasTilt: boolean;
  live: boolean;
};

const EMPTY: MotionSample = { impulse: 0, gamma: 0, beta: 0, hasTilt: false, live: false };

export type MotionChoice = "unknown" | "granted" | "touch";

export function needsMotionPermission(): boolean {
  if (typeof DeviceMotionEvent === "undefined") return false;
  const probe = DeviceMotionEvent as unknown as { requestPermission?: unknown };
  return typeof probe.requestPermission === "function";
}

export function loadMotionChoice(): MotionChoice {
  try {
    const saved = sessionStorage.getItem("pp-motion");
    if (saved === "granted" || saved === "touch") return saved;
  } catch {
    /* ignore */
  }
  return "unknown";
}

export function saveMotionChoice(choice: MotionChoice): void {
  try {
    sessionStorage.setItem("pp-motion", choice);
  } catch {
    /* ignore */
  }
}

export async function requestMotionPermission(): Promise<"granted" | "denied" | "na"> {
  const motion = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
  const orientation = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  try {
    if (typeof motion.requestPermission === "function") {
      const result = await motion.requestPermission();
      if (result !== "granted") return "denied";
    }
    if (typeof orientation.requestPermission === "function") {
      const result = await orientation.requestPermission();
      if (result !== "granted") return "denied";
    }
    return typeof motion.requestPermission === "function" ? "granted" : "na";
  } catch {
    return "denied";
  }
}

export function useMotion(enabled: boolean): { sample: MutableRefObject<MotionSample>; live: boolean } {
  const sample = useRef<MotionSample>({ ...EMPTY });
  const [live, setLive] = useState(false);

  useEffect(() => {
    sample.current = { ...EMPTY };
    setLive(false);
    if (!enabled) return;

    let units = 1;
    let scaled = false;
    let last = { x: 0, y: 0, z: 0, ready: false };

    const mark = () => {
      if (sample.current.live) return;
      sample.current.live = true;
      setLive(true);
    };

    const onMotion = (event: DeviceMotionEvent) => {
      const raw = event.accelerationIncludingGravity || event.acceleration;
      if (!raw) return;
      const x0 = raw.x ?? 0;
      const y0 = raw.y ?? 0;
      const z0 = raw.z ?? 0;
      const mag = Math.hypot(x0, y0, z0);
      if (!scaled && mag > 0.4) {
        units = mag < 3 ? 9.81 : 1;
        scaled = true;
      }
      const x = x0 * units;
      const y = y0 * units;
      const z = z0 * units;
      if (!last.ready) last = { x, y, z, ready: true };
      const impulse = Math.hypot(x - last.x, y - last.y, z - last.z);
      last = { x, y, z, ready: true };
      sample.current.impulse += impulse;
      if (mag > 0.4) mark();
    };

    const onOrient = (event: DeviceOrientationEvent) => {
      if (typeof event.beta !== "number" || typeof event.gamma !== "number") return;
      sample.current.beta = event.beta;
      sample.current.gamma = event.gamma;
      sample.current.hasTilt = true;
      mark();
    };

    window.addEventListener("devicemotion", onMotion);
    window.addEventListener("deviceorientation", onOrient);
    return () => {
      window.removeEventListener("devicemotion", onMotion);
      window.removeEventListener("deviceorientation", onOrient);
    };
  }, [enabled]);

  return { sample, live };
}
