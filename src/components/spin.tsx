import { useEffect, useState } from "react";
import { GOLD_PRIZES, SPACES, SPIN_SECTIONS, type Table } from "../shared/board";
import { sfx } from "../feedback";

// Cash or Spin, in the board centre. The title sign fully covers the
// baked-in MONOPARTY sign (measured red bbox 15.4-85.1% x 16.5-28.8%
// of the board; overlay sits a little lower at 13.8%/15.4%, 73% x
// 14.2% (overlay inset by board border, so oversized to cover) so no logo peeks at any edge — same geometry as AUCTION) and the game
// itself sits in an announcement-style box below it: rounded, thick
// dark outline, translucent so the board scene shows through, with a
// clear gap between the box and the property tiles all round.
const WHEEL_ORDER = [4, 5, 6, 1, 2, 3, 0]; // gold top, then alternating red/white
const SYMBOLS = ["£350", "£50→", "×2", "🐾", "★", "×2↓", "⌂+"];
const SHORT: string[][] = [["CASH"], ["PAY", "EACH"], ["RENT", "×2"], ["WALKIES"], ["GOLD"], ["RENT", "PAID"], ["FREE", "BUILD"]];
// Gold section shows the selected prize, not just "GOLD".
const GOLD_FACE: Record<string, { symbol: string; label: string[] }> = {
  rentShield: { symbol: "🛡", label: ["RENT", "SHIELD 5"] },
  cash500: { symbol: "+£500", label: ["GOLD", "CASH"] },
  super: { symbol: "★+250", label: ["SUPER", "EXT."] },
  stealShield: { symbol: "🛡", label: ["STEAL", "SHIELD 5"] },
  cash1000: { symbol: "+£1,000", label: ["GOLD", "CASH"] },
  walkiesCard: { symbol: "🐾", label: ["WALKIES", "CARD"] },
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

  useEffect(() => {
    if (stage !== "choice" && stage !== "gold" && stage !== "wheel") return;
    const stepMs = stage === "wheel" ? 110 : 150;
    const id = window.setInterval(() => {
      setCycle((c) => c + 1);
      sfx("tick");
    }, stepMs);
    return () => window.clearInterval(id);
  }, [stage]);

  useEffect(() => {
    if (stage === "result" && spin) sfx(spin.happy ? "win" : "lose");
    if (stage === "gold") sfx("shuffle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  if (!spin || !seat) return null;
  const gold = GOLD_PRIZES[spin.gold] ?? GOLD_PRIZES[0];
  const shownGold = stage === "choice" ? GOLD_PRIZES[cycle % GOLD_PRIZES.length] : gold;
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
            <div className={`spin-reel${stage === "gold" ? " is-revealing" : ""}`} data-testid="spin-reel">
              <div className="spin-reel-window">
                <span key={stage === "choice" ? cycle : "gold"} style={shownGold.label.length > 12 ? { fontSize: "clamp(13px,3.9cqw,40px)" } : undefined}>{shownGold.label}</span>
              </div>
              <small>{stage === "choice" ? "top prize" : gold.detail}</small>
            </div>
            <p className="spin-who">{seat.name}’s choice</p>
          </>
        )}
        {(stage === "wheel" || stage === "pick") && (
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
                    <path d={wedge(100, 100, 89, a0, a1)} fill={fill} stroke="#1c1424" strokeWidth="3" strokeLinejoin="round" />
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
                      <text className="spin-face-symbol" x="100" y={longSymbol ? 32.6 : 33.6} textAnchor="middle" fontSize={longSymbol ? "10" : "13"} fill="#1c1424">{symbol}</text>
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
              className={`spin-arrow${stage === "wheel" ? " is-spinning" : ""}`}
              viewBox="0 0 200 200"
              aria-hidden="true"
              style={stage === "wheel" ? undefined : { transform: `rotate(${resultAngle}deg)` }}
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
                className={`spin-bulb${stage === "wheel" ? " is-chasing" : ""}`}
                style={{
                  left: `${50 + 49.5 * Math.cos((i / BULBS) * 2 * Math.PI - Math.PI / 2)}%`,
                  top: `${50 + 49.5 * Math.sin((i / BULBS) * 2 * Math.PI - Math.PI / 2)}%`,
                  animationDelay: `${((i / BULBS - 1) * ARROW_MS) / 1000}s`,
                }}
              />
            ))}
          </div>
        )}
        {stage === "wheel" && <p className="spin-who">Gold prize: {gold.label} — press STOP!</p>}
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
  if ((seat.walkiesCards ?? 0) > 0) chips.push(`🐾 card ×${seat.walkiesCards}`);
  SPACES.forEach((space, i) => {
    if (table.lots[i]?.owner === seatId && (table.lots[i]?.super ?? 0) > 0) chips.push(`★ ${space.name}`);
  });
  return chips;
}
