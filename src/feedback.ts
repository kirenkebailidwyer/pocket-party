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

// Music playback state, so the TV can show a "press OK for music" prompt
// when the toggle is ON but the browser has not actually started it.
let musicPlaying = false;
const musicListeners = new Set<() => void>();

function notifyMusic(): void {
  musicListeners.forEach((listener) => {
    try { listener(); } catch { /* ignore */ }
  });
}

function setMusicPlaying(next: boolean): void {
  if (musicPlaying === next) return;
  musicPlaying = next;
  notifyMusic();
}

export function isMusicPlaying(): boolean {
  return musicPlaying;
}

export function subscribeMusicState(listener: () => void): () => void {
  musicListeners.add(listener);
  return () => { musicListeners.delete(listener); };
}

/** Call from the first tap or key so Safari will allow audio later. */
export function unlockAudio(): void {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    if (musicOn) startMusic(); // HTMLAudio fallback path
    return;
  }
  try {
    if (!ctx) ctx = new AudioCtx();
  } catch {
    if (musicOn) startMusic();
    return;
  }
  if (ctx.state === "running") {
    if (musicOn) startMusic();
    return;
  }
  // Suspended / interrupted / anything else: try to resume. Older TV
  // browsers (Hisense VIDAA Chromium) may return undefined from resume()
  // instead of a Promise — calling .then on it used to throw here and
  // music silently never started even though the toggle said ON.
  const afterResume = () => {
    if (ctx && ctx.state === "running") {
      playUnlockBlip();
      if (musicOn) startMusic();
    } else if (musicOn) {
      // Context still will not run: fall back to an <audio> element,
      // attempted while we may still be inside the user gesture.
      startMusic();
    }
  };
  try {
    const resumed = ctx.resume() as Promise<void> | undefined;
    if (resumed && typeof resumed.then === "function") {
      void resumed.then(afterResume).catch(() => { if (musicOn) startMusic(); });
    } else {
      window.setTimeout(afterResume, 60);
    }
  } catch {
    if (musicOn) startMusic();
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
    window.addEventListener("click", handler);
    // TV remotes send keydown (arrows / OK = Enter) and often a click.
    window.addEventListener("keydown", handler);
    window.addEventListener("keyup", handler);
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
let musicElement: HTMLAudioElement | null = null;
let musicStarting = false;

/**
 * decodeAudioData in older browsers (TV Chromium / old WebKit) only
 * supports the callback form and returns undefined. Awaiting that gave
 * an undefined buffer, music silently never played, and the cached
 * loading promise meant it never retried. Support both forms.
 */
function decodeAudio(context: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false;
    const ok = (buf: AudioBuffer) => { if (!settled) { settled = true; resolve(buf); } };
    const bad = (err: unknown) => { if (!settled) { settled = true; reject(err instanceof Error ? err : new Error("decode failed")); } };
    try {
      const maybePromise = context.decodeAudioData(data, ok, bad) as unknown as Promise<AudioBuffer> | undefined;
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(ok, bad);
      }
    } catch (err) {
      bad(err);
    }
  });
}

function loadMusic(): Promise<AudioBuffer | null> {
  if (musicBuffer) return Promise.resolve(musicBuffer);
  if (musicLoading) return musicLoading;
  let loading: Promise<AudioBuffer | null> = Promise.resolve(null);
  loading = (async (): Promise<AudioBuffer | null> => {
    try {
      const res = await fetch("/cafe-jazz.mp3");
      if (!res.ok || !ctx) return null;
      const arr = await res.arrayBuffer();
      const buf = await decodeAudio(ctx, arr);
      musicBuffer = buf;
      return buf;
    } catch {
      return null;
    } finally {
      // Never cache a failure: the next gesture must be able to retry.
      if (musicLoading === loading) musicLoading = null;
    }
  })();
  musicLoading = loading;
  return loading;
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
  if (next) {
    unlockAudio();
    startMusic();
  } else {
    stopMusic();
  }
  notifyMusic();
}

