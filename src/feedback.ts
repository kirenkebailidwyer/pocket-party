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
 * Background music: fifteen chapters played in sequence
 * (/music/chapter-01.mp3 … chapter-15.mp3), then back to chapter 1.
 * On by default; toggled from the HUD. The next chapter is preloaded
 * while the current one plays and the two segue with a short crossfade.
 * Played through the same AudioContext as the sound effects (decoded to
 * AudioBuffers) — a separate HTMLAudioElement fights the AudioContext
 * on iOS Safari and can silence both the music and the effects. The
 * HTMLAudio pair below is only the fallback for browsers where WebAudio
 * decode/resume fails (old TV browsers), with the same chapter order,
 * preload and crossfade done by volume ramps.
 */
let musicOn = false;

try {
  musicOn = localStorage.getItem("pp-music") !== "0";
} catch {
  musicOn = true;
}

const CHAPTER_COUNT = 15;
/** Background level: deliberately under the sound effects.
 *  0.0696 = 0.22 x 10^(-10/20), i.e. exactly 10 dB below the
 *  previous level (Kiren 2026-12-30). Used by both the WebAudio
 *  gain node and the HTMLAudio fallback volume. */
const MUSIC_GAIN = 0.0696;
const CROSSFADE_S = 2.5;

function chapterUrl(chapter: number): string {
  return `/music/chapter-${chapter < 10 ? "0" : ""}${chapter}.mp3`;
}

function chapterAfter(chapter: number): number {
  return (chapter % CHAPTER_COUNT) + 1;
}

/** Chapter currently playing (or next to start). Kept across toggle
 *  off/on so the music resumes its place in the sequence. */
let musicChapter = 1;
let musicStarting = false;
/** Bumped on every stop, so a load that finishes late can never restart
 *  music the player has just toggled off. */
let musicGeneration = 0;
let musicTimer = 0;

type ChapterLoad = { buffer: AudioBuffer } | { missing: true } | { decodeFailed: true };
const chapterBuffers = new Map<number, AudioBuffer>();
const chapterLoading = new Map<number, Promise<ChapterLoad>>();
/** Chapters known to be missing, with when we found out. Remembered for
 *  a minute so every TV remote press does not refetch fifteen missing
 *  files; after that a gesture retries, in case they have arrived. */
const chapterMissingAt = new Map<number, number>();
const MISSING_RETRY_MS = 60000;

function chapterKnownMissing(chapter: number): boolean {
  const at = chapterMissingAt.get(chapter);
  return at !== undefined && Date.now() - at < MISSING_RETRY_MS;
}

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

function loadChapter(chapter: number): Promise<ChapterLoad> {
  const cached = chapterBuffers.get(chapter);
  if (cached) return Promise.resolve({ buffer: cached });
  if (chapterKnownMissing(chapter)) return Promise.resolve({ missing: true });
  const pending = chapterLoading.get(chapter);
  if (pending) return pending;
  let loading: Promise<ChapterLoad> = Promise.resolve({ missing: true });
  loading = (async (): Promise<ChapterLoad> => {
    try {
      const res = await fetch(chapterUrl(chapter));
      if (!res.ok) { chapterMissingAt.set(chapter, Date.now()); return { missing: true }; }
      // A missing chapter can come back as the SPA's HTML fallback with
      // a 200: that is a missing file, not a decode failure.
      const type = res.headers.get("content-type") ?? "";
      if (type && !/audio|octet-stream/.test(type)) { chapterMissingAt.set(chapter, Date.now()); return { missing: true }; }
      chapterMissingAt.delete(chapter);
      if (!ctx) return { decodeFailed: true };
      const arr = await res.arrayBuffer();
      try {
        const buf = await decodeAudio(ctx, arr);
        chapterBuffers.set(chapter, buf);
        return { buffer: buf };
      } catch {
        return { decodeFailed: true };
      }
    } catch {
      return { missing: true };
    } finally {
      // Never cache a failure: the next gesture must be able to retry.
      if (chapterLoading.get(chapter) === loading) chapterLoading.delete(chapter);
    }
  })();
  chapterLoading.set(chapter, loading);
  return loading;
}

/** First playable chapter at or after `from`, skipping any chapter file
 *  that is not there. A decode failure stops the search at once: that
 *  browser needs the HTMLAudio fallback, not fourteen more fetches. */
