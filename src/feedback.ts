let ctx: AudioContext | null = null;
let muted = false;

try {
  muted = localStorage.getItem("pp-muted") === "1";
} catch {
  muted = false;
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem("pp-muted", next ? "1" : "0");
  } catch {
    /* private mode */
  }
}

/** Call from the first tap or key so Safari will allow audio later. */
export function unlockAudio(): void {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state === "suspended") {
    void ctx.resume().then(() => {
      playUnlockBlip();
      if (musicOn) startMusic();
    }).catch(() => undefined);
  } else if (musicOn) {
    startMusic();
  }
}

/**
 * iOS (especially inside a WKWebView) does not always treat React's synthetic
 * onClick as a user gesture for audio, so the AudioContext can stay suspended
 * forever if we only unlock from click handlers. Listen to the raw touch /
 * pointer events as well — iOS always recognises those as a gesture — and
 * unlock on the very first touch, before React even processes the tap.
 */
let unlockListenersAttached = false;

function attachUnlockListeners(): void {
  if (unlockListenersAttached) return;
  unlockListenersAttached = true;
  const handler = () => { unlockAudio(); };
  try {
    window.addEventListener("touchstart", handler, { passive: true });
    window.addEventListener("touchend", handler, { passive: true });
    window.addEventListener("pointerdown", handler, { passive: true });
    window.addEventListener("mousedown", handler);
    window.addEventListener("keydown", handler);
  } catch {
    /* ignore */
  }
}

try {
  attachUnlockListeners();
} catch {
  /* ignore */
}

/** A near-silent blip played once the context is running — actually sounding
 *  a note is what finally unlocks audio on some iOS versions; resume() alone
 *  is not always enough. */
function playUnlockBlip(): void {
  if (!ctx || ctx.state !== "running") return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  } catch {
    /* ignore */
  }
}

/**
 * Background music (cafe jazz). On by default; toggled from the HUD. Loops.
 * Played through the same AudioContext as the sound effects (decoded to an
 * AudioBuffer) — a separate HTMLAudioElement fights the AudioContext on iOS
 * Safari and can silence both the music and the effects.
 */
let musicOn = false;

try {
  musicOn = localStorage.getItem("pp-music") !== "0";
} catch {
  musicOn = true;
}

let musicBuffer: AudioBuffer | null = null;
let musicLoading: Promise<AudioBuffer | null> | null = null;
let musicSource: AudioBufferSourceNode | null = null;

function loadMusic(): Promise<AudioBuffer | null> {
  if (musicBuffer) return Promise.resolve(musicBuffer);
  if (musicLoading) return musicLoading;
  musicLoading = (async () => {
    try {
      const res = await fetch("/cafe-jazz.mp3");
      if (!res.ok || !ctx) return null;
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      musicBuffer = buf;
      return buf;
    } catch {
      return null;
    }
  })();
  return musicLoading;
}

export function isMusicOn(): boolean {
  return musicOn;
}

export function setMusicOn(next: boolean): void {
  musicOn = next;
  try {
    localStorage.setItem("pp-music", next ? "1" : "0");
  } catch {
    /* private mode */
  }
  if (next) startMusic();
  else stopMusic();
}

export function startMusic(): void {
  if (!musicOn || !ctx || musicSource) return;
  if (ctx.state !== "running") return; // unlockAudio retries once resumed
  void loadMusic().then((buf) => {
    if (!buf || !ctx || !musicOn || musicSource || ctx.state !== "running") return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.4;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      musicSource = src;
    } catch {
      /* ignore */
    }
  });
}

export function stopMusic(): void {
  try {
    musicSource?.stop();
  } catch {
    /* ignore */
  }
  musicSource = null;
}

/** One short, quiet click. No music. */
export function click(freq = 540): void {
  try {
    playClick(freq);
  } catch {
    /* ignore */
  }
}

function playClick(freq: number): void {
  if (muted || !ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.035, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.06);
}

/** Optional. iOS Safari does not implement vibrate. */
export function buzz(ms = 12): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ignore */
  }
}

export function press(): void {
  unlockAudio();
  click();
  buzz(10);
}

export type Sfx = "roll" | "hop" | "buy" | "rent" | "start" | "jail" | "fortune" | "chest" | "win" | "lose" | "bust" | "tick" | "ding" | "chime" | "coin" | "pay" | "till" | "shuffle" | "money";

