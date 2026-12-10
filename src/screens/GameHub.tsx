// Winning screen flow: the sticker moment, then the Game Hub — on the
// phone: awards → graph → full time; on the TV (separate batch): graph →
// awards → full time, as before. Copied from the "Winning Screen
// Mock-up" space. The live game keeps only the sound control (mute, in
// the top row) and the Play again / Home actions — the mock-up's start
// overlay and its 5-button stage-jump / View-as / replay bar are preview
// chrome, not here.
import { useEffect, useMemo, useRef, useState } from "react";
import { press, sfx } from "../feedback.ts";
import {
  dealAwards,
  gameStats,
  money,
  standings,
  type AwardIcon,
  type AwardResult,
} from "../shared/awards.ts";
import { netWorth, type Seat, type Table } from "../shared/board.ts";
import { Confetti } from "./Table.tsx";

export const STICKER_MS = 4000;
export const GRAPH_MS = 4600;

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Inline 24×24 stroke icons for the eleven awards, as in the mock-up. */
export function AwardIconSvg({ icon, size = 24 }: { icon: AwardIcon; size?: number }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    width: size,
    height: size,
    "aria-hidden": true,
  };
  switch (icon) {
    case "book":
      return (<svg {...common}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 18V5.5M20 18H6.5A2.5 2.5 0 0 0 4 20.5" /></svg>);
    case "coins":
      return (<svg {...common}><circle cx="9" cy="9" r="5.5" /><path d="M14.5 5.6a5.5 5.5 0 1 1-5.9 8.9M9 6.5v5M7 8h4" /></svg>);
    case "rain":
      return (<svg {...common}><path d="M7 15a5 5 0 1 1 .9-9.9A6 6 0 0 1 19.5 7 4.2 4.2 0 0 1 18 15.3H7z" /><path d="M8 18l-1 2M12.5 18l-1 2M17 18l-1 2" /></svg>);
    case "city":
      return (<svg {...common}><path d="M4 21V8l6-4v17M10 21V11l7-2v12M2.5 21h19" /><path d="M6.5 8h.01M6.5 12h.01M6.5 16h.01M13.5 13h.01M13.5 17h.01" /></svg>);
    case "chest":
      return (<svg {...common}><path d="M3 10a9 6.5 0 0 1 18 0v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z" /><path d="M3 13h18M12 13v3.5" /><rect x="10.2" y="12" width="3.6" height="4" rx="0.8" /></svg>);
    case "gem":
      return (<svg {...common}><path d="M7 3h10l3.5 5.5L12 21 3.5 8.5z" /><path d="M3.5 8.5h17M12 21 8.5 8.5 12 3l3.5 5.5L12 21" /></svg>);
    case "globe":
      return (<svg {...common}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.7 2.6 4 5.7 4 9s-1.3 6.4-4 9c-2.7-2.6-4-5.7-4-9s1.3-6.4 4-9z" /></svg>);
    case "flame":
      return (<svg {...common}><path d="M12 3s1 2.8-.8 5.2C9.7 10.2 8 11.9 8 14.5A4.5 4.5 0 0 0 12.5 19 4.7 4.7 0 0 0 17 14.3c0-1.9-1-3.2-1.9-4.4-.4 1-.9 1.6-1.8 2.1.3-3-.4-6.4-1.3-9z" /><path d="M12 21a2.6 2.6 0 0 1-2.6-2.6c0-1.5 1-2.4 2.6-4 1.6 1.6 2.6 2.5 2.6 4A2.6 2.6 0 0 1 12 21z" /></svg>);
    case "star":
      return (<svg {...common}><path d="M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8L8 13.5 3.7 9.5l5.8-.7z" /></svg>);
    case "receipt":
      return (<svg {...common}><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21z" /><path d="M9 8h6M9 12h6" /></svg>);
    case "paw":
      return (<svg {...common}><path d="M12 12.5c2.9 0 5.5 2.3 5.5 5 0 1.6-1.2 2.5-2.8 2.5-1 0-1.7-.4-2.7-.4s-1.7.4-2.7.4c-1.6 0-2.8-.9-2.8-2.5 0-2.7 2.6-5 5.5-5z" /><circle cx="5.5" cy="10" r="1.6" /><circle cx="9.3" cy="6.6" r="1.7" /><circle cx="14.7" cy="6.6" r="1.7" /><circle cx="18.5" cy="10" r="1.6" /></svg>);
  }
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="#7a5200" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4z" /><path d="M7 5H4a1 1 0 0 0-1 1c0 2.2 1.8 4 4 4M17 5h3a1 1 0 0 1 1 1c0 2.2-1.8 4-4 4M12 14v3M8.5 20h7M12 17c-1.2 0-2 .9-2.2 3h4.4c-.2-2.1-1-3-2.2-3z" />
    </svg>
  );
}

function HubHead({ sub, step, tv = false }: { sub: string; step: 1 | 2 | 3; tv?: boolean }) {
  return (
    <div className="hub-head">
      <p className="hub-title">Game Hub</p>
      <p className="hub-sub">{sub}</p>
      <div className="hub-steps">
        {tv ? (
          <>
            <span className={step === 1 ? "on" : ""}>1 · Graph</span>
            <span className={step === 2 ? "on" : ""}>2 · Awards</span>
            <span className={step === 3 ? "on" : ""}>3 · Full time</span>
          </>
        ) : (
          <>
            <span className={step === 1 ? "on" : ""}>1 · Awards</span>
            <span className={step === 2 ? "on" : ""}>2 · Graph</span>
            <span className={step === 3 ? "on" : ""}>3 · Full time</span>
          </>
        )}
      </div>
    </div>
  );
}

/** The money graph, drawn from the real worthLog lines. Animated (2.4s
 *  per line, staggered 0.15s) on the graph stage; full lines, no animation,
 *  on the full-time screen. No speech bubbles on the graph — just lines. */
export function HubGraph({ seats, goal, animate }: { seats: Seat[]; goal: number; animate: boolean }) {
  const series = seats.map((seat) => (seat.worthLog?.length ? seat.worthLog : [seat.cash]));
  const len = Math.max(1, ...series.map((row) => row.length));
  const W = 340;
  const H = 218;
  const L = 34;
  const R = 8;
  const T = 12;
  const B = 22;
  const maxVal = Math.max(goal, ...series.flat(), 1);
  // Grid top is a round 2000 multiple, so the gridlines land on 0 / 1k /
  // 2k / … and the goal line sits between them.
  const maxV = Math.max(2000, Math.ceil(maxVal / 2000) * 2000);
  const X = (i: number) => (len === 1 ? W / 2 : L + ((W - L - R) * i) / (len - 1));
  const Y = (v: number) => T + (H - T - B) * (1 - v / maxV);
  const fmt = (v: number) => (v === 0 ? "0" : `${(v / 1000).toString().replace(/\.0$/, "")}k`);
  const labelStep = Math.max(1, Math.round((len - 1) / 4));
  const labelIdx: number[] = [];
  for (let i = 0; i < len; i += labelStep) labelIdx.push(i);
  if (labelIdx[labelIdx.length - 1] !== len - 1) labelIdx.push(len - 1);
  return (
    <div className="hub-card">
      <h3>Net worth, round by round</h3>
      <p className="hub-csub">Every player&apos;s money across the whole game. First to the {money(goal)} goal line wins.</p>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Line graph of each player's net worth" data-testid="hub-graph-svg">
        {[0, 1, 2, 3, 4].map((step) => {
          const v = (maxV / 4) * step;
          return (
            <g key={step}>
              <line x1={L} y1={Y(v)} x2={W - R} y2={Y(v)} stroke="#e4dcc0" strokeWidth="1" />
              <text x={L - 5} y={Y(v) + 3.5} fontSize="8.5" fill="#98a29b" textAnchor="end" fontWeight="600">{fmt(v)}</text>
            </g>
          );
        })}
        <line x1={L} y1={Y(goal)} x2={W - R} y2={Y(goal)} stroke="#e7b93c" strokeWidth="1.6" strokeDasharray="5 4" />
        <text x={L + 4} y={Y(goal) - 5} fontSize="8.5" fill="#b8860b" textAnchor="start" fontWeight="800">GOAL {money(goal)}</text>
        {labelIdx.map((i) => (
          <text key={i} x={X(i)} y={H - 6} fontSize="8.5" fill="#98a29b" textAnchor="middle" fontWeight="600">R{i}</text>
        ))}
        {series.map((row, idx) => {
          const pts = row.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
          const last = row[row.length - 1] ?? 0;
          return (
            <g key={seats[idx]?.id ?? idx}>
              <polyline
                className={animate ? "hub-line" : undefined}
                points={pts}
                fill="none"
                stroke={seats[idx]?.hue ?? "#fff"}
                strokeWidth={idx === 0 ? 3 : 2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
                pathLength={1}
                style={animate ? { animationDelay: `${idx * 0.15}s` } : undefined}
              />
              <circle
                className={animate ? "hub-dot" : undefined}
                cx={X(row.length - 1)}
                cy={Y(last)}
                r="3.6"
                fill={seats[idx]?.hue ?? "#fff"}
                stroke="#fff"
                strokeWidth="1.4"
                style={animate ? { animationDelay: `${2.4 + idx * 0.15}s` } : undefined}
              />
            </g>
          );
        })}
      </svg>
      <div className="hub-legend">
        {seats.map((seat) => (
          <span className="hub-li" key={seat.id}>
            <span className="hub-dot-legend" style={{ background: seat.hue }} />
            {seat.name} <span className="hub-lv">{money(seat.worthLog?.at(-1) ?? seat.cash)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function AwardCard({
  award,
  index,
  behind,
  swish,
  deal,
  stamped,
}: {
  award: AwardResult;
  index: number;
  behind: 0 | 1 | 2;
  swish: boolean;
  deal: boolean;
  stamped: boolean;
}) {
  const cls = `hub-acard${behind === 1 ? " behind1" : behind === 2 ? " behind2" : ""}${swish ? " swish" : ""}${deal ? " hub-deal" : ""}`;
  return (
    <div className={cls} style={{ zIndex: 10 - index }} data-testid="award-card" data-award={award.def.id}>
      <div className="hub-aband" style={{ background: award.def.color }}>
        <div className="hub-aicon"><AwardIconSvg icon={award.def.icon} size={34} /></div>
        <p className="hub-aname">{award.def.name}</p>
        <div className="hub-awhat">{award.def.what}</div>
      </div>
      <div className="hub-abody">
        <p className="hub-await">And the award goes to…</p>
        {stamped ? (
          <div className="hub-stamp hub-slam" style={{ color: award.winner.hue }} data-testid="award-stamp">
            <div className="hub-sname">{award.winner.name}</div>
            <div className="hub-sscore">{award.score}</div>
          </div>
        ) : null}
      </div>
      <div className="hub-afoot">Monoparty · End-of-game awards</div>
    </div>
  );
}

type Stage = "sticker" | "graph" | "awards" | "full";

export function EndFlow({
  table,
  meId,
  tv = false,
  stickerOnly = false,
  busy = false,
  onPlayAgain,
  onHome,
}: {
  table: Table;
  meId: string;
  tv?: boolean;
  stickerOnly?: boolean;
  busy?: boolean;
  onPlayAgain: () => void;
  onHome: () => void;
}) {
  const winner = table.seats.find((seat) => seat.id === table.winnerId) ?? table.seats[0] ?? null;
  const isWinnerView = tv || (!!winner && meId === winner.id);
  const dealt = useMemo(() => dealAwards(table), [table]);
  const [stage, setStage] = useState<Stage>("sticker");
  const [card, setCard] = useState(-1);
  const [stamped, setStamped] = useState(false);
  const [gone, setGone] = useState<number[]>([]);
  const [confettiKey, setConfettiKey] = useState(0);
  const soundPlayed = useRef("");
  const goal = table.settings.goal;

  // Sticker sound + confetti: winner gets the fanfare + confetti, losers
  // get a descending tone and no confetti. (The YouTube winning sound
  // could not be fetched from this sandbox — see the batch report — so
  // the sticker uses the game's existing synth win fanfare for now.)
  useEffect(() => {
    if (stage !== "sticker") return;
    const key = `${table.winnerId}:${meId}:${tv}`;
    if (soundPlayed.current === key) return;
    soundPlayed.current = key;
    if (isWinnerView) sfx("win");
    else sfx("lose");
  }, [stage, table.winnerId, meId, tv, isWinnerView]);

  // Sticker auto-advance (~4s, as in the mock-up). Phone goes to the
  // awards first; the TV keeps the old graph-first order.
  useEffect(() => {
    if (stage !== "sticker" || stickerOnly) return;
    const id = window.setTimeout(() => setStage(tv ? "graph" : "awards"), reducedMotion() ? 1200 : STICKER_MS);
    return () => window.clearTimeout(id);
  }, [stage, stickerOnly, tv]);

  // Graph auto-advance (4600ms: the 2.4s draw + stagger, then a beat).
  // Phone: graph is second, so it goes to Full time. TV: graph is
  // first, so it goes to the awards.
  useEffect(() => {
    if (stage !== "graph") return;
    const id = window.setTimeout(() => setStage(tv ? "awards" : "full"), reducedMotion() ? 1200 : GRAPH_MS);
    return () => window.clearTimeout(id);
  }, [stage, tv]);

  // Awards deck: deal at 500ms, stamp at deal+2100ms, swish at deal+4200ms,
  // next card +4800ms; last card holds +3600ms, then the next stage
  // 400ms later — the graph on the phone, Full time on the TV.
  useEffect(() => {
    if (stage !== "awards") return;
    const timers: number[] = [];
    const reduced = reducedMotion();
    const gap = reduced ? 800 : 4800;
    const stampAt = reduced ? 120 : 2100;
    const swishAt = reduced ? 500 : 4200;
    const lastHold = reduced ? 700 : 3600;
    for (let i = 0; i < dealt.length; i += 1) {
      const dealAt = 500 + i * gap;
      timers.push(window.setTimeout(() => { setCard(i); setStamped(false); }, dealAt));
      timers.push(window.setTimeout(() => setStamped(true), dealAt + stampAt));
      if (i < dealt.length - 1) {
        timers.push(window.setTimeout(() => setGone((goneSoFar) => [...goneSoFar, i]), dealAt + swishAt));
      }
    }
    timers.push(window.setTimeout(() => setStage(tv ? "full" : "graph"), 500 + (dealt.length - 1) * gap + lastHold + 400));
    return () => { timers.forEach((id) => window.clearTimeout(id)); };
  }, [stage, dealt, tv]);

  // Confetti bursts again on entering Full time (winner's screen only).
  useEffect(() => {
    if (stage === "full" && isWinnerView) setConfettiKey((key) => key + 1);
  }, [stage, isWinnerView]);

  if (!winner) return null;
  const winnerWorth = netWorth(table, winner);
  const goalHit = (table.endNote ?? "").includes("reaches");
  const winnerSub = goalHit
    ? `First to the ${money(goal)} goal · net worth ${money(winnerWorth)}`
    : table.endNote || `Net worth ${money(winnerWorth)}`;
  const stickerTitle = isWinnerView
    ? (tv ? `${winner.name} wins the game!` : `You win, ${winner.name}!`)
    : `${winner.name} wins the game`;
  const stickerSub = isWinnerView ? winnerSub : `Hard luck — ${table.endNote || `${winner.name} won the game.`}`;

  return (
    <div className={`hub${tv ? " hub-tv" : " hub-phone"}${stage === "sticker" ? " hub-sticker-stage" : ""}`} data-testid="winner">
      {((stage === "sticker" || stage === "full") && isWinnerView) ? <Confetti key={confettiKey} /> : null}
      {stage === "sticker" ? (
        <div className="hub-sticker" data-testid="sticker-stage">
          <p className="hub-sticker-kicker">{tv ? "On the TV" : "Game over"}</p>
          {tv ? <div><span className="hub-sticker-badge">TV mode · Winner sticker</span></div> : null}
          <div className="hub-sticker-frame hub-pop">
            <img
              data-testid="sticker-img"
              src={isWinnerView ? "/sticker-winner.png" : "/sticker-looser.png"}
              alt={isWinnerView ? "Winner sticker — character popping champagne under a red WINNER banner" : "Looser sticker — character looking sad, holding an empty glass, under a red LOOSER banner"}
            />
          </div>
          <p className="hub-sticker-title">{stickerTitle}</p>
          <p className="hub-sticker-sub">{stickerSub}</p>
          {stickerOnly ? (
            <div className="hub-final-actions">
              <button type="button" className="hub-btn hub-btn-gold" data-testid="play-again" disabled={busy} onClick={() => { press(); onPlayAgain(); }}>Play again</button>
              <button type="button" className="hub-btn hub-btn-ghost" onClick={() => { press(); onHome(); }}>Home</button>
            </div>
          ) : (
            <p className="hub-next-hint">Next, the Game Hub <span className="hub-arr">↓</span></p>
          )}
        </div>
      ) : stage === "graph" ? (
        <div className="hub-stage" data-testid="hub-graph">
          <HubHead sub="The money graph" step={tv ? 1 : 2} tv={tv} />
          <HubGraph seats={table.seats} goal={goal} animate />
          <p className="hub-next-hint">{tv ? "The awards are up next" : "Full time is up next"} <span className="hub-arr">↓</span></p>
        </div>
      ) : stage === "awards" ? (
        <div className="hub-stage" data-testid="hub-awards">
          <HubHead sub="The awards" step={tv ? 2 : 1} tv={tv} />
          <p className="hub-award-count">Award {Math.max(1, card + 1)} of {dealt.length}</p>
          <div className="hub-deck">
            {dealt.map((award, i) => (
              <AwardCard
                key={award.def.id}
                award={award}
                index={i}
                behind={i <= Math.max(card, 0) ? 0 : i - Math.max(card, 0) === 1 ? 1 : 2}
                swish={gone.includes(i)}
                deal={i === card}
                stamped={i === card && stamped}
              />
            ))}
          </div>
          <p className="hub-next-hint">Three awards, picked at random from the full set of eleven</p>
        </div>
      ) : (
        <div className="hub-stage hub-scroll" data-testid="hub-fulltime">
          <HubHead sub="Full time" step={3} tv={tv} />
          <div className="hub-winner-banner" data-testid="winner-banner">
            <div className="hub-trophy" aria-hidden="true"><TrophyIcon /></div>
            <div>
              <div className="hub-wb-name">{winner.name} wins!</div>
              <div className="hub-wb-sub">{winnerSub} · {table.lap} {table.lap === 1 ? "round" : "rounds"}</div>
            </div>
          </div>

          <p className="hub-sec-title">The money graph</p>
          <HubGraph seats={table.seats} goal={goal} animate={false} />

          <p className="hub-sec-title">Tonight&apos;s awards</p>
          <div className="hub-mini-awards">
            {dealt.map((award) => (
              <div className="hub-mini-award" key={award.def.id}>
                <div className="hub-micon" style={{ background: award.def.color }}><AwardIconSvg icon={award.def.icon} size={21} /></div>
                <div>
                  <div className="hub-mname">{award.def.name}</div>
                  <div className="hub-mwhat">{award.def.what}</div>
                </div>
                <div className="hub-mwinner">
                  <div className="hub-mw" style={{ color: award.winner.hue }}>{award.winner.name}</div>
                  <div className="hub-ms">{award.score}</div>
                </div>
              </div>
            ))}
          </div>

          <p className="hub-sec-title">Final standings</p>
          <div className="hub-standings" data-testid="standings">
            {standings(table).map((seat, i) => (
              <div className="hub-srow" key={seat.id}>
                <span className="hub-pos">{i + 1}</span>
                <span className="hub-pdot" style={{ background: seat.hue }}>{seat.name[0]}</span>
                <span>
                  <span className="hub-pname">{seat.name}</span><br />
                  <span className="hub-pdetail">{money(seat.cash)} cash · {seat.chestWins ?? 0} chest {seat.chestWins === 1 ? "win" : "wins"}</span>
                </span>
                <span className="hub-ptotal">{money(netWorth(table, seat))}</span>
              </div>
            ))}
          </div>

          <p className="hub-sec-title">Game stats</p>
          <div className="hub-stat-grid" data-testid="game-stats">
            {gameStats(table).map((stat) => (
              <div className="hub-stat-tile" key={stat.label}>
                <div className="hub-sv">{stat.value}</div>
                <div className="hub-sl">{stat.label}</div>
              </div>
            ))}
          </div>

          <div className="hub-final-actions">
            <button type="button" className="hub-btn hub-btn-gold" data-testid="play-again" disabled={busy} onClick={() => { press(); onPlayAgain(); }}>Play again</button>
            <button type="button" className="hub-btn hub-btn-ghost" onClick={() => { press(); onHome(); }}>Home</button>
          </div>
        </div>
      )}
    </div>
  );
}