async function loadNextAvailable(from: number): Promise<{ chapter: number; buffer: AudioBuffer } | { decodeFailed: true } | null> {
  let chapter = from;
  for (let attempt = 0; attempt < CHAPTER_COUNT; attempt++) {
    const loaded = await loadChapter(chapter);
    if ("buffer" in loaded) return { chapter, buffer: loaded.buffer };
    if ("decodeFailed" in loaded) return { decodeFailed: true };
    chapter = chapterAfter(chapter);
  }
  return null;
}

/** Keep only the playing chapter and the preloaded next one decoded. */
function pruneChapterBuffers(): void {
  const keep = new Set([musicChapter, chapterAfter(musicChapter)]);
  chapterBuffers.forEach((_buf, chapter) => {
    if (!keep.has(chapter)) chapterBuffers.delete(chapter);
  });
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

type MusicVoice = {
  chapter: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
  endsAt: number;
};
let musicVoice: MusicVoice | null = null;

function rampGain(gain: GainNode, from: number, to: number, startAt: number, seconds: number): void {
  try {
    gain.gain.setValueAtTime(Math.max(0.0001, from), startAt);
    if (typeof gain.gain.linearRampToValueAtTime === "function") {
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, to), startAt + Math.max(0.05, seconds));
    } else {
      gain.gain.value = to;
    }
  } catch {
    try { gain.gain.value = to; } catch { /* ignore */ }
  }
}

function playChapterVoice(chapter: number, buffer: AudioBuffer, fadeInS: number, generation: number): MusicVoice | null {
  if (!ctx || ctx.state !== "running") return null;
  try {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    const startAt = ctx.currentTime;
    if (fadeInS > 0) rampGain(gain, 0, MUSIC_GAIN, startAt, fadeInS);
    else gain.gain.value = MUSIC_GAIN;
    source.connect(gain);
    gain.connect(ctx.destination);
    const voice: MusicVoice = { chapter, source, gain, endsAt: startAt + buffer.duration };
    source.onended = () => {
      // Natural end with no segue already running (timer throttled in a
      // background tab, say): move straight on to the next chapter so
      // the sequence never just stops. A stopped/faded voice is no
      // longer musicVoice, so its onended is ignored here.
      if (musicVoice !== voice || generation !== musicGeneration || !musicOn) return;
      musicVoice = null;
      void advanceChapter(chapterAfter(chapter), generation, 0.4);
    };
    source.start(startAt);
    musicVoice = voice;
    musicChapter = chapter;
    setMusicPlaying(true);
    scheduleSegue(voice, buffer, generation);
    return voice;
  } catch {
    return null;
  }
}

function scheduleSegue(voice: MusicVoice, buffer: AudioBuffer, generation: number): void {
  // Preload (fetch + decode) the next chapter straight away, so the
  // segue never waits on the network.
  void loadChapter(chapterAfter(voice.chapter));
  pruneChapterBuffers();
  if (!ctx) return;
  const fade = Math.min(CROSSFADE_S, buffer.duration * 0.35);
  const segueAt = voice.endsAt - fade;
  const delayMs = Math.max(0, (segueAt - ctx.currentTime) * 1000);
  window.clearTimeout(musicTimer);
  musicTimer = window.setTimeout(() => {
    void segueToNext(voice, fade, generation);
  }, delayMs);
}

async function segueToNext(voice: MusicVoice, fadeS: number, generation: number): Promise<void> {
  if (musicVoice !== voice || generation !== musicGeneration || !musicOn || !ctx) return;
  const next = await loadNextAvailable(chapterAfter(voice.chapter));
  if (musicVoice !== voice || generation !== musicGeneration || !musicOn || !ctx) return;
  if (!next) {
    // No chapter files at all: let this one finish, then the prompt /
    // next gesture can retry. onended will try once more and give up.
    return;
  }
  if ("decodeFailed" in next) {
    // WebAudio gave up mid-sequence: hand over to the element fallback
    // when this chapter ends (onended -> advanceChapter -> fallback).
    return;
  }
  const remaining = voice.endsAt - ctx.currentTime;
  const fade = Math.max(0.15, Math.min(fadeS, remaining));
  const nextVoice = playChapterVoice(next.chapter, next.buffer, remaining > 0.2 ? fade : 0.4, generation);
  if (!nextVoice) return;
  // Fade the old chapter out under the new one, then stop it.
  rampGain(voice.gain, MUSIC_GAIN, 0, ctx.currentTime, fade);
  try { voice.source.stop(ctx.currentTime + fade + 0.1); } catch { /* ignore */ }
}

