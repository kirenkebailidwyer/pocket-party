import { useEffect, useRef, useState } from "react";
import { GOLD_PRIZES, SPACES, SPIN_SECTIONS, goldReel, type Table } from "../shared/board";
import { sfx } from "../feedback";

// Cash or Spin, in the board centre. The title sign fully covers the
// baked-in MONOPARTY sign (measured red bbox 15.4-85.1% x 16.5-28.8%
// of the board; overlay sits a little lower at 13.8%/15.4%, 73% x
// 14.2% (overlay inset by board border, so oversized to cover) so no logo peeks at any edge — same geometry as AUCTION) and the game
// itself sits in an announcement-style box below it: rounded, thick
// dark outline, translucent so the board scene shows through, with a
// clear gap between the box and the property tiles all round.
const WHEEL_ORDER = [4, 5, 6, 1, 2, 3, 0]; // gold top, then alternating red/white
const SYMBOLS = ["£350", "£50→", "×2", "🔒", "★", "×2↓", "⌂+"];
const SHORT: string[][] = [["CASH"], ["PAY", "EACH"], ["RENT", "×2"], ["JAIL"], ["GOLD"], ["RENT", "PAID"], ["FREE", "BUILD"]];
// Gold section shows the selected prize, not just "GOLD".
const GOLD_FACE: Record<string, { symbol: string; label: string[] }> = {
  rentShield: { symbol: "🛡", label: ["RENT", "SHIELD 5"] },
  cash500: { symbol: "+£500", label: ["GOLD", "CASH"] },
  super: { symbol: "★+250", label: ["SUPER", "EXT."] },
  stealShield: { symbol: "🛡", label: ["STEAL", "SHIELD 5"] },
  cash1000: { symbol: "+£1,000", label: ["GOLD", "CASH"] },
  walkiesCard: { symbol: "🗝", label: ["GET OUT", "OF JAIL"] },
};
const BULBS = 21; // three per section, all the way round the rim
const ARROW_MS = 1400; // one arrow revolution; bulbs chase in sync

function wedge(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  return `M ${cx} ${cy} L ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)} Z`;
}