/** HTMLAudio fallback for browsers where WebAudio decode/resume fails. */
function startMusicElement(): void {
  if (!musicOn || musicPlaying || musicStarting) return;
  musicStarting = true;
  try {
    if (!musicElement) {
      musicElement = new Audio("/cafe-jazz.mp3");
      musicElement.loop = true;
      musicElement.volume = 0.4;
      musicElement.preload = "auto";
      musicElement.addEventListener("playing", () => { musicStarting = false; setMusicPlaying(true); });
      musicElement.addEventListener("pause", () => { if (musicElement && musicElement.paused) setMusicPlaying(false); });
      musicElement.addEventListener("error", () => { musicStarting = false; setMusicPlaying(false); });
    }
    const played = musicElement.play() as Promise<void> | undefined;
    if (played && typeof played.then === "function") {
      void played.then(() => {
        musicStarting = false;
        if (musicElement && !musicElement.paused) setMusicPlaying(true);
      }).catch(() => {
        musicStarting = false;
        setMusicPlaying(false);
        notifyMusic();
      });
    } else {
      window.setTimeout(() => {
        musicStarting = false;
        if (musicElement && !musicElement.paused) setMusicPlaying(true);
        else notifyMusic();
      }, 80);
    }
  } catch {
    musicStarting = false;
    setMusicPlaying(false);
    notifyMusic();
  }
}

export function startMusic(): void {
  if (!musicOn || musicPlaying || musicStarting || musicSource) return;
  if (!ctx || ctx.state !== "running") {
    // No running WebAudio context (autoplay blocked / old TV browser):
    // try the element; if that is blocked too the TV prompt stays up
    // and the next remote OK / click retries via unlockAudio.
    startMusicElement();
    return;
  }
  musicStarting = true;
  void loadMusic().then((buf) => {
    musicStarting = false;
    if (!musicOn || musicPlaying || musicSource) return;
    if (!buf || !ctx || ctx.state !== "running") {
      startMusicElement();
      return;
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.4;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.onended = () => {
        if (musicSource === src) {
          musicSource = null;
          setMusicPlaying(false);
        }
      };
      src.start();
      musicSource = src;
      setMusicPlaying(true);
    } catch {
      startMusicElement();
    }
  });
}

export function stopMusic(): void {
  musicStarting = false;
  try {
    musicSource?.stop();
  } catch {
    /* ignore */
  }
  musicSource = null;
  try {
    musicElement?.pause();
  } catch {
    /* ignore */
  }
  setMusicPlaying(false);
  notifyMusic();
}