async function advanceChapter(from: number, generation: number, fadeInS: number): Promise<void> {
  if (generation !== musicGeneration || !musicOn) return;
  const next = await loadNextAvailable(from);
  if (generation !== musicGeneration || !musicOn) return;
  if (!next) {
    // Every chapter file is missing: nothing for the fallback to play
    // either. Stay silent (prompt up); a later gesture retries.
    musicChapter = from;
    setMusicPlaying(false);
    notifyMusic();
    return;
  }
  if ("decodeFailed" in next) {
    musicChapter = from;
    startMusicElement();
    return;
  }
  if (!playChapterVoice(next.chapter, next.buffer, fadeInS, generation)) {
    musicChapter = next.chapter;
    startMusicElement();
  }
}

/**
 * HTMLAudio fallback for browsers where WebAudio decode/resume fails.
 * Two elements alternate: one plays, the other preloads the next
 * chapter, and the segue is a volume crossfade. Plain timers and
 * volume sets only, so old TV browsers cope.
 */
const musicElements: HTMLAudioElement[] = [];
let activeElement = 0;
let elementChapter = 1;
let elementTimer = 0;
let elementFading = false;

function musicElementAt(index: number): HTMLAudioElement {
  let el = musicElements[index];
  if (!el) {
    el = new Audio();
    el.preload = "auto";
    el.loop = false;
    el.volume = MUSIC_GAIN;
    const slot = index;
    el.addEventListener("playing", () => {
      if (slot === activeElement && musicOn) {
        musicStarting = false;
        setMusicPlaying(true);
      }
    });
    el.addEventListener("ended", () => {
      if (slot !== activeElement || elementFading || !musicOn) return;
      startElementChapter(chapterAfter(elementChapter), 0);
    });
    el.addEventListener("error", () => {
      if (slot !== activeElement || elementFading || !musicOn) return;
      // Missing chapter file: remember it and skip to the next one.
      chapterMissingAt.set(elementChapter, Date.now());
      const attempts = Number(el.dataset.attempts ?? "0") + 1;
      if (attempts >= CHAPTER_COUNT) {
        musicStarting = false;
        setMusicPlaying(false);
        notifyMusic();
        return;
      }
      startElementChapter(chapterAfter(elementChapter), attempts);
    });
    musicElements[index] = el;
  }
  return el;
}

function preloadNextElement(): void {
  try {
    const next = musicElementAt(1 - activeElement);
    const url = chapterUrl(chapterAfter(elementChapter));
    if (!next.src.endsWith(url)) {
      next.src = url;
      next.preload = "auto";
      if (typeof next.load === "function") next.load();
    }
  } catch {
    /* ignore */
  }
}

function armElementSegue(generation: number): void {
  window.clearInterval(elementTimer);
  elementTimer = window.setInterval(() => {
    if (generation !== musicGeneration || !musicOn || elementFading) return;
    const el = musicElements[activeElement];
    if (!el || el.paused || !isFinite(el.duration) || el.duration <= 0) return;
    const fade = Math.min(CROSSFADE_S, el.duration * 0.35);
    if (el.duration - el.currentTime <= fade) beginElementSegue(fade, generation);
  }, 200);
}

