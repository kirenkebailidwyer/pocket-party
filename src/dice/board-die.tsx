import { useEffect, useRef } from "react";
import { THROW_MS, type Flick, type TossFrame } from "./timing.ts";

const FACES = [1, 2, 3, 4, 5, 6];

function pipCanvas(value: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#fff8ee";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#141414";
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = "#141414";
  ctx.font = "800 78px Nunito, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(value), 64, 68);
  if (value === 6) ctx.fillRect(46, 104, 36, 7);
  return canvas;
}

function faceOrder(result: number, seed: number) {
  const rest = FACES.filter((face) => face !== result && face !== 7 - result);
  const rand = (n: number) => {
    const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  rest.sort((a, b) => rand(a) - rand(b));
  const opposite = 7 - result;
  // three.js box materials: +x, -x, +y, -y, +z, -z. +y stays up at the end.
  return [rest[0] ?? 2, rest[1] ?? 3, result, opposite, rest[2] ?? 4, rest[3] ?? 5];
}

export function BoardDie({
  mode,
  face,
  flick,
  onFlick,
}: {
  mode: "hold" | "throw";
  face: number;
  flick: Flick | null;
  onFlick: (flick: Flick) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const flickRef = useRef(onFlick);
  flickRef.current = onFlick;

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    let dead = false;
    let cleanup = () => {};
    void (async () => {
      const THREE = await import("three");
      const { simulateThrow } = await import("./sim.ts");
      if (dead || !parent) return;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
      camera.position.set(0.2, 3.35, 2.85);
      camera.lookAt(0, 0.2, 0);
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setClearColor(0x000000, 0);
      parent.appendChild(renderer.domElement);
      const light = new THREE.DirectionalLight(0xffffff, 2.2);
      light.position.set(2.5, 6, 3);
      scene.add(light);
      scene.add(new THREE.AmbientLight(0xffffff, 0.7));
      const order = faceOrder(Math.min(6, Math.max(1, face)), flick?.seed ?? 1);
      const materials = order.map((value) => new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(pipCanvas(value)), roughness: 0.45 }));
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), materials);
      mesh.castShadow = false;
      mesh.scale.setScalar(0.72);
      scene.add(mesh);
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(0.34, 20),
        new THREE.MeshBasicMaterial({ color: 0x102018, transparent: true, opacity: 0.28 }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.01;
      scene.add(shadow);

      let frames: TossFrame[] = [];
      let started = 0;
      if (mode === "throw" && flick) {
        frames = simulateThrow(flick);
        started = performance.now();
      } else {
        mesh.position.set(0, 0.42, 1.05);
        mesh.rotation.set(0.4, 0.5, 0.1);
      }

      const drag = { down: false, x: 0, y: 0, px: 0, py: 0 };
      const resize = () => {
        const width = parent.clientWidth || 240;
        const height = parent.clientHeight || 240;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
      };
      resize();
      const observer = new ResizeObserver(resize);
      observer.observe(parent);

      const pointerDown = (event: PointerEvent) => {
        if (mode !== "hold") return;
        drag.down = true;
        drag.x = event.clientX;
        drag.y = event.clientY;
        drag.px = event.clientX;
        drag.py = event.clientY;
        parent.setPointerCapture(event.pointerId);
      };
      const pointerMove = (event: PointerEvent) => {
        if (!drag.down || mode !== "hold") return;
        drag.px = event.clientX;
        drag.py = event.clientY;
        mesh.rotation.y = 0.5 + (event.clientX - drag.x) / 80;
        mesh.rotation.x = 0.4 + (event.clientY - drag.y) / 80;
      };
      const pointerUp = (event: PointerEvent) => {
        if (!drag.down || mode !== "hold") return;
        drag.down = false;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        const dist = Math.hypot(dx, dy);
        const power = Math.max(0.35, Math.min(1, dist / 110));
        const seed = Math.floor(Math.random() * 1_000_000_000);
        const angle = dist < 12 ? Math.random() * Math.PI * 2 : Math.atan2(dy, dx);
        flickRef.current({ x: Math.cos(angle) * power, y: Math.sin(angle) * power, seed });
      };
      parent.addEventListener("pointerdown", pointerDown);
      parent.addEventListener("pointermove", pointerMove);
      parent.addEventListener("pointerup", pointerUp);
      parent.addEventListener("pointercancel", pointerUp);

      let frame = 0;
      const loop = (now: number) => {
        if (dead) return;
        if (mode === "throw" && frames.length) {
          const t = Math.min(1, (now - started) / THROW_MS);
          const index = Math.min(frames.length - 1, Math.floor(t * (frames.length - 1)));
          const sample = frames[index];
          if (sample) {
            mesh.position.set(sample.p[0], sample.p[1], sample.p[2]);
            mesh.quaternion.set(sample.q[0], sample.q[1], sample.q[2], sample.q[3]);
            shadow.position.x = sample.p[0];
            shadow.position.z = sample.p[2];
            shadow.scale.setScalar(1.1 - Math.min(0.7, sample.p[1] / 2));
          }
        } else if (!drag.down) {
          mesh.rotation.y += 0.01;
        }
        renderer.render(scene, camera);
        frame = window.requestAnimationFrame(loop);
      };
      frame = window.requestAnimationFrame(loop);

      cleanup = () => {
        window.cancelAnimationFrame(frame);
        observer.disconnect();
        parent.removeEventListener("pointerdown", pointerDown);
        parent.removeEventListener("pointermove", pointerMove);
        parent.removeEventListener("pointerup", pointerUp);
        parent.removeEventListener("pointercancel", pointerUp);
        materials.forEach((material) => {
          material.map?.dispose();
          material.dispose();
        });
        mesh.geometry.dispose();
        shadow.geometry.dispose();
        (shadow.material as { dispose: () => void }).dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();
    return () => {
      dead = true;
      cleanup();
    };
  }, [mode, face, flick?.seed, flick?.x, flick?.y]);

  return <div ref={host} className={mode === "hold" ? "die-stage is-hold" : "die-stage"} data-testid={mode === "hold" ? "die-hold" : "die-throw"} />;
}