/** One short, quiet click. No music. */
export function click(freq = 540): void {
  try {
    unlockAudio();
    if (ctx && ctx.state === "running") playClick(freq);
    else window.setTimeout(() => {
      if (ctx && ctx.state === "running") playClick(freq);
      else playSfxElement("tick");
    }, 320);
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
  gain.gain.exponentialRampToValueAtTime(0.09, t + 0.008);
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
  let loading: Promise<AudioBuffer | null> = Promise.resolve(null);
  loading = (async (): Promise<AudioBuffer | null> => {
    try {
      const res = await fetch("/money.mp3");
      if (!res.ok || !ctx) return null;
      const arr = await res.arrayBuffer();
      const buf = await decodeAudio(ctx, arr);
      moneyBuffer = buf;
      return buf;
    } catch {
      return null;
    } finally {
      if (moneyLoading === loading) moneyLoading = null;
    }
  })();
  moneyLoading = loading;
  return moneyLoading;
}

function playMoney(): void {
  if (muted) return;
  if (!ctx || ctx.state !== "running") {
    try {
      const el = new Audio("/money.mp3");
      el.volume = 0.9;
      const played = el.play() as Promise<void> | undefined;
      if (played && typeof played.catch === "function") void played.catch(() => undefined);
    } catch { /* ignore */ }
    return;
  }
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
  if (muted) return;
  unlockAudio();
  try {
    if (ctx && ctx.state === "running") {
      playSfx(kind);
      return;
    }
    // TV browsers: the context may still be suspended (music can be
    // playing via the HTMLAudio fallback while WebAudio never runs).
    // Give resume a brief chance, then play the same notes through an
    // <audio> element so effects are never silently dropped.
    window.setTimeout(() => {
      try {
        if (muted) return;
        if (ctx && ctx.state === "running") playSfx(kind);
        else playSfxElement(kind);
      } catch { /* ignore */ }
    }, 320);
  } catch {
    /* ignore */
  }
}

type Note = { at: number; freq: number; dur: number; type: OscillatorType };
const SFX_NOTES: Record<Exclude<Sfx, "money">, Note[]> = {
  roll: [{at:0,freq:420,dur:.05,type:"square"},{at:.07,freq:300,dur:.05,type:"square"},{at:.14,freq:220,dur:.08,type:"square"}],
  hop: [{at:0,freq:680,dur:.04,type:"triangle"}],
  buy: [{at:0,freq:520,dur:.07,type:"triangle"},{at:.08,freq:680,dur:.07,type:"triangle"},{at:.16,freq:880,dur:.1,type:"triangle"}],
  rent: [{at:0,freq:980,dur:.04,type:"square"},{at:.06,freq:1320,dur:.06,type:"square"}],
  start: [{at:0,freq:440,dur:.08,type:"triangle"},{at:.09,freq:660,dur:.1,type:"triangle"}],
  jail: [{at:0,freq:110,dur:.18,type:"sawtooth"}],
  fortune: [{at:0,freq:740,dur:.06,type:"sine"},{at:.07,freq:990,dur:.08,type:"sine"}],
  chest: [{at:0,freq:392,dur:.07,type:"triangle"},{at:.08,freq:523,dur:.07,type:"triangle"},{at:.16,freq:659,dur:.1,type:"triangle"}],
  win: [523,659,784,1046].map((freq,i)=>({at:i*.09,freq,dur:.1,type:"triangle" as OscillatorType})),
  lose: [392,330,262,196].map((freq,i)=>({at:i*.16,freq,dur:.16,type:"sine" as OscillatorType})),
  bust: [{at:0,freq:300,dur:.1,type:"sawtooth"},{at:.1,freq:180,dur:.16,type:"sawtooth"}],
  tick: [{at:0,freq:880,dur:.025,type:"square"}],
  ding: [{at:0,freq:880,dur:.08,type:"sine"},{at:.09,freq:1320,dur:.16,type:"sine"}],
  chime: [{at:0,freq:660,dur:.08,type:"triangle"},{at:.09,freq:880,dur:.12,type:"triangle"}],
  coin: [{at:0,freq:988,dur:.05,type:"square"},{at:.06,freq:1318,dur:.08,type:"square"}],
  pay: [{at:0,freq:392,dur:.09,type:"sine"}],
  till: [{at:0,freq:1560,dur:.035,type:"square"},{at:.04,freq:1960,dur:.035,type:"square"},{at:.09,freq:1240,dur:.09,type:"triangle"}],
  shuffle: [1250,980,1420,880,1180,760].map((freq,i)=>({at:i*.055,freq,dur:.03,type:"square" as OscillatorType})),
};

const sfxElementUrls = new Map<string, string>();
function sfxWavUrl(kind: Exclude<Sfx, "money">): string {
  const cached = sfxElementUrls.get(kind);
  if (cached) return cached;
  const notes = SFX_NOTES[kind];
  const rate = 22050;
  const seconds = Math.max(...notes.map((n) => n.at + n.dur)) + 0.05;
  const frames = Math.ceil(rate * seconds);
  const data = new Int16Array(frames);
  for (const note of notes) {
    const start = Math.floor(note.at * rate);
    const count = Math.floor(note.dur * rate);
    for (let i = 0; i < count && start + i < frames; i++) {
      const phase = (i / rate) * note.freq;
      const frac = phase - Math.floor(phase);
      let wave = Math.sin(2 * Math.PI * phase);
      if (note.type === "square") wave = frac < 0.5 ? 0.65 : -0.65;
      else if (note.type === "sawtooth") wave = frac * 2 - 1;
      else if (note.type === "triangle") wave = frac < 0.5 ? frac * 4 - 1 : 3 - frac * 4;
      const env = Math.min(1, i / (rate * 0.01)) * Math.max(0, 1 - i / count);
      data[start + i] += Math.round(wave * env * 0.32 * 32767);
    }
  }
  const buffer = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
  writeText(0, "RIFF"); view.setUint32(4, 36 + frames * 2, true); writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  writeText(36, "data"); view.setUint32(40, frames * 2, true);
  for (let i = 0; i < frames; i++) view.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, data[i])), true);
  const url = URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
  sfxElementUrls.set(kind, url);
  return url;
}

function playSfxElement(kind: Sfx): void {
  if (muted) return;
  if (kind === "money") { playMoney(); return; }
  try {
    const el = new Audio(sfxWavUrl(kind));
    el.volume = 0.9;
    const played = el.play() as Promise<void> | undefined;
    if (played && typeof played.catch === "function") void played.catch(() => undefined);
  } catch { /* ignore */ }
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
  gain.gain.exponentialRampToValueAtTime(0.16, time + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}
