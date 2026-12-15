import { useEffect, useState } from "react";
import { unlockAudio } from "./feedback.ts";
import { loadMotionChoice, saveMotionChoice, useMotion, type MotionChoice } from "./motion.ts";
import { Home } from "./screens/Home.tsx";
import { Lab } from "./screens/Lab.tsx";
import { Privacy } from "./screens/Privacy.tsx";
import { TableScreen } from "./screens/Table.tsx";
import { TvScreen } from "./screens/Tv.tsx";
import { normalizeCode, validPlayerId } from "./shared/party.ts";

type Screen = { name: "home"; code: string } | { name: "room"; code: string; playerName: string; tv?: boolean } | { name: "privacy" } | { name: "lab" };

function playerId(): string {
  const key = "pp-player";
  try {
    const existing = sessionStorage.getItem(key);
    if (existing && validPlayerId(existing)) return existing;
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    try { return crypto.randomUUID(); } catch { return `p-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`; }
  }
}

function remember(code: string, name: string, tv = false) {
  try {
    sessionStorage.setItem(`pp-room-${code}`, name);
    if (tv) sessionStorage.setItem(`pp-tv-${code}`, "1");
    else sessionStorage.removeItem(`pp-tv-${code}`);
  } catch {
    /* ignore */
  }
}

function remembered(code: string): string | null {
  try {
    return sessionStorage.getItem(`pp-room-${code}`);
  } catch {
    return null;
  }
}

function rememberedTv(code: string): boolean {
  try {
    return sessionStorage.getItem(`pp-tv-${code}`) === "1";
  } catch {
    return false;
  }
}

function forget(code: string) {
  try {
    sessionStorage.removeItem(`pp-room-${code}`);
    sessionStorage.removeItem(`pp-tv-${code}`);
  } catch {
    /* ignore */
  }
}

function initialScreen(): Screen {
  const code = normalizeCode(new URLSearchParams(location.search).get("room") ?? "") ?? "";
  if (!code) return { name: "home", code: "" };
  const name = remembered(code);
  if (name) return { name: "room", code, playerName: name, tv: rememberedTv(code) };
  return { name: "home", code };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [choice, setChoice] = useState<MotionChoice>(loadMotionChoice);
  const [id] = useState(playerId);
  const motion = useMotion(choice !== "touch");

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    const block = (event: Event) => event.preventDefault();
    document.addEventListener("gesturestart", block);
    document.addEventListener("gesturechange", block);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("gesturestart", block);
      document.removeEventListener("gesturechange", block);
    };
  }, []);

  function choose(next: Exclude<MotionChoice, "unknown">) {
    setChoice(next);
    saveMotionChoice(next);
  }

  function goRoom(code: string, name: string, tv = false) {
    remember(code, name, tv);
    history.pushState({ room: code }, "", `${location.pathname}?room=${code}`);
    setScreen({ name: "room", code, playerName: name, tv });
  }

  function goHome() {
    if (screen.name === "room") forget(screen.code);
    history.pushState({}, "", location.pathname);
    setScreen({ name: "home", code: "" });
  }

  useEffect(() => {
    const onPop = () => setScreen(initialScreen());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return (
    <div className="app">
      <div className="stage">
        {screen.name === "home" ? <Home initialCode={screen.code} playerId={id} onRoom={goRoom} onPrivacy={() => setScreen({ name: "privacy" })} onTest={() => setScreen({ name: "lab" })} /> : null}
        {screen.name === "lab" ? <Lab choice={choice} onChoice={choose} sample={motion.sample} live={motion.live} onBack={() => setScreen({ name: "home", code: "" })} /> : null}
        {screen.name === "room" ? (
          screen.tv ? (
            <TvScreen code={screen.code} playerId={id} onExit={goHome} />
          ) : (
            <TableScreen
              code={screen.code}
              playerId={id}
              choice={choice}
              onChoice={choose}
              sample={motion.sample}
              live={motion.live}
              onExit={goHome}
            />
          )
        ) : null}
        {screen.name === "privacy" ? <Privacy onBack={goHome} /> : null}
      </div>
      <div className="turn-gate">Turn your phone upright</div>
    </div>
  );
}