export function SpinCentre({ table, big }: { table: Table; big?: boolean }) {
  const spin = table.spin;
  const seat = spin ? table.seats.find((s) => s.id === spin.seatId) : null;
  const [cycle, setCycle] = useState(0);
  const stage = spin?.stage;

  // Choice: top-prize window cycles. Wheel: a tick as the arrow passes
  // each section (1.4s revolution / 7 sections). Landing: ticks slow
  // down with the arrow until it stops on the result.
  useEffect(() => {
    if (stage === "choice") {
      const id = window.setInterval(() => setCycle((c) => c + 1), 150);
      return () => window.clearInterval(id);
    }
    if (stage === "wheel") {
      const id = window.setInterval(() => sfx("tick"), ARROW_MS / 7);
      return () => window.clearInterval(id);
    }
    if (stage === "landing") {
      let delay = 200;
      let timer = 0;
      const step = () => {
        sfx("tick");
        delay = Math.min(650, delay * 1.45);
        timer = window.setTimeout(step, delay);
      };
      timer = window.setTimeout(step, delay);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [stage]);

  // Gold selector = Party Chest prize reel exactly: same goldReel()
  // easing/cycles/duration, tick on each step, ding when it lands.
  const [goldElapsed, setGoldElapsed] = useState(0);
  const goldStart = useRef(0);
  const goldHeard = useRef(-1);
  const goldDinged = useRef(false);
  useEffect(() => {
    if (stage !== "gold") return undefined;
    goldStart.current = performance.now();
    goldHeard.current = -1;
    goldDinged.current = false;
    setGoldElapsed(0);
    const id = window.setInterval(() => setGoldElapsed(performance.now() - goldStart.current), 40);
    return () => window.clearInterval(id);
  }, [stage]);
  const reel = stage === "gold" && spin ? goldReel(goldElapsed, spin.gold) : null;
  useEffect(() => {
    if (!reel) return;
    if (!reel.done && reel.step !== goldHeard.current) {
      if (goldHeard.current >= 0) sfx("tick");
      goldHeard.current = reel.step;
    }
    if (reel.done && !goldDinged.current) {
      goldDinged.current = true;
      sfx("ding");
    }
  }, [reel]);

  useEffect(() => {
    if (stage === "result" && spin) sfx(spin.happy ? "win" : "lose");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  if (!spin || !seat) return null;
  const gold = GOLD_PRIZES[spin.gold] ?? GOLD_PRIZES[0];
  const shownGold = stage === "choice" ? GOLD_PRIZES[cycle % GOLD_PRIZES.length] : gold;
  const reelGold = reel ? (GOLD_PRIZES[reel.value] ?? gold) : shownGold;
  const reelNext = reel ? (GOLD_PRIZES[reel.next] ?? gold) : shownGold;
  const resultAngle = spin.result != null ? WHEEL_ORDER.indexOf(spin.result) * (360 / 7) : 0;

  return (
    <div className={`spin-overlay${big ? " is-big" : ""}`}>
      {stage !== "collect" && (
        <div className="spin-sign" data-testid="spin-sign">CASH OR SPIN</div>
      )}
      {stage !== "result" && (
      <div className="spin-centre" data-testid="spin-centre" data-stage={stage}>
        {stage === "collect" && (
          <div className="spin-collect">
            <img src="/announcer/01.webp" alt="" />
            <strong>{seat.name} lands on Go</strong>
            <b>+£200</b>
          </div>
        )}
        {(stage === "choice" || stage === "gold") && (
          <>
            <p className="spin-explain">
              {stage === "choice"
                ? "Select the top prize, then test your luck on the spinner — or take your cash and move on"
                : "Your gold prize is…"}
            </p>
            <div className={`spin-reel${stage === "gold" && reel?.done ? " is-revealing" : ""}`} data-testid="spin-reel">
              <div className="spin-reel-window">
                {stage === "gold" && reel ? (
                  <div className="spin-reel-strip" style={{ transform: `translateY(${-reel.shift * 100}%)` }}>
                    <span style={reelGold.label.length > 12 ? { fontSize: "clamp(13px,3.9cqw,40px)" } : undefined}>{reel.done ? gold.label : reelGold.label}</span>
                    <span style={reelNext.label.length > 12 ? { fontSize: "clamp(13px,3.9cqw,40px)" } : undefined}>{reelNext.label}</span>
                  </div>
                ) : (
                  <span key={cycle} style={shownGold.label.length > 12 ? { fontSize: "clamp(13px,3.9cqw,40px)" } : undefined}>{shownGold.label}</span>
                )}
              </div>
              <small>{stage === "choice" ? "top prize" : reel?.done ? gold.detail : " "}</small>
            </div>
            <p className="spin-who">{seat.name}’s choice</p>
          </>
        )}
        {(stage === "wheel" || stage === "landing" || stage === "flash" || stage === "pick") && (
          <div className="spin-wheel-wrap">
            <svg className="spin-wheel" viewBox="0 0 200 200" role="img" aria-label="Cash or Spin wheel">
              <defs>
                <radialGradient id="spin-gold" cx="50%" cy="38%" r="75%">
                  <stop offset="0%" stopColor="#ffe08a" />
                  <stop offset="100%" stopColor="#f5a623" />
                </radialGradient>
                <radialGradient id="spin-red" cx="50%" cy="38%" r="75%">
                  <stop offset="0%" stopColor="#f2554d" />
                  <stop offset="100%" stopColor="#c81e1e" />
                </radialGradient>
                <radialGradient id="spin-cream" cx="50%" cy="38%" r="75%">
                  <stop offset="0%" stopColor="#fffdf4" />
                  <stop offset="100%" stopColor="#f3e3bd" />
                </radialGradient>
              </defs>
              <circle cx="100" cy="100" r="97" fill="#1c1424" />
              <circle cx="100" cy="100" r="93" fill="#fff6dd" />
              {WHEEL_ORDER.map((sectionIndex, pos) => {
                const section = SPIN_SECTIONS[sectionIndex];
                const a0 = -Math.PI / 2 + (pos - 0.5) * ((2 * Math.PI) / 7);
                const a1 = -Math.PI / 2 + (pos + 0.5) * ((2 * Math.PI) / 7);
                const fill = section.kind === "gold" ? "url(#spin-gold)" : section.kind === "red" ? "url(#spin-red)" : "url(#spin-cream)";
                const ink = section.kind === "red" ? "#fff6dd" : "#1c1424";
                const face = section.kind === "gold" ? (GOLD_FACE[gold.id] ?? { symbol: "★", label: ["GOLD"] }) : null;
                const symbol = face ? face.symbol : SYMBOLS[sectionIndex];
                const lines = face ? face.label : SHORT[sectionIndex];
                const longSymbol = symbol.length >= 4;
                return (
                  <g key={section.id} data-testid={section.kind === "gold" ? "gold-section" : undefined} data-gold-prize={section.kind === "gold" ? gold.id : undefined}>
                    <path className={stage === "flash" && spin.result === sectionIndex ? "spin-wedge is-flashing" : "spin-wedge"} data-section={section.id} d={wedge(100, 100, 89, a0, a1)} fill={fill} stroke="#1c1424" strokeWidth="3" strokeLinejoin="round" />
                    {/* Face drawn at the top, rotated into its wedge:
                        symbol in a sticker disc/pill near the rim, label
                        in two short lines nearer the hub. Everything
                        stays inside its own wedge, sleek and aligned. */}
                    <g transform={`rotate(${(pos * 360) / 7} 100 100)`}>
                      {longSymbol ? (
                        <rect className="spin-face-disc" x="82" y="20" width="36" height="18" rx="9" />
                      ) : (
                        <circle className="spin-face-disc" cx="100" cy="29" r="11.5" />
                      )}
                      {section.id === "doublerent" ? (
                        <g data-testid="symbol-doublerent" aria-label="House with 2x and green arrow down into it">
                          <polygon points="100,7 104.5,15 95.5,15" fill="#1fa85a" stroke="#1c1424" strokeWidth="1.6" strokeLinejoin="round" />
                          <rect x="98.2" y="2.5" width="3.6" height="6" fill="#1fa85a" stroke="#1c1424" strokeWidth="1.4" />
                          <polygon points="89,27 100,17 111,27" fill="#e03131" stroke="#1c1424" strokeWidth="2" strokeLinejoin="round" />
                          <rect x="92" y="27" width="16" height="11" fill="#fff6dd" stroke="#1c1424" strokeWidth="2" />
                          <text x="100" y="35.8" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#1c1424">2×</text>
                        </g>
                      ) : section.id === "doublepaid" ? (
                        <g data-testid="symbol-doublepaid" aria-label="Green cash note with red 2x">
                          <rect x="84" y="20" width="32" height="18" rx="3" fill="#1fa85a" stroke="#1c1424" strokeWidth="2.2" />
                          <circle cx="100" cy="29" r="6.5" fill="#aadec0" stroke="#1c1424" strokeWidth="1.6" />
                          <text x="100" y="33.2" textAnchor="middle" fontSize="10" fontWeight="900" fill="#e03131">2×</text>
                        </g>
                      ) : (
                        <text className="spin-face-symbol" x="100" y={longSymbol ? 32.6 : 33.6} textAnchor="middle" fontSize={longSymbol ? "10" : "13"} fill="#1c1424">{symbol}</text>
                      )}
                      {lines.map((line, li) => (
                        <text key={line} className="spin-face-label" x="100" y={lines.length === 1 ? 55 : li === 0 ? 50 : 60.5} textAnchor="middle" fontSize="7.4" fill={ink}>{line}</text>
                      ))}
                    </g>
                  </g>
                );
              })}
              <circle cx="100" cy="100" r="18" fill="url(#spin-gold)" stroke="#1c1424" strokeWidth="3.5" />
              <text x="100" y="107" textAnchor="middle" fontSize="14" fontWeight="900" fill="#1c1424">★</text>
            </svg>
            <svg
              className={`spin-arrow${stage === "wheel" ? " is-spinning" : stage === "landing" ? " is-landing" : ""}`}
              viewBox="0 0 200 200"
              aria-hidden="true"
              style={stage === "wheel" ? undefined : stage === "landing" ? ({ "--land-angle": `${resultAngle}deg` } as React.CSSProperties) : { transform: `rotate(${resultAngle}deg)` }}
            >
              {/* Golden arrow: shaft from the hub, head pointing out at
                  the section it is passing, dark sticker outline. */}
              <polygon
                points="94,100 106,100 104,34 114,34 100,6 86,34 96,34"
                fill="#ffc247"
                stroke="#1c1424"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <circle cx="100" cy="100" r="7" fill="#e03131" stroke="#1c1424" strokeWidth="3" />
            </svg>
            {Array.from({ length: BULBS }, (_, i) => (
              <i
                key={i}
                className={`spin-bulb${stage === "wheel" ? " is-chasing" : stage === "landing" ? " is-landing" : stage === "flash" ? " is-flashing" : ""}`}
                style={{
                  left: `${50 + 49.5 * Math.cos((i / BULBS) * 2 * Math.PI - Math.PI / 2)}%`,
                  top: `${50 + 49.5 * Math.sin((i / BULBS) * 2 * Math.PI - Math.PI / 2)}%`,
                  animationDelay: `${((i / BULBS - 1) * ARROW_MS) / 1000}s`,
                }}
              />
            ))}
          </div>
        )}
        {(stage === "wheel" || stage === "landing" || stage === "flash") && <p className="spin-who">{stage === "wheel" ? `Gold prize: ${gold.label} — press STOP!` : stage === "landing" ? "Slowing down…" : " "}</p>}
        {stage === "pick" && (
          <p className="spin-who">
            {seat.name}: choose a property for your {spin.pickKind === "super" ? "super extension" : "free build"}
            {table.tv ? " — on your phone" : ""}
          </p>
        )}
      </div>
      )}
      {stage === "result" && (
        // Exactly the picture-announcement box (.announce): same size,
        // position and font size as every other announcement.
        <div className="announce spin-result" data-testid="spin-result">
          <span className="announcer-wrap">
            <img className="announcer" src={spin.happy ? "/announcer/01.webp" : "/announcer/03.webp"} alt={spin.happy ? "Happy banker" : "Sad banker"} />
          </span>
          <p className="bubble">
            <span>{spin.message.replace(/^Spin or Cash: /, "")}</span>
          </p>
        </div>
      )}
    </div>
  );
}

export function effectChips(table: Table, seatId: string): string[] {
  const seat = table.seats.find((s) => s.id === seatId);
  if (!seat) return [];
  const chips: string[] = [];
  if ((seat.rentShield ?? 0) > 0) chips.push(`🛡 rent ${seat.rentShield}`);
  if ((seat.stealShield ?? 0) > 0) chips.push(`🛡 steal ${seat.stealShield}`);
  if ((seat.doubleRent ?? 0) > 0) chips.push(`×2 rent ${seat.doubleRent}`);
  if (seat.doublePaid) chips.push("×2 paid");
  if ((seat.walkiesCards ?? 0) > 0) chips.push(`🗝 jail card ×${seat.walkiesCards}`);
  SPACES.forEach((space, i) => {
    if (table.lots[i]?.owner === seatId && (table.lots[i]?.super ?? 0) > 0) chips.push(`★ ${space.name}`);
  });
  return chips;
}
