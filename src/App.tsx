import { useEffect, useState } from "react";
import { unlockAudio } from "./feedback.ts";
import { loadMotionChoice, saveMotionChoice, useMotion, type MotionChoice } from "./motion.ts";
import { Home } from "./screens/Home.tsx";
import { Lab } from "./screens/Lab.tsx";
import { Privacy } from "./screens/Privacy.tsx";
import { TableScreen } from "./screens/Table.tsx";
import { normalizeCode, validPlayerId } from "./shared/party.ts";

type Screen = { name: "home"; code: string } | { name: "room"; code: string; playerName: string } | { name: "privacy" } | { name: "lab" };

function playerId(): string {
  const key = "pp-player";
  try {
    const existing = sessionStorage.getItem(key);
    if (existing && validPlayerId(existing)) return existing;
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function remember(code: string, name: string) {
  try {
    sessionStorage.setItem(`pp-room-${code}`, name);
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

function forget(code: string) {
  try {
    sessionStorage.removeItem(`pp-room-${code}`);
  } catch {
    /* ignore */
  }
}

function initialScreen(): Screen {
  const code = normalizeCode(new URLSearchParams(location.search).get("room") ?? "") ?? "";
  if (!code) return { name: "home", code: "" };
  const name = remembered(code);
  if (name) return { name: "room", code, playerName: name };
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

  function goRoom(code: string, name: string) {
    remember(code, name);
    history.pushState({ room: code }, "", `${location.pathname}?room=${code}`);
    setScreen({ name: "room", code, playerName: name });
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
          <TableScreen
            code={screen.code}
            playerId={id}
            choice={choice}
            onChoice={choose}
            sample={motion.sample}
            live={motion.live}
            onExit={goHome}
          />
        ) : null}
        {screen.name === "privacy" ? <Privacy onBack={goHome} /> : null}
      </div>
      <div className="turn-gate">Turn your phone upright</div>
    </div>
  );
}
