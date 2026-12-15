import { useEffect, useState } from "react";
import { isMuted, isMusicOn, isMusicPlaying, press, setMuted, setMusicOn, startMusic, subscribeMusicState, unlockAudio } from "../feedback.ts";
import { requestMotionPermission, type MotionChoice } from "../motion.ts";

export function MuteButton({ symbol = false }: { symbol?: boolean }) {
  const [muted, setLocal] = useState(isMuted);
  return (
    <button
      type="button"
      className={`icon-btn ${muted ? "is-muted" : ""}`}
      aria-pressed={muted}
      aria-label={muted ? "Unmute clicks" : "Mute clicks"}
      data-testid="mute"
      onClick={() => {
        const next = !muted;
        setMuted(next);
        setLocal(next);
        if (!next) {
          unlockAudio();
          press();
        }
      }}
    >
      {symbol ? (muted ? "🔇" : "🔊") : (muted ? "Sound OFF" : "Sound ON")}
    </button>
  );
}

export function MusicButton({ symbol = false }: { symbol?: boolean }) {
  const [on, setLocal] = useState(isMusicOn);
  return (
    <button
      type="button"
      className={`icon-btn ${on ? "" : "is-muted"}`}
      aria-pressed={on}
      aria-label={on ? "Turn music off" : "Turn music on"}
      data-testid="music"
      onClick={() => {
        const next = !on;
        unlockAudio();
        setMusicOn(next);
        setLocal(next);
        press();
      }}
    >
      {symbol ? "♪" : (on ? "Music ON" : "Music OFF")}
    </button>
  );
}

/**
 * TV only: music toggle is ON but the browser has not actually started
 * it (autoplay blocked on the TV browser). Any remote OK / click unlocks
 * via the global listeners; this pill says so and is itself clickable.
 * Hidden while music is genuinely playing or toggled off.
 */
export function MusicPrompt() {
  const [, setTick] = useState(0);
  const [waited, setWaited] = useState(false);
  useEffect(() => subscribeMusicState(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    const id = window.setTimeout(() => setWaited(true), 1200);
    return () => window.clearTimeout(id);
  }, []);
  if (!waited || !isMusicOn() || isMusicPlaying()) return null;
  return (
    <button
      type="button"
      className="tv-music-prompt"
      data-testid="music-prompt"
      onClick={() => { unlockAudio(); startMusic(); }}
    >
      ♪ Press OK / click for music
    </button>
  );
}

export function CountFace({ label }: { label: string }) {
  useEffect(() => {
    press();
  }, [label]);
  return (
    <div className="countdown" data-testid="countdown" aria-live="assertive">
      <span key={label}>{label}</span>
    </div>
  );
}

export function MotionGate({
  title,
  onChoice,
}: {
  title: string;
  onChoice: (choice: Exclude<MotionChoice, "unknown">) => void;
}) {
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function enable() {
    setBusy(true);
    unlockAudio();
    const result = await requestMotionPermission();
    setBusy(false);
    if (result === "denied") {
      setDenied(true);
      return;
    }
    onChoice("granted");
  }

  if (denied) {
    return (
      <section className="card stack">
        <h2>Touch controls are ready</h2>
        <p>Safari blocked motion, so {title} will use the on-screen controls. You can still play.</p>
        <button type="button" className="primary" data-testid="motion-continue" onClick={() => { press(); onChoice("touch"); }}>
          Continue
        </button>
      </section>
    );
  }

  return (
    <section className="card stack">
      <p className="eyebrow">Tap to enable motion</p>
      <h2>{title}</h2>
      <p>This game uses how you tilt or shake the phone. Safari will ask once. If you say no, big touch controls work instead.</p>
      <button type="button" className="primary" data-testid="enable-motion" disabled={busy} onClick={() => void enable()}>
        {busy ? "Waiting…" : "Enable motion"}
      </button>
      <button type="button" className="ghost" data-testid="use-touch" onClick={() => { press(); onChoice("touch"); }}>
        Use touch controls
      </button>
    </section>
  );
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export function Initials({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (initials: string) => void;
}) {
  const [slots, setSlots] = useState(["A", "A", "A"]);
  const [cursor, setCursor] = useState(0);
  const value = slots.join("");

  function put(letter: string) {
    press();
    setSlots((prev) => {
      const next = prev.slice();
      next[cursor] = letter;
      return next;
    });
    setCursor((current) => Math.min(2, current + 1));
  }

  return (
    <div className="initials">
      <div className="slots" role="group" aria-label="Initials">
        {slots.map((letter, index) => (
          <button
            key={index}
            type="button"
            className={index === cursor ? "slot is-on" : "slot"}
            onClick={() => { press(); setCursor(index); }}
          >
            {letter}
          </button>
        ))}
      </div>
      <div className="keys">
        {LETTERS.map((letter) => (
          <button key={letter} type="button" data-testid={`letter-${letter}`} onClick={() => put(letter)}>
            {letter}
          </button>
        ))}
        <button
          type="button"
          data-testid="letter-back"
          onClick={() => {
            press();
            setCursor((current) => Math.max(0, current - 1));
          }}
        >
          ←
        </button>
        <button type="button" className="ok" data-testid="save-score" disabled={busy} onClick={() => { press(); onSubmit(value); }}>
          {busy ? "Saving" : "OK"}
        </button>
      </div>
    </div>
  );
}
