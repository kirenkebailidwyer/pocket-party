/* Older smart-TV browsers (Hisense VIDAA etc. ship Chromium years behind
   phones). These guards run before the app so a missing modern API can
   never blank the screen at boot. Each is a no-op on modern browsers. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const g = globalThis as any;

if (!g.queueMicrotask) g.queueMicrotask = (cb: () => void) => { Promise.resolve().then(cb).catch((e: unknown) => setTimeout(() => { throw e; }, 0)); };
if (!Object.fromEntries) Object.fromEntries = (entries: Iterable<readonly [PropertyKey, unknown]>) => { const o: Record<PropertyKey, unknown> = {}; for (const [k, v] of entries as any) o[k] = v; return o; };
if (!(Object as any).hasOwn) (Object as any).hasOwn = (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k);

function atImpl(this: any, index: number) { const len = this.length >>> 0; const i = Math.trunc(index) || 0; const k = i >= 0 ? i : len + i; return k < 0 || k >= len ? undefined : this[k]; }
if (!Array.prototype.at) Object.defineProperty(Array.prototype, "at", { value: atImpl, writable: true, configurable: true });
if (!(String.prototype as any).at) Object.defineProperty(String.prototype, "at", { value: atImpl, writable: true, configurable: true });
if (!Array.prototype.flat) Object.defineProperty(Array.prototype, "flat", { value: function (this: any[], depth = 1) { const out: any[] = []; const walk = (a: any[], d: number) => { for (const x of a) { if (Array.isArray(x) && d > 0) walk(x, d - 1); else out.push(x); } }; walk(this, depth); return out; }, writable: true, configurable: true });
if (!Array.prototype.flatMap) Object.defineProperty(Array.prototype, "flatMap", { value: function (this: any[], fn: any, thisArg?: any) { return this.map(fn, thisArg).flat(); }, writable: true, configurable: true });
if (!(Array.prototype as any).findLast) Object.defineProperty(Array.prototype, "findLast", { value: function (this: any[], fn: any, thisArg?: any) { for (let i = this.length - 1; i >= 0; i--) if (fn.call(thisArg, this[i], i, this)) return this[i]; return undefined; }, writable: true, configurable: true });
if (!(String.prototype as any).replaceAll) Object.defineProperty(String.prototype, "replaceAll", { value: function (this: string, search: any, replacement: any) { if (search instanceof RegExp) { if (!search.global) throw new TypeError("replaceAll regex must be global"); return this.replace(search, replacement); } return this.split(String(search)).join(String(replacement)); }, writable: true, configurable: true });
if (!(String.prototype as any).matchAll) Object.defineProperty(String.prototype, "matchAll", { value: function (this: string, re: RegExp) { const flags = re.flags.includes("g") ? re.flags : re.flags + "g"; const rx = new RegExp(re.source, flags); const out: RegExpExecArray[] = []; let m: RegExpExecArray | null; while ((m = rx.exec(this)) !== null) { out.push(m); if (m[0] === "") rx.lastIndex++; } return out[Symbol.iterator](); }, writable: true, configurable: true });
if (!Promise.allSettled) Promise.allSettled = ((promises: Iterable<unknown>) => Promise.all(Array.from(promises as any, (p: any) => Promise.resolve(p).then((value: unknown) => ({ status: "fulfilled", value }), (reason: unknown) => ({ status: "rejected", reason }))))) as any;
if (!g.structuredClone) g.structuredClone = (value: unknown) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

try {
  const c = g.crypto;
  if (c && !c.randomUUID) {
    c.randomUUID = () => {
      const b = new Uint8Array(16);
      if (c.getRandomValues) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
      b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
      const h = Array.from(b, (x: number) => x.toString(16).padStart(2, "0")).join("");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    };
  }
} catch { /* crypto may be read-only; App also guards playerId */ }

if (!g.ResizeObserver) {
  g.ResizeObserver = class {
    private cb: any; private els: Element[] = []; private onResize = () => this.fire();
    constructor(cb: any) { this.cb = cb; }
    observe(el: Element) { this.els.push(el); window.addEventListener("resize", this.onResize); setTimeout(() => this.fire(), 0); }
    unobserve(el: Element) { this.els = this.els.filter((e) => e !== el); }
    disconnect() { this.els = []; window.removeEventListener("resize", this.onResize); }
    private fire() { if (this.els.length) this.cb(this.els.map((target) => ({ target, contentRect: target.getBoundingClientRect() })), this); }
  };
}
if (typeof Element !== "undefined" && !(Element.prototype as any).replaceChildren) {
  (Element.prototype as any).replaceChildren = function (...nodes: any[]) { while (this.firstChild) this.removeChild(this.firstChild); for (const n of nodes) this.append(n); };
}
