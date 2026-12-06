import { Body, Box, Vec3, World } from "cannon-es";
import { THROW_MS, type Flick, type TossFrame } from "./timing.ts";

const STEPS = 90;

function mulberry32(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function slerp(a: number[], b: number[], t: number): [number, number, number, number] {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const target = dot < 0 ? b.map((value) => -value) : b;
  if (dot < 0) dot = -dot;
  if (dot > 0.9995) {
    const mixed = a.map((value, index) => value + t * ((target[index] ?? 0) - value));
    const length = Math.hypot(...mixed) || 1;
    return mixed.map((value) => value / length) as [number, number, number, number];
  }
  const theta = Math.acos(Math.min(1, dot));
  const scale = Math.sin(theta);
  const left = Math.sin((1 - t) * theta) / scale;
  const right = Math.sin(t * theta) / scale;
  return a.map((value, index) => value * left + (target[index] ?? 0) * right) as [number, number, number, number];
}

function wall(world: World, position: [number, number, number], half: [number, number, number]) {
  const body = new Body({ mass: 0, shape: new Box(new Vec3(half[0], half[1], half[2])) });
  body.position.set(position[0], position[1], position[2]);
  world.addBody(body);
}

/** Deterministic tumble inside the centre well. The last frames stand the rolled face up. */
export function simulateThrow(flick: Flick): TossFrame[] {
  const rand = mulberry32(flick.seed || 1);
  const world = new World({ gravity: new Vec3(0, -26, 0) });
  world.defaultContactMaterial.restitution = 0.42;
  world.defaultContactMaterial.friction = 0.28;
  wall(world, [0, -0.25, 0], [1.55, 0.25, 1.55]);
  wall(world, [-1.7, 0.9, 0], [0.12, 1.15, 1.55]);
  wall(world, [1.7, 0.9, 0], [0.12, 1.15, 1.55]);
  wall(world, [0, 0.9, -1.7], [1.55, 1.15, 0.12]);
  wall(world, [0, 0.9, 1.7], [1.55, 1.15, 0.12]);

  const die = new Body({
    mass: 1,
    shape: new Box(new Vec3(0.24, 0.24, 0.24)),
    linearDamping: 0.22,
    angularDamping: 0.16,
  });
  const power = Math.max(0.3, Math.min(1, Math.hypot(flick.x, flick.y) || 0.5));
  die.position.set(-flick.x * 0.7, 0.85 + power * 0.35, -flick.y * 0.7);
  die.velocity.set(flick.x * (7 + power * 5), 3.4 + power * 2.2, flick.y * (7 + power * 5));
  die.angularVelocity.set((rand() - 0.5) * 14, (rand() - 0.5) * 14, (rand() - 0.5) * 14);
  die.quaternion.setFromEuler((rand() - 0.5) * 2.2, (rand() - 0.5) * 2.2, (rand() - 0.5) * 2.2);
  world.addBody(die);

  const frames: TossFrame[] = [];
  const dt = THROW_MS / 1000 / STEPS;
  for (let step = 0; step < STEPS; step += 1) {
    world.step(dt);
    frames.push({
      p: [die.position.x, die.position.y, die.position.z],
      q: [die.quaternion.x, die.quaternion.y, die.quaternion.z, die.quaternion.w],
    });
  }

  const yaw = rand() * Math.PI * 2;
  const upright: [number, number, number, number] = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
  const rest: [number, number, number] = [
    Math.max(-1.15, Math.min(1.15, frames.at(-1)?.p[0] ?? 0)),
    0.24,
    Math.max(-1.15, Math.min(1.15, frames.at(-1)?.p[2] ?? 0)),
  ];
  const blendFrom = Math.floor(STEPS * 0.72);
  for (let step = blendFrom; step < STEPS; step += 1) {
    const t = (step - blendFrom) / (STEPS - blendFrom - 1 || 1);
    const ease = t * t * (3 - 2 * t);
    const frame = frames[step];
    if (!frame) continue;
    frame.q = slerp(frame.q, upright, ease);
    frame.p = [
      frame.p[0] + (rest[0] - frame.p[0]) * ease,
      frame.p[1] + (rest[1] - frame.p[1]) * ease,
      frame.p[2] + (rest[2] - frame.p[2]) * ease,
    ];
  }
  return frames;
}