function beginElementSegue(fadeS: number, generation: number): void {
  const current = musicElements[activeElement];
  const nextChapter = chapterAfter(elementChapter);
  const next = musicElementAt(1 - activeElement);
  elementFading = true;
  try {
    if (!next.src.endsWith(chapterUrl(nextChapter))) next.src = chapterUrl(nextChapter);
    next.volume = 0;
    const played = next.play() as Promise<void> | undefined;
    const begin = () => {
      if (generation !== musicGeneration || !musicOn) { elementFading = false; return; }
      const startedAt = Date.now();
      window.clearInterval(elementTimer);
      elementTimer = window.setInterval(() => {
        if (generation !== musicGeneration || !musicOn) return;
        const p = Math.min(1, (Date.now() - startedAt) / (fadeS * 1000));
        try {
          next.volume = MUSIC_GAIN * p;
          if (current) current.volume = MUSIC_GAIN * (1 - p);
        } catch { /* ignore */ }
        if (p >= 1) {
          window.clearInterval(elementTimer);
          try { current?.pause(); } catch { /* ignore */ }
          activeElement = 1 - activeElement;
          elementChapter = nextChapter;
          musicChapter = nextChapter;
          elementFading = false;
          setMusicPlaying(true);
          preloadNextElement();
          armElementSegue(generation);
        }
      }, 100);
    };
    if (played && typeof played.then === "function") {
      void played.then(begin).catch(() => { elementFading = false; });
    } else {
      window.setTimeout(begin, 80);
    }
  } catch {
    elementFading = false;
  }
}

function startElementChapter(chapter: number, attempts: number): void {
  if (!musicOn) return;
  if (chapterKnownMissing(chapter)) {
    // Known missing within the last minute: skip without a request,
    // and give up cleanly once every chapter is known missing.
    if (attempts + 1 >= CHAPTER_COUNT) {
      musicStarting = false;
      setMusicPlaying(false);
      notifyMusic();
      return;
    }
    startElementChapter(chapterAfter(chapter), attempts + 1);
    return;
  }
  const generation = musicGeneration;
  elementChapter = chapter;
  musicChapter = chapter;
  elementFading = false;
  const el = musicElementAt(activeElement);
  try {
    el.dataset.attempts = String(attempts);
    if (!el.src.endsWith(chapterUrl(chapter))) el.src = chapterUrl(chapter);
    el.loop = false;
    el.volume = MUSIC_GAIN;
    el.preload = "auto";
    const played = el.play() as Promise<void> | undefined;
    const started = () => {
      if (generation !== musicGeneration || !musicOn) return;
      musicStarting = false;
      if (!el.paused) {
        setMusicPlaying(true);
        preloadNextElement();
        armElementSegue(generation);
      }
    };
    if (played && typeof played.then === "function") {
      void played.then(started).catch(() => {
        // Autoplay still blocked: the TV prompt stays up and the next
        // remote OK / click retries via unlockAudio. A missing file
        // surfaces through the error listener instead.
        musicStarting = false;
        setMusicPlaying(false);
        notifyMusic();
      });
    } else {
      window.setTimeout(started, 80);
    }
  } catch {
    musicStarting = false;
    setMusicPlaying(false);
    notifyMusic();
  }
}

/** HTMLAudio fallback entry: browsers where WebAudio decode/resume fails. */
function startMusicElement(): void {
  if (!musicOn || musicPlaying || musicStarting) return;
  musicStarting = true;
  startElementChapter(musicChapter, 0);
}

export function startMusic(): void {
  if (!musicOn || musicPlaying || musicStarting || musicVoice) return;
  if (!ctx || ctx.state !== "running") {
    // No running WebAudio context (autoplay blocked / old TV browser):
    // try the element; if that is blocked too the TV prompt stays up
    // and the next remote OK / click retries via unlockAudio.
    startMusicElement();
    return;
  }
  musicStarting = true;
  const generation = musicGeneration;
  void (async () => {
    const next = await loadNextAvailable(musicChapter);
    musicStarting = false;
    if (generation !== musicGeneration || !musicOn || musicPlaying || musicVoice) return;
    if (!next) {
      // No chapter files yet: stay silent, prompt up, retry on a
      // later gesture (missing chapters are remembered for a minute).
      setMusicPlaying(false);
      notifyMusic();
      return;
    }
    if ("decodeFailed" in next) {
      startMusicElement();
      return;
    }
    if (!playChapterVoice(next.chapter, next.buffer, 0.8, generation)) {
      musicChapter = next.chapter;
      startMusicElement();
    }
  })();
}

export function stopMusic(): void {
  musicGeneration += 1;
  musicStarting = false;
  window.clearTimeout(musicTimer);
  window.clearInterval(elementTimer);
  elementFading = false;
  const voice = musicVoice;
  musicVoice = null;
  try {
    voice?.source.stop();
  } catch {
    /* ignore */
  }
  musicElements.forEach((el) => {
    try { el.pause(); } catch { /* ignore */ }
  });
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