/** Cash-register cha-ching (Kiren's sound) for buying a building. Played
 *  from the mp3 file, like the background music — decoded once, then reused. */
let moneyBuffer: AudioBuffer | null = null;
let moneyLoading: Promise<AudioBuffer | null> | null = null;

function loadMoney(): Promise<AudioBuffer | null> {
  if (moneyBuffer) return Promise.resolve(moneyBuffer);
  if (moneyLoading) return moneyLoading;
  moneyLoading = (async () => {
    try {
      const res = await fetch("/money.mp3");
      if (!res.ok || !ctx) return null;
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      moneyBuffer = buf;
      return buf;
    } catch {
      return null;
    }
  })();
  return moneyLoading;
}

function playMoney(): void {
  if (muted || !ctx || ctx.state !== "running") return;
  void loadMoney().then((buf) => {
    if (!buf || !ctx || ctx.state !== "running") return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = 0.9;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      /* ignore */
    }
  });
}

export function sfx(kind: Sfx): void {
  unlockAudio();
  try {
    playSfx(kind);
  } catch {
    /* ignore */
  }
}

function playSfx(kind: Sfx): void {
  if (muted || !ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  if (kind === "money") return playMoney();
  if (kind === "roll") {
    blip(t, 420, 0.05, "square");
    blip(t + 0.07, 300, 0.05, "square");
    blip(t + 0.14, 220, 0.08, "square");
    return;
  }
  if (kind === "hop") return blip(t, 680, 0.04, "triangle");
  if (kind === "buy") {
    blip(t, 520, 0.07, "triangle");
    blip(t + 0.08, 680, 0.07, "triangle");
    blip(t + 0.16, 880, 0.1, "triangle");
    return;
  }
  if (kind === "rent") {
    blip(t, 980, 0.04, "square");
    blip(t + 0.06, 1320, 0.06, "square");
    return;
  }
  if (kind === "start") {
    blip(t, 440, 0.08, "triangle");
    blip(t + 0.09, 660, 0.1, "triangle");
    return;
  }
  if (kind === "jail") return blip(t, 110, 0.18, "sawtooth");
  if (kind === "fortune") {
    blip(t, 740, 0.06, "sine");
    blip(t + 0.07, 990, 0.08, "sine");
    return;
  }
  if (kind === "chest") {
    blip(t, 392, 0.07, "triangle");
    blip(t + 0.08, 523, 0.07, "triangle");
    blip(t + 0.16, 659, 0.1, "triangle");
    return;
  }
  if (kind === "chime") {
    blip(t, 660, 0.08, "triangle");
    blip(t + 0.09, 880, 0.12, "triangle");
    return;
  }
  if (kind === "till") {
    blip(t, 1560, 0.035, "square");
    blip(t + 0.04, 1960, 0.035, "square");
    blip(t + 0.09, 1240, 0.09, "triangle");
    return;
  }
  if (kind === "shuffle") {
    // Little card shuffle: quick soft ticks, like cards flicking past each other.
    [1250, 980, 1420, 880, 1180, 760].forEach((freq, index) => blip(t + index * 0.055, freq, 0.03, "square"));
    return;
  }
  if (kind === "coin") {
    blip(t, 988, 0.05, "square");
    blip(t + 0.06, 1318, 0.08, "square");
    return;
  }
  if (kind === "pay") return blip(t, 392, 0.09, "sine");
  if (kind === "tick") return blip(t, 880, 0.025, "square");
  if (kind === "ding") {
    blip(t, 880, 0.08, "sine");
    blip(t + 0.09, 1320, 0.16, "sine");
    return;
  }
  if (kind === "win") {
    [523, 659, 784, 1046].forEach((freq, index) => blip(t + index * 0.09, freq, 0.1, "triangle"));
    return;
  }
  if (kind === "lose") {
    // Loser's sticker: a short descending tone, no fanfare, no confetti.
    [392, 330, 262, 196].forEach((freq, index) => blip(t + index * 0.16, freq, 0.16, "sine"));
    return;
  }
  blip(t, 300, 0.1, "sawtooth");
  blip(t + 0.1, 180, 0.16, "sawtooth");
}

function blip(time: number, freq: number, dur: number, type: OscillatorType): void {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.05, time + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}
