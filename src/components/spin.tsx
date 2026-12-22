import { useEffect, useState } from "react";
import { GOLD_PRIZES, SPACES, SPIN_SECTIONS, type Table } from "../shared/board";
import { sfx } from "../feedback";

// Spin or Cash, contained in the board centre inside the property ring.
// Same sticker feel as the board: cream, thick dark outlines, chunky
// rounded shapes, saturated flat colours, offset sticker shadows.
const WHEEL_ORDER = [4, 5, 6, 1, 2, 3, 0]; // gold top, then alternating red/white
const SYMBOLS = ["+£350", "£50→", "×2", "🐾", "★", "×2↓", "⌂+"];
const SHORT = ["CASH", "PAY EACH", "×2 RENT", "WALKIES", "GOLD", "×2 PAID", "FREE BUILD"];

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
    <div className={`spin-centre${big ? " is-big" : ""}`} data-testid="spin-centre" data-stage={stage}>
      <div className="spin-sign">SPIN <span>or</span> CASH</div>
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
              <span key={stage === "choice" ? cycle : "gold"}>{shownGold.label}</span>
            </div>
            <small>{stage === "choice" ? "top prize" : gold.detail}</small>
          </div>
          <p className="spin-who">{seat.name}’s choice</p>
        </>
      )}
      {(stage === "wheel" || stage === "result" || stage === "pick") && (
        <div className="spin-wheel-wrap">
          <svg className="spin-wheel" viewBox="0 0 200 200" role="img" aria-label="Spin or Cash wheel">
            {WHEEL_ORDER.map((sectionIndex, pos) => {
              const section = SPIN_SECTIONS[sectionIndex];
              const a0 = -Math.PI / 2 + (pos - 0.5) * ((2 * Math.PI) / 7);
              const a1 = -Math.PI / 2 + (pos + 0.5) * ((2 * Math.PI) / 7);
              const mid = (a0 + a1) / 2;
              const tx = 100 + 66 * Math.cos(mid);
              const ty = 100 + 66 * Math.sin(mid);
              const fill = section.kind === "gold" ? "#ffc247" : section.kind === "red" ? "#e03131" : "#fff6dd";
              const ink = section.kind === "red" ? "#fff6dd" : "#1c1424";
              return (
                <g key={section.id}>
                  <path d={wedge(100, 100, 92, a0, a1)} fill={fill} stroke="#1c1424" strokeWidth="3" />
                  <text x={tx} y={ty - 4} textAnchor="middle" fontSize="17" fontWeight="900" fill={ink}>{SYMBOLS[sectionIndex]}</text>
                  <text x={tx} y={ty + 10} textAnchor="middle" fontSize="7.1" fontWeight="900" fill={ink}>{SHORT[sectionIndex]}</text>
                </g>
              );
            })}
            <circle cx="100" cy="100" r="17" fill="#167abf" stroke="#1c1424" strokeWidth="3" />
            <text x="100" y="106" textAnchor="middle" fontSize="13" fontWeight="900" fill="#fff6dd">★</text>
          </svg>
          <div
            className={`spin-arrow${stage === "wheel" ? " is-spinning" : ""}`}
            style={stage === "wheel" ? undefined : { transform: `rotate(${resultAngle}deg)` }}
          />
          {Array.from({ length: 14 }, (_, i) => (
            <i
              key={i}
              className="spin-bulb"
              style={{
                left: `${50 + 49 * Math.cos((i / 14) * 2 * Math.PI - Math.PI / 2)}%`,
                top: `${50 + 49 * Math.sin((i / 14) * 2 * Math.PI - Math.PI / 2)}%`,
                animationDelay: `${i * 0.09}s`,
              }}
            />
          ))}
        </div>
      )}
      {stage === "wheel" && <p className="spin-who">Gold prize: {gold.label} — press STOP!</p>}
      {stage === "result" && (
        <div className={`spin-result${spin.happy ? " is-happy" : " is-sad"}`} data-testid="spin-result">
          <img src={spin.happy ? "/announcer/01.webp" : "/announcer/03.webp"} alt={spin.happy ? "Happy banker" : "Sad banker"} />
          <strong>{spin.message.replace(/^Spin or Cash: /, "")}</strong>
        </div>
      )}
      {stage === "pick" && (
        <p className="spin-who">
          {seat.name}: choose a property for your {spin.pickKind === "super" ? "super extension" : "free build"}
          {table.tv ? " — on your phone" : ""}
        </p>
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
