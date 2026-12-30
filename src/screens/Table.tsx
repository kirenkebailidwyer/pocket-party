import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { MutableRefObject } from "react";
import { ApiError, actTable, leaveRoom, pollTable, roomLink, shareOut, submitChestScore } from "../api.ts";
import { SpaceIcon } from "../components/board-art.tsx";
import { Cash, CashLine } from "../components/cash.tsx";
import { JoinQr } from "../components/qr.tsx";
import { MotionGate, MusicButton, MuteButton } from "../components/ui.tsx";
import { buzz, press, sfx } from "../feedback.ts";
import { GameRunner } from "../games/GameRunner.tsx";
import { needsMotionPermission, type MotionChoice, type MotionSample } from "../motion.ts";
import {
  CHEST_COUNT_MS,
  CHEST_PRIZE_HOLD_MS,
  CHEST_SPIN_MS,
  COUNTER_COLORS,
  GROUP_INK,
  GROUP_PALE,
  REACTIONS,
  SPACES,
  TURN_MS,
  buildChoices,
  counterInk,
  cardTargets,
  chestReel,
  faceOf,
  fortuneTitle,
  saleValue,
  spaceBand,
  spinChoices,
  netWorth,
  ownsSet,
  rentAmount,
  tradeableCount,
  spotCell,
  type ChestInstead,
  type ChatMsg,
  type Command,
  type Floor,
  type Move,
  type RoundCap,
  type SavedRoom,
  type Seat,
  type Space,
  type Table,
} from "../shared/board.ts";
import { DICE_3D, THROW_MS, type Flick } from "../dice/timing.ts";
import { ACTIVE_IDS, GAMES, preloadChestShots, type GameId } from "../shared/party.ts";
import { loadQuizSeen, loadSeen } from "../shared/quiz.ts";
import { SPELLING_SEEN_KEY } from "../shared/spelling.ts";
import { ControllerScreen } from "./Controller.tsx";
import { SpinCentre, effectChips } from "../components/spin.tsx";
import { EndFlow } from "./GameHub.tsx";

const BoardDie = DICE_3D
  ? lazy(() => import("../dice/board-die.tsx").then((mod) => ({ default: mod.BoardDie })))
  : null;

export function TableScreen({
  code,
  playerId,
  choice,
  onChoice,
  sample,
  live,
  onExit,
}: {
  code: string;
  playerId: string;
  choice: MotionChoice;
  onChoice: (choice: Exclude<MotionChoice, "unknown">) => void;
  sample: MutableRefObject<MotionSample>;
  live: boolean;
  onExit: () => void;
}) {
  const [room, setRoom] = useState<SavedRoom | null>(null);
  const [error, setError] = useState("");
  const [fatal, setFatal] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [focus, setFocus] = useState(-1);
  const [buildAt, setBuildAt] = useState(-1);
  const [clock, setClock] = useState(0);
  const [speakUntil, setSpeakUntil] = useState(0);
  const [cardAt, setCardAt] = useState(0);
  const [offset, setOffset] = useState(0);
  const [cool, setCool] = useState(0);
  // Swap animation after an auction trade: the two traded property cards
  // slide across each other in the board centre, with a shuffle sound.
  const [swapAnim, setSwapAnim] = useState<{ left: number; right: number } | null>(null);
  const lastAuctionPair = useRef<{ left: number; right: number } | null>(null);
  const lastTradeLine = useRef("");
  const sent = useRef("");
  // Highest roll count seen. A poll that was sent before a roll can return
  // after the roll's own response with the older table — if we applied it,
  // the piece would snap back to its original space and the Roll button
  // would come back, making the player roll again. Ignore any incoming
  // state whose roll count is behind what we have already shown. A fresh
  // match resets rolls to 0 with an empty move list, so that resets the
  // guard instead of being treated as stale.
  const maxRolls = useRef(0);
  // Highest table revision seen. A poll sent before a pick (or a roll) can
  // return after that pick's own response with the older table — ignore any
  // incoming state whose revision is behind what we have already shown.
  // Revisions only ever go up (a fresh match keeps counting), so unlike
  // the roll guard this one never needs resetting.
  const maxRev = useRef(0);
  // Pinch to zoom on the board (temporary only): two fingers on the board,
  // spread them to zoom in and look closer, let go and it eases back to
  // normal with a soft-close feel. Attached to the board slot once the
  // room has loaded (see the effect below); the transform is applied to
  // the board itself.
  const boardSlotRef = useRef<HTMLDivElement | null>(null);
  const applyRoom = (incoming: SavedRoom | null) => {
    if (!incoming) return;
    const incomingRev = incoming.table.rev ?? 0;
    if (incomingRev < maxRev.current) return;
    maxRev.current = incomingRev;
    const incomingRolls = incoming.table.rolls ?? 0;
    const incomingMoves = incoming.table.moves ?? [];
    if (incomingRolls === 0 && incomingMoves.length === 0 && maxRolls.current > 0) {
      maxRolls.current = 0;
      setRoom(incoming);
      return;
    }
    if (incomingRolls < maxRolls.current) return;
    maxRolls.current = incomingRolls;
    setRoom(incoming);
  };

  useEffect(() => {
    let dead = false;
    let timer = 0;
    const tick = async () => {
      try {
        const data = await pollTable(code, playerId);
        if (dead) return;
        if (data.room) {
          applyRoom(data.room);
          setOffset(data.serverNow - Date.now());
        }
        setError("");
      } catch (caught) {
        if (dead) return;
        if (caught instanceof ApiError && (caught.status === 404 || caught.status === 410)) {
          setFatal(caught.message);
          return;
        }
        setError(caught instanceof Error ? caught.message : "Reconnecting…");
      }
      if (!dead) timer = window.setTimeout(() => void tick(), 1000);
    };
    void tick();
    return () => {
      dead = true;
      window.clearTimeout(timer);
    };
  }, [code, playerId]);

  const view = useBoardView(room?.table ?? null);
  // The lobby screen is driven by the server's own table, not the animated
  // board view — so a stall in the animation layer can never hide the
  // lobby. The board itself still uses the animated view. The game-over
  // screen uses the animated view too: the token must finish moving before
  // the finish screen (or the cash in the player bar) updates.
  const table = room && room.table.phase === "lobby"
    ? room.table
    : (view.table ?? room?.table ?? null);
  const chest = table?.chest ?? null;
  // Announcement screenshots: fetch them while everyone is still in the
  // lobby (and again harmlessly if settings change), so TV-mode phones do
  // not show the rules first and the picture a beat later.
  const chestGamesKey = (room?.table.settings.chestGames ?? ACTIVE_IDS).join(",");
  useEffect(() => {
    preloadChestShots(chestGamesKey ? chestGamesKey.split(",") as GameId[] : ACTIVE_IDS);
    preloadJailAnnouncer();
  }, [chestGamesKey]);
  // Pinch to zoom on the board, temporary only. Two fingers on the board:
  // spread them (fingers start close, then widen) to zoom in and look
  // closer. The moment you let go it pings back to normal size. The
  // return is a soft close, not a slingshot — a gentle, damped ease-back
  // with no snap and no bounce. Single-finger taps are untouched, so
  // tapping, rolling, buying and building all work exactly as before.
  // Native listeners (not React props) so the move handler can be
  // non-passive and stop the browser's own pinch-zoom while pinching.
  // Deps on table.phase (not []): the board slot only renders once the
  // room has loaded and the phase is not lobby/over, so an empty-deps
  // effect runs before the slot exists and never attaches. Re-running on
  // phase change re-attaches when the board appears; polls do not change
  // the phase, so a pinch in progress is never interrupted by a poll.
  useEffect(() => {
    const slot = boardSlotRef.current;
    if (!slot) return;
    let pinch: { d0: number; ox: number; oy: number } | null = null;
    const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const track = () => slot.querySelector<HTMLElement>('[data-testid="board"]');
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const el = track();
      if (!el) return;
      const a = e.touches[0];
      const b = e.touches[1];
      if (!a || !b) return;
      const rect = el.getBoundingClientRect();
      const mx = (a.clientX + b.clientX) / 2;
      const my = (a.clientY + b.clientY) / 2;
      pinch = {
        d0: dist(a, b),
        ox: ((mx - rect.left) / rect.width) * 100,
        oy: ((my - rect.top) / rect.height) * 100,
      };
      el.style.transition = "none";
      el.style.transformOrigin = `${pinch.ox}% ${pinch.oy}%`;
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinch) return;
      const el = track();
      if (!el) return;
      e.preventDefault();
      const a = e.touches[0];
      const b = e.touches[1];
      if (!a || !b) return;
      const scale = Math.min(2.5, Math.max(1, dist(a, b) / pinch.d0));
      el.style.transform = `scale(${scale})`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      pinch = null;
      const el = track();
      if (!el) return;
      el.style.transition = "transform 450ms cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "scale(1)";
    };
    slot.addEventListener("touchstart", onStart, { passive: true });
    slot.addEventListener("touchmove", onMove, { passive: false });
    slot.addEventListener("touchend", onEnd, { passive: true });
    slot.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      slot.removeEventListener("touchstart", onStart);
      slot.removeEventListener("touchmove", onMove);
      slot.removeEventListener("touchend", onEnd);
      slot.removeEventListener("touchcancel", onEnd);
    };
  }, [table?.phase]);
  useEffect(() => {
    const mode = table && table.phase !== "lobby" && table.phase !== "over" ? "board" : "";
    document.body.dataset.mode = mode;
    if (mode) document.documentElement.dataset.mode = mode;
    else delete document.documentElement.dataset.mode;
    return () => {
      delete document.body.dataset.mode;
      delete document.documentElement.dataset.mode;
    };
  }, [table]);
  const turnCue = table && table.seats[table.turn]?.id === playerId && table.phase === "turn" ? `${playerId}:${table.turnStartedAt}` : "";
  useEffect(() => {
    if (!turnCue) return;
    sfx("chime");
    buzz(40);
  }, [turnCue]);
  useEffect(() => {
    setBuildAt(-1);
  }, [table?.turn, table?.rolls, table?.phase]);
  useEffect(() => {
    if (!room || room.table.phase === "lobby" || room.table.phase === "over") return;
    const id = window.setInterval(() => setClock((value) => value + 1), 200);
    return () => window.clearInterval(id);
  }, [room?.table.phase]);
  const spoken = view.animating ? "" : (room?.table.log[0] ?? "");
  // A fortune card's popup sits on top of the announcement bubble, so the
  // announcement never gets seen. Hold the card popup back for the
  // announcement's 3.5 seconds, then show it.
  const fortuneKey = table?.fortune && "kind" in table.fortune ? `${table.fortune.kind}:${table.fortune.text}` : "";
  useEffect(() => {
    if (table?.phase === "card" && fortuneKey) setCardAt((prev) => (prev === 0 ? Date.now() : prev));
    else if (table?.phase !== "card") setCardAt(0);
  }, [table?.phase, fortuneKey]);
  const cardHold = table?.phase === "card" && fortuneKey !== "" && cardAt > 0 && Date.now() < cardAt + 3500;
  useEffect(() => {
    if (!spoken || /goes first|Waiting for players/.test(spoken)) return;
    // Landing on Auction opens the auction desk with no announcement.
    if (/opens the auction|chooses someone to trade with/.test(spoken)) return;
    // No announcement for dice rolls — the die itself shows the number.
    if (/^.+ rolled [\d +]+\.$/.test(spoken) || /rolls again\.$/.test(spoken) || /rolled a double/.test(spoken)) return;
    setSpeakUntil(Date.now() + (room && announcerFor(spoken, room.table) ? 3500 : 2500));
  }, [spoken]);
  // Remember the two properties on offer while the auction is at the
  // accept step, so the swap animation knows which cards to slide.
  useEffect(() => {
    const auction = room?.table.auction;
    if (auction?.step === "accept" && auction.landerSpace != null && auction.partnerSpace != null) {
      lastAuctionPair.current = { left: auction.landerSpace, right: auction.partnerSpace };
    }
  }, [room?.table.auction]);
  // When the trade lands in the log, play the card-swap animation with the
  // shuffle sound. Both players see the same log line, so both animate.
  useEffect(() => {
    const line = room?.table.log[0] ?? "";
    if (!/trade and each collect/.test(line) || line === lastTradeLine.current) return;
    lastTradeLine.current = line;
    const pair = lastAuctionPair.current;
    if (!pair) return;
    sfx("shuffle");
    setSwapAnim(pair);
    const id = window.setTimeout(() => setSwapAnim(null), 1500);
    return () => window.clearTimeout(id);
  }, [room?.table.log]);
  // The sticker moment owns the end sound now: the winner's fanfare (or
  // the loser's descending tone) plays as the sticker animates in, inside
  // EndFlow — not here, where it would play for losers too.
  void clock;

  const sending = useRef(false);
  async function send(command: Command) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await actTable(code, playerId, command);
      if (data.room) {
        applyRoom(data.room);
        setOffset(data.serverNow - Date.now());
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That didn't work.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  // Live-score progress must never set busy or block a real tap such as
  // Back to the board: it goes quietly, alongside other commands.
  async function sendProgress(correct: number) {
    try {
      const data = await actTable(code, playerId, { type: "quizProgress", correct });
      if (data.room) {
        applyRoom(data.room);
        setOffset(data.serverNow - Date.now());
      }
    } catch { /* live scores are best-effort */ }
  }

  if (fatal) {
    return (
      <div className="screen">
        <section className="card stack">
          <h2>Room closed</h2>
          <p>{fatal}</p>
          <button type="button" className="primary" onClick={onExit}>Home</button>
        </section>
      </div>
    );
  }
  if (!room || !table) return <div className="screen"><p className="note">Opening the table…</p></div>;

  const me = table.seats.find((seat) => seat.id === playerId) ?? null;
  // TV Mode: a player seat in a TV room plays from the phone controller —
  // no board on the phone. (The lobby and the game-over card stay the same
  // as the normal game; the TV host screen renders the board instead.)
  if (table.tv && me && table.phase !== "lobby" && table.phase !== "over") {
    return <ControllerScreen code={code} playerId={playerId} choice={choice} onChoice={onChoice} sample={sample} live={live} onExit={onExit} />;
  }
  const holdingDie = DICE_3D && !view.toss && !view.animating && !!me && room.table.phase === "turn" && me.jail === 0 && canAct(room.table, me.id) && Date.now() >= speakUntil;

  return (
    <>
      <div className="table-bg" aria-hidden="true" />
      {table.phase !== "lobby" && table.phase !== "over" ? <BoardLife /> : null}
      <TableErrorBoundary onExit={onExit}>
      <div className="screen">
      {table.phase === "lobby" || table.phase === "over" ? (
        <>
          <div className="top-row">
            <button type="button" className="text-link" onClick={() => { press(); void leaveRoom(code, playerId).catch(() => undefined).finally(onExit); }}>Resign</button>
            <span className="hud-btns"><MusicButton /><MuteButton /></span>
          </div>
          {error ? <p className="error"><CashLine text={error} /></p> : null}
          {table.phase === "lobby" ? (
            <Lobby room={room} me={playerId} busy={busy} note={note} onSend={(command) => void send(command)} onShare={(mode) => void shareRoom(room.code, mode, setNote)} />
          ) : (
            <div className="endgame" data-testid="endgame">
              <div className="endgame-board" aria-hidden="true">
                <div className="track" data-testid="board">
                  <Tiles room={{ ...room, table }} positions={view.positions} flyingId={null} pulse={new Set()} onPick={() => undefined} />
                </div>
              </div>
              <EndFlow table={table} meId={playerId} busy={busy} onPlayAgain={() => { press(); void send({ type: "again" }); }} onHome={() => { press(); onExit(); }} />
            </div>
          )}
        </>
      ) : null}
      {table.phase !== "lobby" && table.phase !== "over" ? (
        <div className="fit">
          <div className="hud" data-testid="hud">
            <div className="hud-line hud-controls" data-testid="hud-line-1">
              <button type="button" className="hud-btn hud-resign" onClick={() => { press(); void leaveRoom(code, playerId).catch(() => undefined).finally(onExit); }}>Resign</button>
              <span className="hud-symbols"><MusicButton symbol /><MuteButton symbol /></span>
            </div>
          </div>
          {error ? <p className="error"><CashLine text={error} /></p> : null}
          <ReceiptBar table={table} />
          <ReactionBar cooling={cool > Date.now()} onReact={(text) => { setCool(Date.now() + 3000); press(); void send({ type: "react", text }); }} />
          <Standing
            hold={view.animating}
            room={{ ...room, table: { ...table, reacts: room.table.reacts ?? [] } }}
            activeId={table.seats[table.turn]?.id ?? ""}
            now={Date.now() + offset}
            timer={room.table.phase === "lobby" || room.table.phase === "over" || table.phase === "chest" ? null : Math.max(0, 1 - (Date.now() + offset - table.turnStartedAt) / TURN_MS)}
            pickIds={room.table.phase === "auction" && room.table.auction?.step === "who" ? room.table.seats.filter((seat) => seat.id !== room.table.auction?.landerId && !seat.out && seat.jail <= 0 && tradeableCount(room.table, seat.id) > 0).map((seat) => seat.id) : []}
            onPickSeat={(id) => { if (me && room.table.auction?.step === "who" && room.table.auction.landerId === me.id) void send({ type: "auctionWho", playerId: id }); }}
          />
          <div className="board-slot" ref={boardSlotRef}>
            {!view.animating && table.phase === "chest" && chest ? (
              <ChestPlay
                room={room}
                playerId={playerId}
                choice={choice}
                onChoice={onChoice}
                sample={sample}
                live={live}
                sent={sent}
                offset={offset}
                onReady={() => void send({ type: "ready", seen: chest.game === "spelling" ? loadSeen(SPELLING_SEEN_KEY) : loadQuizSeen() })}
                onProgress={(correct) => void sendProgress(correct)}
                onScored={(text) => {
                  void submitChestScore(code, playerId, { native: Number(text.native), text: text.text }).then((data) => {
                    if (data.room) {
                      applyRoom(data.room);
                      setOffset(data.serverNow - Date.now());
                    }
                  }).catch((caught) => setError(caught instanceof ApiError ? caught.message : "Score didn't save."));
                }}
              />
            ) : (
              <div className={view.resetting ? "track board-reset" : "track"} data-testid="board">
                {!view.animating && room.table.phase === "auction" && room.table.auction ? <AuctionWindow room={room} /> : null}
                {!view.animating && room.table.phase === "spin" && room.table.spin ? <SpinCentre table={room.table} /> : null}
                {swapAnim ? <SwapAnim left={swapAnim.left} right={swapAnim.right} /> : null}
                {room.table.phase === "auction" || room.table.phase === "spin" || (DICE_3D && view.toss) ? null : room.table.settings.twoDice ? (
                  <div className="dice-pair" data-testid="dice-pair">
                    <Die face={view.dieFace} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} />
                    <Die face={view.dieFace2} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} testId="die-2" />
                  </div>
                ) : (
                  <Die face={view.dieFace} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} />
                )}
                {DICE_3D && BoardDie && (view.toss || holdingDie) ? (
                  <Suspense fallback={null}>
                    <BoardDie
                      mode={view.toss ? "throw" : "hold"}
                      face={view.toss?.die ?? 1}
                      flick={view.toss?.flick ?? null}
                      onFlick={(flick) => { press(); void send({ type: "roll", flick }); }}
                    />
                  </Suspense>
                ) : null}
                {view.animating || room.table.phase === "auction" || room.table.phase === "spin" ? null : <BankBubble table={table} />}
                <Tiles
                  room={{ ...room, table }}
                  positions={view.positions}
                  flyingId={view.fly?.seatId ?? null}
                  pulse={new Set(view.animating ? [] : room.table.phase === "card" ? cardTargets(room.table) : room.table.phase === "spin" && room.table.spin?.stage === "pick" && room.table.spin.pickKind && me && room.table.spin.seatId === me.id ? spinChoices(room.table, me, room.table.spin.pickKind) : room.table.phase === "auction" && room.table.auction ? auctionPulse(room.table) : me ? buildChoices(room.table, me.id) : [])}
                  onPick={(index) => {
                    if (room.table.phase === "spin" && room.table.spin?.stage === "pick" && me && room.table.spin.seatId === me.id) {
                      void send({ type: "spinPick", space: index });
                      return;
                    }
                    const auction = room.table.auction;
                    if (room.table.phase === "card" && me && cardTargets(room.table).includes(index) && canAct(room.table, me.id)) {
                      void send({ type: "cardPick", space: index });
                      return;
                    }
                    if (room.table.phase === "auction" && auction && me) {
                      const actor = auction.step === "partner" ? auction.partnerId : auction.step === "lander" ? auction.landerId : "";
                      if (me.id === actor && room.table.lots[index]?.owner === me.id) void send({ type: "auctionSelect", space: index });
                      return;
                    }
                    if (me && buildChoices(room.table, me.id).includes(index)) {
                      setBuildAt(index);
                      setFocus(-1);
                      return;
                    }
                    // God mode (dev only): in a turn, tapping any space moves
                    // the player whose turn it is there — no dice. Your own
                    // properties still open build above, so you can build.
                    if (room.table.settings.god && room.table.phase === "turn" && me) {
                      void send({ type: "godMove", space: index });
                      return;
                    }
                    // Only property tiles open a card. Tapping Tax, Fortune,
                    // Party Chest, Start, Jail or Auction opened an empty
                    // card with just a Close button in it.
                    const space = SPACES[index];
                    if (space && (space.kind === "city" || space.kind === "public")) setFocus(index);
                  }}
                />
                {view.fly ? <FlyToken fly={view.fly} /> : null}
                {view.animating || room.table.phase === "auction" || room.table.phase === "spin" ? null : <SpaceBubble table={table} />}
                {view.animating || cardHold || room.table.phase === "auction" ? null : (
                  <FloatCard
                    room={{ ...room, table }}
                    me={me}
                    focus={focus}
                    buildAt={buildAt}
                    busy={busy}
                    onBuildCancel={() => setBuildAt(-1)}
                    onClose={() => setFocus(-1)}
                    onSend={(command) => {
                      void send(command);
                      setFocus(-1);
                    }}
                  />
                )}
              </div>
            )}
          </div>
          <div className="roll-dock">
            {room.table.phase === "spin" && room.table.spin && me && room.table.spin.seatId === me.id && !view.animating ? (
              room.table.spin.stage === "choice" ? (
                <div className="spin-buttons">
                  <button type="button" className="spin-btn-spin" data-testid="spin-spin" disabled={busy} onClick={() => { press(); void send({ type: "spinSpin" }); }}>SPIN</button>
                  <button type="button" className="spin-btn-cash" data-testid="spin-cash" disabled={busy} onClick={() => { press(); void send({ type: "spinCash" }); }}>CASH £200</button>
                </div>
              ) : room.table.spin.stage === "wheel" ? (
                <div className="spin-buttons">
                  <button type="button" className="spin-btn-stop" data-testid="spin-stop" disabled={busy} onClick={() => { press(); void send({ type: "spinStop" }); }}>STOP</button>
                </div>
              ) : room.table.spin.stage === "pick" && room.table.spin.pickKind ? (
                <div className="spin-buttons spin-pick-list">
                  {spinChoices(room.table, me, room.table.spin.pickKind).map((index) => (
                    <button key={index} type="button" style={{ background: spaceBand(SPACES[index]), color: "#fff" }} disabled={busy} onClick={() => { press(); void send({ type: "spinPick", space: index }); }}>{SPACES[index].name}</button>
                  ))}
                </div>
              ) : (
                <button type="button" className="primary" disabled aria-hidden="true" tabIndex={-1} style={{ visibility: "hidden" }}>Roll</button>
              )
            ) : room.table.phase === "auction" && room.table.auction ? (
              <AuctionDock room={room} me={me?.id ?? ""} busy={busy} onSend={(command) => void send(command)} />
            ) : me && room.table.settings.god !== true && room.table.phase === "turn" && !view.animating && me.jail === 0 && canAct(room.table, me.id) && Date.now() >= speakUntil ? (
              <button type="button" className={room.table.held ? "primary roll-again is-pulse" : "primary is-pulse"} data-testid="roll" disabled={busy} onClick={() => { press(); void send(DICE_3D ? { type: "roll", flick: randomFlick() } : { type: "roll" }); }}>{room.table.held ? "Roll again" : "Roll"}</button>
            ) : (
              <button type="button" className="primary is-pulse" disabled aria-hidden="true" tabIndex={-1} style={{ visibility: "hidden" }}>Roll</button>
            )}
          </div>
          {room.table.settings.chat !== false ? (
            <ChatBar
              messages={room.table.chat ?? []}
              seats={room.table.seats}
              meId={playerId}
              onSend={(text) => { void send({ type: "chat", text }); }}
            />
          ) : null}
        </div>
      ) : null}
      </div>
      </TableErrorBoundary>
    </>
  );
}

// Ledger receipt bar — option C from the Receipt Bar Options mock-up,
// exactly as shown. The running tally under the top bar: player-named log
// lines only, plain roll lines left out, last 2 events, NEWEST AT THE
// BOTTOM — a new event is appended at the bottom, the track translates up
// one row, then the oldest (top) row is removed. The £ amount lives in its
// own right-hand column; the action text has the amount stripped out.
type LedgerEntry = { key: string; line: string };

function ledgerEntries(table: SavedRoom["table"]): LedgerEntry[] {
  const lines = (table.log ?? []).filter((line) => {
    const seat = table.seats.find((item) => line.startsWith(item.name));
    if (!seat) return false;
    if (/^.+ rolled [\d +]+\.$/.test(line)) return false;
    return true;
  }).slice(0, 2);
  // log is newest-first; the ledger reads oldest-first, newest at bottom.
  // Lines carry no ids, so the line text itself is the identity: the last
  // two lines are never the same text twice in a row in practice, and a
  // duplicate would settle to the same two rows either way.
  return lines.reverse().map((line) => ({ key: line, line }));
}

// Split a log line into its ledger parts: the named seat, the action text
// (amount stripped out), and the amount with its sign. Money in is green,
// money out stays gold with a Unicode minus; lines with no clear direction
// show the amount plain in gold, and lines with no amount show an em dash.
function ledgerParts(line: string, seats: SavedRoom["table"]["seats"]) {
  const seat = seats.filter((item) => line.startsWith(item.name)).sort((a, b) => b.name.length - a.name.length)[0] ?? null;
  const name = seat?.name ?? "";
  const rest = name ? line.slice(name.length).trim() : line;
  const match = [...rest.matchAll(/[£$][\d,]+/g)].at(-1) ?? null;
  const amountText = match ? match[0].replace("$", "£") : null;
  let action = rest;
  let signed: { text: string; positive: boolean } | null = null;
  if (match && amountText) {
    const at = match.index ?? 0;
    action = rest.slice(0, at) + rest.slice(at + match[0].length);
    action = action.replace(/\s+/g, " ").replace(/\s+—\s*\.\s*$/, ".").replace(/\s+for\s*\.\s*$/, ".").replace(/\s+\.\s*$/, ".").trim();
    const lower = rest.toLowerCase();
    const positive = /received|collect|won the party chest|sells /.test(lower);
    const negative = /must sell to pay|bought|paid|built|pays for|splits/.test(lower);
    if (positive && !negative) signed = { text: amountText, positive: true };
    else if (negative) signed = { text: `−${amountText}`, positive: false };
    else signed = { text: amountText, positive: false };
  }
  return { seat, name, action, amount: signed };
}

function ReceiptBar({ table }: { table: SavedRoom["table"] }) {
  const chrono = ledgerEntries(table);
  const [rows, setRows] = useState<LedgerEntry[]>(chrono);
  const [sliding, setSliding] = useState(false);
  const [stepTick, setStepTick] = useState(0);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const chronoRef = useRef(chrono);
  chronoRef.current = chrono;
  const slideTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(slideTimer.current), []);
  useEffect(() => {
    // A slide already in flight (3 rows) finishes on its own timer, which
    // chains the next step if more events are waiting — don't interrupt it.
    if (rowsRef.current.length > 2) return;
    const current = rowsRef.current;
    const latest = chronoRef.current;
    const newest = latest.at(-1) ?? null;
    const currentNewest = current.at(-1) ?? null;
    if ((newest?.key ?? null) === (currentNewest?.key ?? null)) return;
    window.clearTimeout(slideTimer.current);
    setSliding(false);
    if (!newest) { setRows([]); return; }
    if (current.length < 2) { setRows(latest); return; }
    // One slide per event: append the NEXT unshown event below the two
    // shown rows, slide the track up one row, then drop the oldest (top)
    // row. Events that arrive in a batch (godMove + buy in one poll) chain:
    // when this slide settles, the timer starts the next one if any event
    // is still unshown. If everything shown already matches, snap.
    const next = latest.find((entry) => !current.some((row) => row.line === entry.line));
    if (!next) { setRows(latest); return; }
    setRows([...current, next]);
    setSliding(true);
    slideTimer.current = window.setTimeout(() => {
      const settled: LedgerEntry[] = [current[1], next];
      setRows(settled);
      setSliding(false);
      if ((chronoRef.current.at(-1)?.key ?? null) !== (settled.at(-1)?.key ?? null)) setStepTick((tick) => tick + 1);
    }, 480);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table.log, stepTick]);
  // Two slots always: with one event it sits on the bottom row, the way a
  // till receipt prints upward; while sliding there are three rows and the
  // feed (48px) shows the bottom two as the track moves up.
  const slots: (LedgerEntry | null)[] = sliding
    ? rows
    : [...Array<null>(Math.max(0, 2 - rows.length)).fill(null), ...rows];
  return (
    <div className="ledger" data-testid="receipt-bar">
      <div className="ledger-head"><span>RECEIPT</span><span className="ledger-target" data-testid="receipt-target">- first to : <Cash value={table.settings.goal} /> -</span><span>AMOUNT</span></div>
      <div className="ledger-feed">
        <div
          className="ledger-track"
          data-testid="ledger-track"
          data-sliding={sliding ? "true" : "false"}
          style={sliding ? { transform: "translateY(-24px)" } : undefined}
        >
          {slots.map((entry, i) => {
            if (!entry) {
              return (
                <p key={`empty-${i}`} className="ledger-row is-empty" data-testid="receipt-row">
                  <span /><span /><span>{i === 0 && rows.length === 0 ? "Waiting for the first move…" : ""}</span><span />
                </p>
              );
            }
            const parts = ledgerParts(entry.line, table.seats);
            return (
              <p key={entry.key} className="ledger-row" data-testid="receipt-row">
                {parts.seat ? <i style={{ background: parts.seat.hue }}>{parts.seat.name.slice(0, 1)}</i> : <span />}
                <span className="ledger-name">{parts.name}</span>
                <span className="ledger-action">{parts.action}</span>
                <span className={`ledger-amount${parts.amount ? (parts.amount.positive ? " is-positive" : "") : " is-none"}`}>{parts.amount ? parts.amount.text : "—"}</span>
              </p>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function Standing({ room, activeId = "", now = 0, timer = null, pickIds = [], onPickSeat, hold = false }: { room: SavedRoom; activeId?: string; now?: number; timer?: number | null; pickIds?: string[]; onPickSeat?: (id: string) => void; hold?: boolean }) {
  const [pops, setPops] = useState<Record<string, { amount: number; key: number }>>({});
  const prev = useRef<Record<string, number> | null>(null);
  const cashKey = room.table.seats.map((seat) => `${seat.id}:${seat.cash}`).join("|");
  useEffect(() => {
    if (hold) return;
    const next: Record<string, number> = {};
    const born: Record<string, { amount: number; key: number }> = {};
    let up = false;
    let down = false;
    for (const seat of room.table.seats) {
      next[seat.id] = seat.cash;
      if (!prev.current || prev.current[seat.id] == null) continue;
      const delta = seat.cash - (prev.current[seat.id] ?? seat.cash);
      if (!delta) continue;
      born[seat.id] = { amount: delta, key: Date.now() };
      if (delta > 0) up = true;
      else down = true;
    }
    prev.current = next;
    if (!up && !down) return;
    setPops((current) => ({ ...current, ...born }));
    sfx("till");
  }, [cashKey, hold, room.table.seats]);
  const secs = timer == null ? null : Math.max(0, Math.ceil(timer * (TURN_MS / 1000)));
  const clock = secs == null ? "–:––" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const halves = room.table.seats.map((seat, index) => {
    const pop = pops[seat.id];
    const saying = (room.table.reacts ?? []).filter((react) => react.playerId === seat.id && now - react.at < 2000).at(-1);
    return (
      <span
        key={seat.id}
        className={`half${index % 2 === 1 ? " half-right" : ""}${seat.id === activeId ? " is-turn" : ""}${pickIds.includes(seat.id) ? " is-pick" : ""}`}
        onClick={() => { if (pickIds.includes(seat.id)) onPickSeat?.(seat.id); }}
      >
        <i style={{ background: seat.hue }}>{seat.name.slice(0, 1)}</i>
        <strong>{seat.name}{seat.out ? " · out" : ""}</strong>
        <span className="money" data-testid={`cash-${seat.id}`}><Cash value={hold && prev.current?.[seat.id] != null ? prev.current[seat.id] : seat.cash} /></span>
        <span className="worth" data-testid={`worth-${seat.id}`}><Cash value={netWorth(room.table, seat)} /></span>
        {pop ? <em key={pop.key} className={pop.amount > 0 ? "pop up" : "pop down"} data-testid="cash-pop">{pop.amount > 0 ? "+" : ""}<Cash value={pop.amount} /></em> : null}
        {effectChips(room.table, seat.id).length ? <span className="effect-chips">{effectChips(room.table, seat.id).map((chip) => <span key={chip}>{chip}</span>)}</span> : null}
        {saying ? <span key={saying.at} className="say" data-testid="react-bubble">{saying.text}</span> : null}
      </span>
    );
  });
  const pairs: (typeof halves)[] = [];
  for (let i = 0; i < halves.length; i += 2) pairs.push(halves.slice(i, i + 2));
  const seatPairs: (typeof room.table.seats)[] = [];
  for (let i = 0; i < room.table.seats.length; i += 2) seatPairs.push(room.table.seats.slice(i, i + 2));
  const clockRow = Math.max(0, seatPairs.findIndex((pair) => pair.some((seat) => seat.id === activeId)));
  const clockEl = (
    <>
      <span className="vdiv" aria-hidden="true" />
      <span className={`clock${secs != null && secs <= 10 ? " low" : ""}`} data-testid="turn-clock">{clock}</span>
      <span className="vdiv" aria-hidden="true" />
    </>
  );
  // Bottom-anchored rows (see .who-stack in styles.css): the first row
  // sits 3 - pairs.length rows below the top of the fixed 104px box, so
  // a cash-change pop starting in row `row` must fly further to land on
  // the receipt bar the lower its row sits. The lift is tuned to the
  // measured layout: 80px from the top row at full height (8px when the
  // short-height rules compress the gap above the bar), +36px per row
  // lower (32px row + 4px gap). Consumed by the float-up-phone
  // keyframes; the TV keeps the old fixed float-up, so these vars are
  // harmless there.
  const emptyRows = 3 - pairs.length;
  return (
    <div className="who-stack" data-testid="standing">
      {pairs.map((pair, row) => (
        <div
          className="who"
          key={row}
          style={{
            "--lift": `${80 + (emptyRows + row) * 36}px`,
            "--lift-short": `${8 + (emptyRows + row) * 36}px`,
          } as CSSProperties}
        >
          {pair[0]}
          {row === clockRow ? clockEl : null}
          {pair[1]}
          {row === clockRow && timer != null ? <span className="timer" style={{ transform: `scaleX(${timer})` }} /> : null}
        </div>
      ))}
    </div>
  );
}

function ReactionBar({ cooling, onReact }: { cooling: boolean; onReact: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="reacts" data-testid="reacts">
      <button
        type="button"
        className="react-menu-btn"
        aria-expanded={open}
        aria-label="Reactions"
        onClick={() => { press(); setOpen((v) => !v); }}
      >
        😊
      </button>
      {open ? (
        <>
          <div className="react-menu-backdrop" onClick={() => setOpen(false)} />
          <div className="react-menu" data-testid="react-menu">
            {REACTIONS.map((text) => (
              <button key={text} type="button" className="react" disabled={cooling} onClick={() => { setOpen(false); onReact(text); }}>{text}</button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function ChatBar({ messages, seats, meId, onSend }: { messages: ChatMsg[]; seats: Seat[]; meId: string; onSend: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [popup, setPopup] = useState<ChatMsg | null>(null);
  const [popupKey, setPopupKey] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastSeenKey = useRef<string | null>(null);
  const popupTimer = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  // A new message from the other player pops up as a bubble over the board
  // for 3 seconds, then fades away into the chat history. It only pops when
  // the history sheet is closed — while the sheet is open you are already
  // looking at the chat. The first poll just records what is already there.
  useEffect(() => {
    const last = messages.at(-1);
    const key = last ? `${last.at}-${last.playerId}` : null;
    if (lastSeenKey.current === null) {
      lastSeenKey.current = key;
      return;
    }
    if (key === lastSeenKey.current) return;
    lastSeenKey.current = key;
    if (!last || last.playerId === meId || openRef.current) return;
    window.clearTimeout(popupTimer.current);
    setPopup(last);
    setPopupKey((value) => value + 1);
    popupTimer.current = window.setTimeout(() => setPopup(null), 3000);
  }, [messages, meId]);
  useEffect(() => () => window.clearTimeout(popupTimer.current), []);
  // When the sheet opens, jump to the newest message and focus the input so
  // the keyboard pops up.
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    inputRef.current?.focus();
  }, [open, messages.length]);
  function submit() {
    const text = draft.trim();
    if (!text) return;
    press();
    onSend(text);
    setDraft("");
  }
  function closeSheet() {
    inputRef.current?.blur();
    setOpen(false);
  }
  const seatOf = (playerId: string) => seats.find((item) => item.id === playerId);
  const popupSeat = popup ? seatOf(popup.playerId) : null;
  return (
    <>
      {popup && popupSeat ? (
        <div key={popupKey} className={`chat-popup${popup.playerId === meId ? " is-mine" : ""}`} data-testid="chat-popup">
          <span className="chat-popup-name" style={{ color: popupSeat.hue }}>{popupSeat.name}</span>
          <div className="chat-popup-row">
            <i style={{ background: popupSeat.hue }}>{popupSeat.name.slice(0, 1)}</i>
            <span className="chat-popup-bubble">{popup.text}</span>
          </div>
        </div>
      ) : null}
      <button type="button" className="chat-bar" data-testid="chat-bar" onClick={() => { press(); setOpen(true); }}>
        <span className="chat-bar-hint">Say hello...</span>
        <span className="chat-bar-send" aria-hidden="true">➤</span>
      </button>
      {open ? (
        <div className="chat-sheet" data-testid="chat-sheet">
          <button type="button" className="chat-sheet-backdrop" aria-label="Close chat" data-testid="chat-sheet-close" onClick={closeSheet} />
          <div className="chat-sheet-panel">
            <div className="chat-sheet-head">
              <span>Chat</span>
              <button type="button" className="chat-sheet-x" aria-label="Close chat" onClick={closeSheet}>✕</button>
            </div>
            <div className="chat-sheet-list" ref={listRef} data-testid="chat-list">
              {messages.length === 0 ? (
                <p className="chat-sheet-empty">No messages yet — say hello 👋</p>
              ) : (
                messages.map((msg) => {
                  const seat = seatOf(msg.playerId);
                  const mine = msg.playerId === meId;
                  return (
                    <div key={`${msg.at}-${msg.playerId}`} className={`chat-sheet-msg${mine ? " is-mine" : ""}`}>
                      <span className="chat-sheet-msg-name" style={{ color: seat?.hue ?? "#fff" }}>{seat?.name ?? "Player"}</span>
                      <span className="chat-sheet-msg-bubble">{msg.text}</span>
                    </div>
                  );
                })
              )}
            </div>
            <div className="chat-row">
              <input
                ref={inputRef}
                type="text"
                value={draft}
                maxLength={140}
                autoComplete="off"
                enterKeyHint="send"
                placeholder="Say hello..."
                aria-label="Chat message"
                data-testid="chat-input"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submit(); } }}
              />
              <button type="button" className="chat-send" disabled={!draft.trim()} data-testid="chat-send" onClick={submit}>Send</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function BoardLife() {
  return (
    <div className="board-life" aria-hidden="true">
      <div className="smoke" style={{ left: "18%", top: "20%" }}><i /><i /><i /></div>
      <div className="smoke" style={{ left: "25%", top: "94%" }}><i /><i /><i /></div>
      <div className="smoke" style={{ left: "50%", top: "90%" }}><i /><i /><i /></div>
      <div className="leaves" style={{ left: "14%", top: "13%" }}><i /><i /><i /><i /><i /><i /><i /><i /></div>
      <div className="leaves" style={{ left: "47%", top: "9%" }}><i /><i /><i /><i /><i /><i /><i /><i /></div>
      <div className="leaves" style={{ left: "68%", top: "22%" }}><i /><i /><i /><i /><i /><i /></div>
      <div className="leaves" style={{ left: "85%", top: "16%" }}><i /><i /><i /><i /><i /><i /><i /><i /></div>
      <div className="leaves" style={{ left: "29%", top: "36%" }}><i /><i /><i /><i /><i /><i /><i /><i /></div>
      <div className="leaves" style={{ left: "79%", top: "36%" }}><i /><i /><i /><i /><i /><i /><i /><i /></div>
      <div className="leaves" style={{ left: "43%", top: "84%" }}><i /><i /><i /><i /><i /><i /></div>
    </div>
  );
}

export function WorthChart({ seats }: { seats: Seat[] }) {
  const series = seats.map((seat) => (seat.worthLog?.length ? seat.worthLog : [0]));
  const width = 320;
  const height = 88;
  const pad = 6;
  const len = Math.max(1, ...series.map((row) => row.length));
  const flat = series.flat();
  const min = Math.min(0, ...flat);
  const max = Math.max(1, ...flat);
  const span = max - min || 1;
  const x = (index: number) => (len === 1 ? width / 2 : pad + (index / (len - 1)) * (width - pad * 2));
  const y = (value: number) => height - pad - ((value - min) / span) * (height - pad * 2);
  // No speech bubbles on the graph — just the lines. The line draws slowly
  // enough to follow (about 0.15s per round, at least 3s, at most 8s) so
  // you can see what happened across the game.
  const drawSeconds = Math.min(8, 3 + len * 0.15);
  return (
    <div className="worth-wrap">
      <svg className="worth-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Net worth each round">
        {series.map((row, index) => (
          <polyline key={seats[index]?.id ?? index} className="worth-line" pathLength={1} fill="none" stroke={seats[index]?.hue ?? "#fff"} strokeWidth="3" strokeLinejoin="round" style={{ animationDuration: `${drawSeconds}s` }} points={row.map((value, point) => `${x(point)},${y(value)}`).join(" ")} />
        ))}
      </svg>
    </div>
  );
}

export function Confetti() {
  const bits = ["#ff5a5a", "#3c9dff", "#ffc247", "#3dbe6e", "#fff6e8"];
  return (
    <div className="confetti" aria-hidden="true">
      {bits.flatMap((color, colorIndex) => [0, 1, 2, 3, 4].map((piece) => (
        <i key={`${color}-${piece}`} style={{ left: `${(colorIndex * 19 + piece * 17) % 100}%`, background: color, animationDelay: `${piece * 0.15}s` }} />
      )))}
    </div>
  );
}

export function Lobby({
  room,
  me,
  busy,
  note,
  onSend,
  onShare,
}: {
  room: SavedRoom;
  me: string;
  busy: boolean;
  note: string;
  onSend: (command: Command) => void;
  onShare: (mode: "share" | "copy") => void;
}) {
  const host = room.hostId === me;
  const settings = room.table.settings;
  const [gamesOpen, setGamesOpen] = useState(false);
  const mySeat = room.table.seats.find((seat) => seat.id === me);
  const save = (patch: Partial<typeof settings>) => {
    press();
    onSend({
      type: "settings",
      goal: settings.goal,
      rounds: settings.rounds,
      rentInJail: settings.rentInJail,
      floor: settings.floor,
      sellToSurvive: settings.sellToSurvive ?? false,
      partyChest: settings.partyChest !== false,
      chestInstead: settings.chestInstead ?? "fortune",
      chestGames: settings.chestGames ?? [...ACTIVE_IDS],
      chat: settings.chat !== false,
      twoDice: settings.twoDice ?? false,
      spinCash: settings.spinCash !== false,
      spinEveryRound: settings.spinEveryRound === true,
      ...patch,
    });
  };
  return (
    <>
      <header className="hero slim lobby-hero">
        <div className="lobby-code">
          <p className="eyebrow">Table</p>
          <h1 data-testid="room-code">{room.code}</h1>
          <p>{room.table.seats.some((seat) => seat.bot) ? "Bots play with you on this phone." : room.table.tv ? "Scan the QR code, or share this code. Up to 6 players." : "Scan the QR code, or share this code. 2 to 4 players."}</p>
        </div>
        <JoinQr url={roomLink(room.code)} code={room.code} />
      </header>
      <div className="row">
        <button type="button" className="ghost" data-testid="share-room" onClick={() => onShare("share")}>Share</button>
        <button type="button" className="ghost" data-testid="copy-link" onClick={() => onShare("copy")}>Copy link</button>
      </div>
      {note ? <p className="note">{note}</p> : null}
      <ul className="players" data-testid="player-list">
        {room.table.seats.map((seat) => (
          <li key={seat.id}><span className="swatch" style={{ background: seat.hue }} />{seat.name}<small>{seat.id === room.hostId ? "Host" : seat.bot ? "Bot" : "Player"}</small></li>
        ))}
      </ul>
      {/* No colour picker for a viewer with no seat (the TV host screen). */}
      {mySeat ? (
        <>
          <p>Your colour</p>
          <div className="chips" data-testid="color-picker">
        {COUNTER_COLORS.map((color) => {
          const mine = mySeat?.hue === color.hue;
          const taken = room.table.seats.some((seat) => seat.hue === color.hue && seat.id !== me);
          return (
            <button
              key={color.id}
              type="button"
              className={mine ? "chip is-on" : "chip"}
              data-testid={`color-${color.id}`}
              disabled={busy || taken}
              style={{ background: taken ? "#c8c4ce" : color.hue, color: color.id === "yellow" ? "#1c1424" : "#fff" }}
              onClick={() => { press(); onSend({ type: "color", hue: color.hue }); }}
            >{color.label}</button>
          );
        })}
          </div>
        </>
      ) : null}
      {host ? (
        <section className="card stack" data-testid="table-setup">
          <h2>Before you start</h2>
          <p>Net worth goal</p>
          <div className="chips">
            {([3000, 5000, 7000] as const).map((goal) => (
              <button key={goal} type="button" className={settings.goal === goal ? "chip is-on" : "chip"} data-testid={`goal-${goal}`} onClick={() => save({ goal })}><Cash value={goal} /></button>
            ))}
          </div>
          <p>Max rounds</p>
          <div className="chips">
            {([[30, "30"], [50, "50"], [0, "Unlimited"]] as const).map(([rounds, label]) => (
              <button key={label} type="button" className={settings.rounds === rounds ? "chip is-on" : "chip"} data-testid={`cap-${label}`} onClick={() => save({ rounds: rounds as RoundCap })}>{label}</button>
            ))}
          </div>
          <p>Collect rent in jail</p>
          <div className="chips">
            <button type="button" className={settings.rentInJail ? "chip is-on" : "chip"} data-testid="rent-yes" onClick={() => save({ rentInJail: true })}>Yes</button>
            <button type="button" className={!settings.rentInJail ? "chip is-on" : "chip"} data-testid="rent-no" onClick={() => save({ rentInJail: false })}>No</button>
          </div>
          <p>Cash overdraft limit</p>
          <div className="chips">
            {([[-250, "-250"], [-500, "-500"], [-1000, "-1000"], [null, "No limit"]] as const).map(([floor, label]) => (
              <button key={label} type="button" className={settings.floor === floor ? "chip is-on" : "chip"} data-testid={`floor-${label}`} onClick={() => save({ floor: floor as Floor })}>{floor == null ? label : <Cash value={floor} />}</button>
            ))}
          </div>
          <p>Party Chest</p>
          <div className="chips">
            <button type="button" className={settings.partyChest !== false ? "chip is-on" : "chip"} data-testid="chest-on" onClick={() => save({ partyChest: true })}>On</button>
            <button type="button" className={settings.partyChest === false ? "chip is-on" : "chip"} data-testid="chest-off" onClick={() => save({ partyChest: false })}>Off</button>
          </div>
          {settings.partyChest !== false ? (
            <div className="chest-games-drop">
              <button
                type="button"
                className="chest-games-btn"
                data-testid="chest-games-drop"
                aria-expanded={gamesOpen}
                onClick={() => { press(); setGamesOpen((v) => !v); }}
              >
                <span>Party Chest games · {(settings.chestGames ?? [...ACTIVE_IDS]).length} of {ACTIVE_IDS.length} on</span>
                <span aria-hidden="true">{gamesOpen ? "▴" : "▾"}</span>
              </button>
              {gamesOpen ? (
                <>
                  <div className="chest-games-backdrop" onClick={() => setGamesOpen(false)} />
                  <div className="chest-games-menu" data-testid="chest-games-menu">
                    <div className="chips">
                      {ACTIVE_IDS.map((id) => {
                        const enabled = settings.chestGames ?? [...ACTIVE_IDS];
                        const isOn = enabled.includes(id);
                        const isLast = isOn && enabled.length === 1;
                        return (
                          <button
                            key={id}
                            type="button"
                            className={isOn ? "chip is-on" : "chip"}
                            data-testid={`chest-game-${id}`}
                            disabled={busy || isLast}
                            onClick={() => {
                              const next = isOn ? enabled.filter((game) => game !== id) : [...enabled, id];
                              if (next.length) save({ chestGames: next });
                            }}
                          >{GAMES[id].name}</button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          {settings.partyChest === false ? (
            <>
              <p>Replace Party Chest with</p>
              <div className="chips">
                {([["fortune", "Fortune"], ["tax", "Tax"], ["gone", "Remove"]] as const).map(([instead, label]) => (
                  <button key={instead} type="button" className={(settings.chestInstead ?? "fortune") === instead ? "chip is-on" : "chip"} data-testid={`chest-${instead}`} onClick={() => save({ partyChest: false, chestInstead: instead as ChestInstead })}>{label}</button>
                ))}
              </div>
            </>
          ) : null}
          <p>Sell to survive</p>
          <div className="chips">
            <button type="button" className={settings.sellToSurvive ? "chip is-on" : "chip"} data-testid="survive-on" onClick={() => save({ sellToSurvive: true })}>On</button>
            <button type="button" className={!settings.sellToSurvive ? "chip is-on" : "chip"} data-testid="survive-off" onClick={() => save({ sellToSurvive: false })}>Off</button>
          </div>
          <p>Chat</p>
          <div className="chips">
            <button type="button" className={settings.chat !== false ? "chip is-on" : "chip"} data-testid="chat-on" onClick={() => save({ chat: true })}>On</button>
            <button type="button" className={settings.chat === false ? "chip is-on" : "chip"} data-testid="chat-off" onClick={() => save({ chat: false })}>Off</button>
          </div>
          <p>Cash or Spin</p>
          <div className="chips">
            <button type="button" className={settings.spinCash !== false ? "chip is-on" : "chip"} data-testid="spin-cash-on" onClick={() => save({ spinCash: true })}>On</button>
            <button type="button" className={settings.spinCash === false ? "chip is-on" : "chip"} data-testid="spin-cash-off" onClick={() => save({ spinCash: false })}>Off</button>
          </div>
          <p>Cash or Spin every round (test)</p>
          <div className="chips">
            <button type="button" className={settings.spinEveryRound === true ? "chip is-on" : "chip"} data-testid="spin-every-round-on" onClick={() => save({ spinEveryRound: true })}>On</button>
            <button type="button" className={settings.spinEveryRound !== true ? "chip is-on" : "chip"} data-testid="spin-every-round-off" onClick={() => save({ spinEveryRound: false })}>Off</button>
          </div>
          <p>Two dice</p>
          <div className="chips">
            <button type="button" className={settings.twoDice ? "chip is-on" : "chip"} data-testid="two-dice-on" onClick={() => save({ twoDice: true })}>On</button>
            <button type="button" className={!settings.twoDice ? "chip is-on" : "chip"} data-testid="two-dice-off" onClick={() => save({ twoDice: false })}>Off</button>
          </div>
          <button type="button" className="primary" data-testid="start-game" disabled={busy} onClick={() => { press(); onSend({ type: "start" }); }}>Start</button>
        </section>
      ) : <p className="note">Waiting for the host to start.</p>}
    </>
  );
}

function Actions({ room, me, busy, focus, onSend }: { room: SavedRoom; me: Seat; busy: boolean; focus: number; onSend: (command: Command) => void }) {
  const table = room.table;
  const owned = SPACES.map((space, index) => ({ space, index, lot: table.lots[index] })).filter((item) => item.lot?.owner === me.id && (item.space.kind === "city" || item.space.kind === "public"));
  if (table.phase === "buy") {
    const space = SPACES[me.pos];
    const price = space && (space.kind === "city" || space.kind === "public") ? space.price : 0;
    return (
      <div className="stack">
            {me.cash >= price ? <button type="button" className="primary" data-testid="buy" disabled={busy} onClick={() => { press(); onSend({ type: "buy" }); }}>Buy {space?.name} · <Cash value={price} /></button> : null}
        <button type="button" className="ghost" data-testid="pass" disabled={busy} onClick={() => { press(); onSend({ type: "pass" }); }}>Pass</button>
      </div>
    );
  }
  if (table.phase === "debt") {
    const due = table.dues[0];
    return (
      <div className="stack">
        <p className="note">{due?.from === me.id ? <>Sell something to cover <Cash value={due.amount} />.</> : "Waiting on a sale."}</p>
        {due?.from === me.id ? <Deeds owned={owned} busy={busy} build={false} onSend={onSend} /> : null}
      </div>
    );
  }
  if (me.justJailed && me.jail > 0 && !table.locked) {
    return (
      <div className="stack">
        <p className="note">Jail.</p>
        <button type="button" className="primary" data-testid="jail-pay" disabled={busy || me.cash < 150} onClick={() => { press(); onSend({ type: "jailPay" }); }}>Pay <Cash value={150} /> to get out</button>
        <button type="button" className="ghost" data-testid="jail-stay" disabled={busy} onClick={() => { press(); onSend({ type: "jailStay" }); }}>Stay in jail</button>
      </div>
    );
  }
  const picked = SPACES[focus];
  const lot = table.lots[focus];
  return (
    <div className="stack">
      {picked && lot?.owner === me.id ? (
        <Deeds owned={[{ space: picked, index: focus, lot }]} busy={busy} build onSend={onSend} />
      ) : null}
    </div>
  );
}

function Deeds({
  owned,
  busy,
  build,
  onSend,
}: {
  owned: { space: Space; index: number; lot: { owner: string | null; buildings: number } | undefined }[];
  busy: boolean;
  build: boolean;
  onSend: (command: Command) => void;
}) {
  // Selling asks for the price first: tap Sell, see what you will get,
  // then confirm. Nothing is sold until Confirm is tapped. Only the whole
  // property sells — there is no selling of individual buildings.
  const [confirm, setConfirm] = useState<{ index: number; kind: "sell" } | null>(null);
  if (owned.length === 0) return null;
  const confirmItem = confirm ? owned.find((item) => item.index === confirm.index) : null;
  const confirmPrice = confirmItem && confirm
    ? (confirmItem.space.kind === "city" || confirmItem.space.kind === "public")
      ? saleValue(confirmItem.space.price + (confirmItem.space.kind === "city" ? (confirmItem.lot?.buildings ?? 0) * confirmItem.space.build : 0))
      : 0
    : 0;
  return (
    <div className="deeds">
      {confirmItem && confirm ? (
        <div className="deed">
          <span>Sell {confirmItem.space.name} for <Cash value={confirmPrice} />?</span>
          <span className="row">
            <button type="button" className="primary" data-testid="sell-confirm" disabled={busy} onClick={() => { press(); onSend({ type: confirm.kind, space: confirm.index }); setConfirm(null); }}>Confirm</button>
            <button type="button" className="ghost" data-testid="sell-cancel" onClick={() => { press(); setConfirm(null); }}>Close</button>
          </span>
        </div>
      ) : null}
      {owned.map((item) => (
        <div key={item.index} className="deed">
          <span>{item.space.name}{item.lot && item.lot.buildings > 0 ? ` · ${item.lot.buildings}` : ""}</span>
          <span className="row">
            {build && item.space.kind === "city" && (item.lot?.buildings ?? 0) < 3 ? (
              <button type="button" className="ghost" disabled={busy} onClick={() => { press(); onSend({ type: "build", space: item.index }); }}>Build</button>
            ) : null}
            <button type="button" className="ghost" disabled={busy} onClick={() => { press(); setConfirm({ index: item.index, kind: "sell" }); }}>Sell property</button>
          </span>
        </div>
      ))}
    </div>
  );
}

function PrizeReel({ prize, playAt, now }: { prize: number; playAt: number; now: number }) {
  const holdStart = playAt - CHEST_COUNT_MS - CHEST_PRIZE_HOLD_MS;
  const spinStart = holdStart - CHEST_SPIN_MS;
  const reel = chestReel(now - spinStart, prize);
  const landed = now >= holdStart;
  const heard = useRef(-1);
  const dinged = useRef(false);
  const joinedLate = useRef(now >= holdStart);
  useEffect(() => {
    if (joinedLate.current) return;
    if (!landed && reel.step !== heard.current) {
      if (heard.current >= 0) sfx("tick");
      heard.current = reel.step;
    }
    if (landed && !dinged.current) {
      dinged.current = true;
      sfx("ding");
    }
  }, [landed, reel.step]);
  return (
    <div className="prize-roll" data-testid="prize-roll">
      <div className="reel-window">
        <div className="reel-strip" style={{ transform: `translateY(${-reel.shift * 56}px)` }}>
          <span><Cash value={landed ? prize : reel.value} /></span>
          <span><Cash value={reel.next} /></span>
        </div>
      </div>
      {landed ? <p className="prize-label" data-testid="prize-label">Prize: <Cash value={prize} /></p> : null}
    </div>
  );
}

export function ChestPlay({
  room,
  playerId,
  choice,
  onChoice,
  sample,
  live,
  sent,
  offset,
  onReady,
  onScored,
  onProgress,
}: {
  room: SavedRoom;
  playerId: string;
  choice: MotionChoice;
  onChoice: (choice: Exclude<MotionChoice, "unknown">) => void;
  sample: MutableRefObject<MotionSample>;
  live: boolean;
  sent: { current: string };
  offset: number;
  onReady: () => void;
  onScored: (outcome: { native: number; text: string }) => void;
  onProgress?: (correct: number) => void;
}) {
  const chest = room.table.chest;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!chest?.playAt) return;
    const ends = chest.playAt;
    let frame = 0;
    const loop = () => {
      setTick((value) => value + 1);
      if (Date.now() + offset >= ends) return;
      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(frame);
  }, [chest?.playAt, offset]);
  if (!chest) return null;
  const game = GAMES[chest.game];
  const mine = room.table.chestScores.find((score) => score.playerId === playerId);
  void tick;
  const now = Date.now() + offset;
  const playAt = chest.playAt;
  if (game.needsMotion && needsMotionPermission() && choice === "unknown" && playAt == null) return <MotionGate title={game.name} onChoice={onChoice} />;
  if (playAt == null || now < playAt) {
    const rolling = playAt != null && chest.prize != null;
    const countStart = playAt == null ? 0 : playAt - CHEST_COUNT_MS;
    const remain = playAt == null ? 0 : playAt - now;
    const counting = playAt != null && (!rolling || now >= countStart);
    const count = !counting ? "" : remain > 2000 ? "3" : remain > 1000 ? "2" : "1";
    const ready = new Set(chest.ready);
    return (
      <section className="card stack" data-testid="chest-ready">
        <p className="eyebrow">Party Chest</p>
        <h2>{game.name}</h2>
        {playAt == null ? (
          <div className="chest-intro">
            {game.shot ? <img className="chest-shot" data-testid="chest-shot" src={game.shot} alt={`${game.name} screenshot`} loading="eager" decoding="sync" /> : null}
            <p data-testid="game-rules">{game.how}</p>
          </div>
        ) : null}
        {rolling && playAt != null ? <PrizeReel prize={chest.prize ?? 0} playAt={playAt} now={now} /> : null}
        {count ? <p className="big-score chest-count" data-testid="chest-count">{count}</p> : null}
        {playAt != null ? null : (
          <>
            <ul className="plain">
              {room.table.seats.filter((seat) => !seat.out).map((seat) => (
                <li key={seat.id}>{seat.name} · {ready.has(seat.id) ? "Ready" : "Waiting"}</li>
              ))}
            </ul>
            <button type="button" className="primary" data-testid="chest-ready-btn" disabled={ready.has(playerId)} onClick={() => { press(); onReady(); }}>
              {ready.has(playerId) ? "Ready" : "Ready"}
            </button>
          </>
        )}
      </section>
    );
  }
  if (mine) return <p className="note" data-testid="chest-wait">Score locked in · {mine.text}. Waiting for the table.</p>;
  return (
    <GameRunner
      game={chest.game}
      questions={chest.questions}
      wrapped={chest.quizWrapped}
      players={room.table.seats.filter((seat) => !seat.out).map((seat) => ({ id: seat.id, name: seat.name, hue: seat.hue }))}
      meId={playerId}
      liveScores={chest.liveScores}
      onProgress={onProgress}
      seed={chest.seed}
      difficulty="medium"
      initialElapsedMs={0}
      live={choice === "touch" ? false : live}
      sample={sample}
      onComplete={(outcome) => {
        const key = String(chest.id);
        if (sent.current === key) return;
        sent.current = key;
        onScored({ native: outcome.native, text: outcome.text });
      }}
    />
  );
}

export function canAct(table: SavedRoom["table"], playerId: string): boolean {
  if (table.phase === "auction" && table.auction) {
    if (table.auction.step === "partner") return table.auction.partnerId === playerId;
    // TV Mode: at the accept step the partner (Player B) decides, not the lander.
    if (table.auction.step === "accept" && table.auction.acceptBy === "partner") return table.auction.partnerId === playerId;
    return table.auction.landerId === playerId;
  }
  if (table.phase === "debt") return table.dues[0]?.from === playerId;
  return table.seats[table.turn]?.id === playerId;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

// A game that ends WITHOUT a token move — e.g. a Party Chest award pushing
// a player to the goal, or a resignation — has no move animation to wait
// for, so the end screen would jump in on the next poll and kill the
// tension. Hold the pre-end screen for a beat first, so the player sees
// the chest results (or the resignation) before the finish screen appears.
// Endings after a move need no hold: the move animation itself is the wait.
const END_HOLD_MS = 2500;

// Play Again reset fade: half out, swap the table, half back in.
const RESET_FADE_MS = 450;

// TV-mode controller alignment: the TV host and the phones poll the room
// independently every 1s, and the rolling phone also learns its own roll
// at once from its send() response — so a controller can start (and
// finish) the same hop animation up to a poll interval before the TV
// does, and its cash / turn / prompt / Roll button update while the
// token is still moving on the TV. The silent (controller) view therefore
// waits out one poll interval, plus margin for the TV's own request time,
// before it starts playing a newly-seen state: the TV can never start
// later than that, so the controller can never finish first. animating
// is set before the wait, so the Roll button still locks to MOVING… at
// once and a second tap can't slip in during the wait. The cost is the
// controller trailing the TV by up to ~1.5s after the token lands.
const CTRL_ALIGN_MS = 1500;

function viewKey(table: Table): string {
  const auction = table.auction;
  const auctionKey = auction ? `${auction.step}:${auction.partnerId}:${auction.pick}:${auction.landerSpace}:${auction.partnerSpace}` : "";
  const card = table.fortune;
  const cardKey = !card ? "" : "kind" in card ? `${card.kind}:${card.step}:${card.pick ?? ""}:${card.mine ?? ""}` : card.text;
  // Party Chest readiness: the server changes nothing else when a player
  // taps Ready (no log line, no phase/cash change), so without the chest
  // fields the delayed board view never drains the new table and the
  // controller keeps showing "Waiting" with an enabled Ready button —
  // the TV-mode "clicked Ready and nothing happened". Only fields that
  // freeze once the game starts are included: ready/playAt can never
  // change mid-game, so this cannot unmount a running game. (chestScores
  // is deliberately NOT here — a score landing mid-game must not retrigger
  // the view and unmount the game in progress.)
  const chest = table.chest;
  const chestKey = chest ? `${chest.id}:${chest.ready.join(",")}:${chest.playAt ?? ""}:${chest.prize ?? ""}` : "";
  return `${table.rolls}|${table.phase}|${table.log[0] ?? ""}|${table.tax}|${auctionKey}|${cardKey}|${chestKey}|${table.seats.map((seat) => `${seat.pos}:${seat.cash}:${seat.out}:${seat.justJailed ? 1 : 0}`).join()}|${table.lots.map((lot) => `${lot.owner ?? ""}:${lot.buildings}`).join()}`;
}

function randomFlick(): Flick {
  const angle = Math.random() * Math.PI * 2;
  const power = 0.5 + Math.random() * 0.4;
  return { x: Math.cos(angle) * power, y: Math.sin(angle) * power, seed: Math.floor(Math.random() * 1_000_000_000) };
}

export function useBoardView(server: Table | null, silent = false): { table: Table | null; tumbling: boolean; animating: boolean; dieFace: number | null; dieFace2: number | null; positions: Record<string, number>; toss: { die: number; flick: Flick } | null; fly: { seatId: string; from: number; to: number; p: number; hue: string } | null; resetting: boolean } {
  const [table, setTable] = useState<Table | null>(null);
  const [tumbling, setTumbling] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [dieFace, setDieFace] = useState<number | null>(null);
  const [dieFace2, setDieFace2] = useState<number | null>(null);
  const [toss, setToss] = useState<{ die: number; flick: Flick } | null>(null);
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [fly, setFly] = useState<{ seatId: string; from: number; to: number; p: number; hue: string } | null>(null);
  const seen = useRef(0);
  const queue = useRef<Table[]>([]);
  const playing = useRef(false);
  const current = useRef<Table | null>(null);
  const key = server ? viewKey(server) : "";

  useEffect(() => {
    if (!server) return;
    // Play Again starts a fresh game: the server resets rolls to 0 and
    // clears the move list, but this hook's seen counter still holds the
    // old game's last move number. Without a reset, every move in the new
    // game has n <= seen and is filtered out of pendingMoves, so the token
    // teleports instead of hopping and the die never shows the roll.
    // The signal is the MOVE sequence going backwards, never the roll
    // count: seen holds a move number, and moves outnumber rolls as soon
    // as anyone crosses Go (the Go-pause hop plus its resume hop are two
    // moves for one roll — same for the Jail teleport). Comparing
    // rolls against seen therefore fired a false "restart" on the first
    // lap, reset seen to 0, and every later state replayed the whole
    // move history on the TV (Christmas Eve family game, 2026-12-24).
    // Except a game that ends before anyone rolls (a resignation on turn
    // one): rolls is 0 in both games, so that restart is recognised by
    // the view still showing "over" while the server is already a fresh
    // turn game with 0 rolls. That transition only ever happens on
    // Play Again.
    const serverSeq = server.moveSeq ?? server.moves?.at(-1)?.n ?? 0;
    const restarted = current.current && (serverSeq < seen.current || (current.current.phase === "over" && server.phase === "turn" && server.rolls === 0));
    if (restarted) {
      current.current = server;
      seen.current = 0;
      queue.current = [];
      // Play Again: fade the old board out, swap in the fresh table, fade
      // back in — the tokens glide home instead of snapping to Start.
      // current/seen are already reset above, so the 1s polls during the
      // fade see rolls (0) >= seen (0) and never re-trigger this branch.
      // animating stays on for the whole fade so the bubbles stay hidden
      // and the player bar holds while the board resets.
      setAnimating(true);
      setResetting(true);
      void (async () => {
        await wait(RESET_FADE_MS);
        setTable(server);
        setDieFace(server.die);
        setDieFace2(server.die2 ?? null);
        setPositions(Object.fromEntries(server.seats.map((seat) => [seat.id, seat.pos])));
        await wait(RESET_FADE_MS);
        setResetting(false);
        setAnimating(false);
      })();
      return;
    }
    if (!current.current) {
      const last = server.moves?.at(-1);
      if (last && server.phase !== "lobby") {
        const prelude = structuredClone(server);
        const mover = prelude.seats.find((seat) => seat.id === last.seatId);
        if (mover) mover.pos = last.from;
        prelude.phase = "turn";
        prelude.fortune = null;
        current.current = prelude;
        seen.current = last.n - 1;
        setTable(prelude);
        setDieFace(null);
        setDieFace2(null);
        setPositions(Object.fromEntries(prelude.seats.map((seat) => [seat.id, seat.pos])));
        queue.current.push(server);
        void drain();
        return;
      }
      current.current = server;
      setTable(server);
      setDieFace(server.die);
      setDieFace2(server.die2 ?? null);
      setPositions(Object.fromEntries(server.seats.map((seat) => [seat.id, seat.pos])));
      seen.current = server.moves?.at(-1)?.n ?? 0;
      return;
    }
    if (!current.current) return;
    if (viewKey(current.current) === viewKey(server) && queue.current.length === 0) return;
    const queued = queue.current.at(-1);
    if (queued && viewKey(queued) === viewKey(server)) queue.current[queue.current.length - 1] = server;
    else queue.current.push(server);
    void drain();

    async function drain() {
      if (playing.current) return;
      playing.current = true;
      setAnimating(true);
      // Silent (controller) view only: hold the start of the animation
      // until the TV host cannot still be waiting on its next poll for
      // this same state — see CTRL_ALIGN_MS above.
      if (silent) await wait(CTRL_ALIGN_MS);
      try {
        while (queue.current.length) {
          const next = queue.current.shift();
          if (!next) break;
          // Stale-state guard: if newer states are already queued behind
          // this one, this state is history — snap through it without
          // animating its moves, so the board can never fall behind and
          // replay old rolls while the real game has moved on. Only the
          // latest queued state animates. (The silent controller view
          // still drains in order: its whole job is to trail the TV.)
          if (!silent && queue.current.length) {
            const lastN = next.moves?.at(-1)?.n ?? 0;
            if (lastN > seen.current) seen.current = lastN;
            current.current = next;
            setTable(next);
            setDieFace(next.die);
            setDieFace2(next.die2 ?? null);
            setPositions(Object.fromEntries(next.seats.map((seat) => [seat.id, seat.pos])));
            continue;
          }
          let moves = pendingMoves(current.current, next, seen.current);
          // Catch-up cap: a long stall (TV browser asleep, network drop)
          // can leave many unseen moves in one state. Animate only the
          // latest move and mark the rest seen — current state is
          // authoritative, history is not replayed.
          if (moves.length > 3) {
            seen.current = moves[moves.length - 2].n;
            moves = [moves[moves.length - 1]];
          }
          // Did a move animation play for this transition? A no-move
          // ending (chest award, resignation) has none, so it gets the
          // end hold instead — see END_HOLD_MS.
          let playedMove = false;
          for (const move of moves) {
            playedMove = true;
            // A Fortune travel flies straight to the square — no hopping
            // round the board. Straight line, an arc (bigger at the top),
            // fastest in the middle, slowing as it lands, with a shadow
            // gliding along the board underneath.
            if (move.travel) {
              const mover = current.current?.seats.find((seat) => seat.id === move.seatId);
              const hue = mover?.hue ?? "#be0311";
              const start = performance.now();
              const dur = 1200;
              await new Promise<void>((resolve) => {
                const tick = (now: number) => {
                  const p = Math.min(1, (now - start) / dur);
                  setFly({ seatId: move.seatId, from: move.from, to: move.to, p, hue });
                  if (p < 1) requestAnimationFrame(tick);
                  else resolve();
                };
                requestAnimationFrame(tick);
              });
              setFly(null);
              setPositions((map) => ({ ...map, [move.seatId]: move.to }));
              seen.current = move.n;
              continue;
            }
            if (move.resume) {
              // Cash or Spin continuation of the same roll: hop the exact
              // remaining spaces only — no dice tumble, no roll sound,
              // no extra roll. Roll-again is decided by the original roll.
            } else if (DICE_3D && move.flick && move.die >= 1 && move.die <= 6) {
              setToss({ die: move.die, flick: move.flick });
              if (!silent) sfx("roll");
              await wait(THROW_MS);
              setToss(null);
              setDieFace(move.die);
              await wait(200);
            } else {
              setTumbling(true);
              if (!silent) sfx("roll");
              await wait(1000);
              setTumbling(false);
              // Two dice: the move carries both faces. One die: a real 1-6
              // roll shows its face; a travel Fortune stores the distance
              // (0-31) in move.die, not a pip value.
              if (move.dice) {
                setDieFace(move.dice[0]);
                setDieFace2(move.dice[1]);
              } else if (move.die >= 1 && move.die <= 6) setDieFace(move.die);
              await wait(350);
            }
            for (let step = 1; step <= move.die; step += 1) {
              const pos = (move.from + step) % SPACES.length;
              setPositions((map) => ({ ...map, [move.seatId]: pos }));
              if (!silent) sfx("hop");
              await wait(250);
            }
            if (((move.from + move.die) % SPACES.length) !== move.to) {
              setPositions((map) => ({ ...map, [move.seatId]: move.to }));
              await wait(250);
            }
            seen.current = move.n;
          }
          // Only on the transition INTO "over": while the hold runs, the
          // 1s polls queue the same "over" table again, and each duplicate
          // must not add another hold of its own.
          if (next.phase === "over" && !playedMove && current.current?.phase !== "over") await wait(END_HOLD_MS);
          current.current = next;
          setTable(next);
          setDieFace(next.die);
          setDieFace2(next.die2 ?? null);
          setPositions(Object.fromEntries(next.seats.map((seat) => [seat.id, seat.pos])));
        }
      } finally {
        setAnimating(false);
        playing.current = false;
        if (queue.current.length) void drain();
      }
    }
  }, [key, server]);

  return { table, tumbling, animating, dieFace, dieFace2, positions, toss, fly, resetting };
}

function pendingMoves(prev: Table | null, next: Table, seenN: number): Move[] {
  const listed = (next.moves ?? []).filter((move) => move.n > seenN);
  if (listed.length || !prev) return listed;
  const moved = next.seats.find((seat) => prev.seats.find((item) => item.id === seat.id && item.pos !== seat.pos));
  if (!moved || !next.die) return [];
  const from = prev.seats.find((seat) => seat.id === moved.id)?.pos ?? moved.pos;
  // Two dice: the distance moved is the sum of both dice.
  const dist = next.die + (next.die2 ?? 0);
  if ((from + dist) % SPACES.length !== moved.pos) return [];
  return [{ n: seenN + 1, seatId: moved.id, die: dist, from, to: moved.pos, dice: next.die2 != null ? [next.die, next.die2] : undefined }];
}

export type BubbleSlot = "left" | "middle" | "right";

/** The three fixed dome-bubble spots, measured off Kiren's reference
 *  screenshot (percent of the square board; left/top are the bubble's
 *  centre). Middle sits top-centre over the MONOPARTY sign with its tail
 *  pointing down to the dome; left and right sit lower, tilted, with no
 *  tail. The bubble keeps its old size (~38% of the board wide). */
export const BUBBLE_SLOTS = {
  left: { left: 30, top: 42, rotate: -18, tail: false },
  middle: { left: 50, top: 26, rotate: 0, tail: true },
  right: { left: 70, top: 44, rotate: 18, tail: false },
} as const;

/** Which of the three fixed spots a text-only announcement bubbles from,
 *  by the board space that triggered it: LEFT for Newport→Watford (12–20),
 *  MIDDLE round the bottom Waitrose→Hackney (21–31, 0–3), RIGHT for
 *  Leeds→Newport (4–11). Newport (12) is random between LEFT and RIGHT,
 *  never middle. No triggering space → MIDDLE. */
export function slotForSpace(space: number | null | undefined): BubbleSlot {
  if (space === null || space === undefined) return "middle";
  if (space === 12) return Math.random() < 0.5 ? "left" : "right";
  if (space >= 12 && space <= 20) return "left";
  if (space >= 21 || space <= 3) return "middle";
  return "right";
}

/** Text-only announcements (no picture) pop up as a speech bubble from the
 *  dome of the bank in the middle of the board, like a voice from within.
 *  Announcements with a picture stay as the central BankBubble. */
export function SpaceBubble({ table }: { table: Table }) {
  const [line, setLine] = useState("");
  const [slot, setSlot] = useState<BubbleSlot>("middle");
  const seen = useRef("");
  const latest = table.log[0] ?? "";
  // Play Again starts a fresh game: clear any bubble left over from the
  // old game so its last line can't linger, and the new game's first
  // announcement shows cleanly.
  useEffect(() => {
    if (table.rolls === 0 && table.phase === "turn") {
      seen.current = "";
      setLine("");
    }
  }, [table.rolls, table.phase]);
  useEffect(() => {
    if (!latest || latest === seen.current) return;
    seen.current = latest;
    // Same suppressions as the BankBubble: no bubble for the auction open,
    // and none for dice rolls.
    if (/opens the auction|chooses someone to trade with/.test(latest)) { setLine(""); return; }
    if (/^.+ rolled [\d +]+\.$/.test(latest) || /rolls again\.$/.test(latest) || /rolled a double/.test(latest)) { setLine(""); return; }
    if (/goes first|Waiting for players/.test(latest)) { setLine(""); return; }
    // Picture announcements stay central — only text-only ones bubble here.
    if (announcerFor(latest, table)) { setLine(""); return; }
    // The spot is picked from the board space that triggered the line
    // (stamped server-side as table.logSpace) and fixed for the life of
    // this bubble, so it never jumps while showing. Only ever one bubble.
    setSlot(slotForSpace(table.logSpace ?? null));
    setLine(latest);
    const timer = window.setTimeout(() => setLine(""), 2500);
    return () => window.clearTimeout(timer);
  }, [latest, table.logSpace]);
  if (!line) return null;
  const geom = BUBBLE_SLOTS[slot];
  return (
    <div className={`space-bubble slot-${slot}`} data-testid="space-bubble" data-slot={slot} style={{ left: `${geom.left}%`, top: `${geom.top}%`, transform: `translate(-50%, -50%) rotate(${geom.rotate}deg)` }}>
      <FitLine title={fortuneTitle(line)} startSize={16}>{colorNames(line, table.seats)}</FitLine>
    </div>
  );
}

export function BankBubble({ table }: { table: Table }) {
  const [line, setLine] = useState("");
  const seen = useRef("");
  const latest = table.log[0] ?? "";
  // Play Again starts a fresh game: clear any bubble left over from the
  // old game so its last line can't linger, and the new game's first
  // announcement shows cleanly.
  useEffect(() => {
    if (table.rolls === 0 && table.phase === "turn") {
      seen.current = "";
      setLine("");
    }
  }, [table.rolls, table.phase]);
  useEffect(() => {
    if (!latest || latest === seen.current) return;
    seen.current = latest;
    // Landing on Auction opens the auction desk with no announcement.
    if (/opens the auction|chooses someone to trade with/.test(latest)) {
      setLine("");
      return;
    }
    // No announcement for dice rolls — the die itself shows the number.
    if (/^.+ rolled [\d +]+\.$/.test(latest) || /rolls again\.$/.test(latest) || /rolled a double/.test(latest)) {
      setLine("");
      return;
    }
    setLine(latest);
    if (latest.includes("buys property on")) sfx("money");
    else if (latest.includes("bought")) sfx("buy");
    else if (latest.includes("paid") && latest.includes("rent")) sfx("rent");
    else if (latest.includes("received £") || latest.includes("received $")) sfx("start");
    else if (/to get out of jail|uses a Get Out of Jail card|is out of jail/.test(latest)) sfx("start");
    else if (latest.includes("jail") || latest.includes("Jail")) sfx("jail");
    else if (latest.includes("found") || latest.includes("paid")) sfx("fortune");
    else if (latest.includes("trade")) sfx("coin");
    else if (latest.includes("Party Chest")) sfx("chest");
    else if (latest.includes("is out") || latest.includes("forfeits")) sfx("bust");
    const timer = window.setTimeout(() => setLine(""), announcerFor(latest, table) ? 3500 : 2500);
    return () => window.clearTimeout(timer);
  }, [latest]);
  if (!line) return null;
  const art = announcerFor(line, table);
  // Text-only announcements pop up as a speech bubble from the landed-on
  // space (SpaceBubble) — only picture announcements stay central here.
  if (!art) return null;
  const words = <FitLine title={fortuneTitle(line)}>{colorNames(line, table.seats)}</FitLine>;
  return (
    <div className="announce" key={line}>
      <span className="announcer-wrap">
        <img className="announcer" src={art.src} alt="" />
        {art.sold ? <i className="sold-tint" style={{ background: art.sold.color, left: `${art.sold.box.x}%`, top: `${art.sold.box.y}%`, width: `${art.sold.box.w}%`, height: `${art.sold.box.h}%` }} /> : null}
      </span>
      {words}
    </div>
  );
}

function FitLine({ children, title, startSize = 23 }: { children: ReactNode; title?: string | null; startSize?: number }) {
  const box = useRef<HTMLParagraphElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const frame = box.current;
    const line = text.current;
    if (!frame || !line) return;
    // Start at startSize and only shrink while the text overflows its
    // frame. The dome (SpaceBubble) frame is auto-height so it never
    // shrinks — it must start small (16). The picture BankBubble keeps
    // the 23 default.
    let size = startSize;
    line.style.fontSize = `${size}px`;
    while (size > 11 && (line.scrollHeight > frame.clientHeight + 1 || line.scrollWidth > frame.clientWidth + 1)) {
      size -= 1;
      line.style.fontSize = `${size}px`;
    }
  });
  return (
    <p ref={box} className="bubble" data-testid="bank-bubble">
      <span ref={text}>
        {title ? <span className="bubble-title">{title}</span> : null}
        {children}
      </span>
    </p>
  );
}

const SHOP_ART: Record<string, string> = {
  Aldi: "buy-shop-aldi",
  Tesco: "buy-shop-tesco",
  Waitrose: "buy-shop-waitrose",
  "M&S": "buy-shop-ms",
};

const SOLD_BOX = {
  small: { x: 22, y: 50, w: 15, h: 9 },
  medium: { x: 16.75, y: 50.68, w: 10.75, h: 5.86 },
  large: { x: 22.25, y: 63.95, w: 26.75, h: 15.35 },
} as const;

const preloadedJailArt = new Set<string>();
/** Warm the cache with the two jail announcer pictures (sad behind bars /
 *  happy bending the bars) during the lobby, so the announcement never
 *  pops in late on a phone or the TV. */
function preloadJailAnnouncer(): void {
  if (typeof window === "undefined" || typeof Image === "undefined") return;
  for (const src of ["/announcer/04.webp", "/announcer/05.webp"]) {
    if (preloadedJailArt.has(src)) continue;
    preloadedJailArt.add(src);
    const img = new Image();
    img.decoding = "async";
    img.src = src;
  }
}

function announcerFor(line: string, table: Table): { src: string; sold?: { color: string; box: { x: number; y: number; w: number; h: number } } } | null {
  const file = (name: string) => `/announcer/${name}.webp`;
  if (line.startsWith("Spin or Cash:")) return null; // spin overlay shows the sticker
  if (line.includes("super extension")) return { src: file("01") };
  if (line.includes("built a house on ")) {
    const name = line.slice(line.indexOf("built a house on ") + "built a house on ".length).split(" — ")[0] ?? "";
    const index = SPACES.findIndex((space) => space.name === name);
    const space = SPACES[index];
    const count = table.lots[index]?.buildings ?? 1;
    const size = count >= 3 ? "large" : count === 2 ? "medium" : "small";
    const color = space && space.kind === "city" ? GROUP_INK[space.group] : "#1a8fd4";
    return { src: file(count >= 3 ? "buy-large" : count === 2 ? "buy-medium" : "buy-small"), sold: { color, box: SOLD_BOX[size] } };
  }
  if (line.includes("received £") || line.includes("received $")) return { src: file("01") };
  if (line.includes("bought ") && line.includes(" for ")) {
    const shop = line.slice(line.indexOf("bought ") + "bought ".length, line.indexOf(" for "));
    const portrait = SHOP_ART[shop];
    if (portrait) return { src: file(portrait) };
    return { src: file("02") };
  }
  // Jail pictures (Kiren 2026-12-30): 04 = sad behind bars for going to /
  // staying in jail; 05 = happy bending the bars for getting OUT — paying,
  // using a Get Out of Jail card, or serving the time. The get-out lines
  // must be checked first: they all mention jail too.
  if (/to get out of jail|uses a Get Out of Jail card|is out of jail/.test(line)) return { src: file("05") };
  if (line.includes("jail") || line.includes("Jail")) return { src: file("04") };
  if (line.includes("Unlucky!") && line.includes("paid ")) return { src: file("03") };
  if (line.includes(" paid ") && (line.includes(" rent") || line.includes(" tax"))) return { src: file("03") };
  if (line.includes("trade and each collect")) return { src: file("06") };
  if (line.includes("passes") || line.includes("nothing to trade") || line.includes("nothing to auction") || line.includes("Nobody has a property") || line.includes("Nobody else has a property")) return { src: file("07") };
  if (line.includes(" draws ")) return { src: file("08") };
  if (line.includes(" found £") || line.includes(" found $")) return { src: file("09") };
  if (line.includes("goes back to the bank") || line.includes(" steals ")) return { src: file("10") };
  if (line.includes("Annex")) return { src: file("11") };
  if (line.includes("Summer house")) return { src: file("12") };
  if (line.includes(" travels to ")) return { src: file("13-travel") };
  if (line.includes("won the Party Chest")) return { src: file("14-partychest-slot") };
  return null;
}

function colorNames(line: string, seats: Seat[]) {
  const names = [...seats].sort((a, b) => b.name.length - a.name.length);
  const parts: { text: string; hue?: string }[] = [];
  let rest = line;
  while (rest) {
    const hit = names
      .map((seat) => ({ seat, at: rest.indexOf(seat.name) }))
      .filter((item) => item.at >= 0)
      .sort((a, b) => a.at - b.at)[0];
    if (!hit) {
      parts.push({ text: rest });
      break;
    }
    if (hit.at > 0) parts.push({ text: rest.slice(0, hit.at) });
    parts.push({ text: hit.seat.name, hue: hit.seat.hue });
    rest = rest.slice(hit.at + hit.seat.name.length);
  }
  // Names render in the player's own colour, bold so they read as names.
  // Yellow (#f5c400) is near-invisible on the near-white bubble, so it is
  // darkened to a gold that keeps the yellow identity but stays readable.
  return parts.map((part, index) => part.hue ? <span key={index} style={{ color: part.hue === "#f5c400" ? "#b8860b" : part.hue, fontWeight: 700 }}>{part.text}</span> : <span key={index}><CashLine text={part.text} /></span>);
}

function FloatCard({
  room,
  me,
  focus,
  buildAt,
  busy,
  onClose,
  onBuildCancel,
  onSend,
}: {
  room: SavedRoom;
  me: Seat | null;
  focus: number;
  buildAt: number;
  busy: boolean;
  onClose: () => void;
  onBuildCancel: () => void;
  onSend: (command: Command) => void;
}) {
  const table = room.table;
  const mine = me != null && canAct(table, me.id) && table.phase === "turn" && me.jail === 0;
  const rollAgain = table.held && table.phase === "turn" && focus < 0;
  const freshJail = me != null && me.justJailed && me.jail > 0;
  const building = buildAt >= 0 && mine ? SPACES[buildAt] : null;
  const buying = table.phase === "buy" && me != null && canAct(table, me.id);
  const playingCard = table.phase === "card" && me != null && canAct(table, me.id) && table.fortune != null && "kind" in table.fortune;
  const open = buying || playingCard || table.phase === "debt" || table.phase === "chest-done" || freshJail || building != null || (focus >= 0 && table.phase !== "buy" && table.phase !== "card");
  if (!open) return null;
  const index = table.phase === "buy" && me ? me.pos : focus >= 0 ? focus : (table.seats[table.turn]?.pos ?? 0);
  const space = SPACES[index] ?? SPACES[0];
  const deal = (space.kind === "city" || space.kind === "public") && (focus >= 0 || table.phase === "buy");
  return (
    <div className={rollAgain ? "float-card is-again" : "float-card"} data-testid="popup">
      {deal || freshJail || table.phase === "buy" || playingCard ? null : <button type="button" className="text-link float-close" onClick={() => { press(); onClose(); }}>Close</button>}
      {table.phase === "chest-done" && focus < 0 ? (
        <div data-testid="chest-result">
          {table.chest?.game === "quiz" || table.chest?.game === "spelling" ? <p className="kuiz-result-name">{GAMES[table.chest.game].name}</p> : null}
          <img className="chest-announcer" src="/announcer/14-partychest-slot.webp" alt="" />
          <h2><CashLine text={table.chest?.result || "Party Chest"} /></h2>
          {table.chest?.prize ? <p data-testid="chest-prize">Prize: <Cash value={table.chest.prize} /></p> : null}
          <ScoreReveal table={table} />
          <button type="button" className="primary" data-testid="chest-next" disabled={busy} onClick={() => { press(); onSend({ type: "chestNext" }); }}>Back to the board</button>
        </div>
      ) : null}
      {playingCard && table.fortune && "kind" in table.fortune && table.fortune.kind === "shop" ? (
        <ShopBuy pick={table.fortune.pick} busy={busy} onSend={onSend} />
      ) : null}
      {playingCard && table.fortune && "kind" in table.fortune && table.fortune.kind !== "shop" ? (
        <div className="stack" data-testid="card-play">
          <h2>{table.fortune.kind === "heist" ? "Heist" : table.fortune.kind === "swap" ? "Forced auction" : table.fortune.kind === "annex" ? "Annex" : "Summer house"}</h2>
          <p className="note">{table.fortune.step === "theirs" ? "Choose an opponent's property." : table.fortune.kind === "heist" ? "Steal a property that is not in a full set." : table.fortune.kind === "annex" ? "Add £25 rent. You can stack these." : table.fortune.kind === "summer" ? "Add £75 rent. It cannot share a property with an Annex." : "Choose one of your properties, then one of theirs."}</p>
          <button type="button" className="ghost" data-testid="card-pass" disabled={busy} onClick={() => { press(); onSend({ type: "cardPass" }); }}>Pass</button>
          {table.fortune.pick != null ? <button type="button" className="primary" data-testid="card-confirm" disabled={busy} onClick={() => { press(); onSend({ type: "cardConfirm" }); }}>Confirm</button> : null}
        </div>
      ) : null}
      {building && building.kind === "city" ? (
        <div className="stack" data-testid="build-card">
          <p className="note">{building.name}</p>
          <p>Each property costs <Cash value={building.build} /></p>
          <button type="button" className="primary" data-testid="build-confirm" disabled={busy} onClick={() => { press(); onSend({ type: "build", space: buildAt }); onBuildCancel(); }}>Confirm</button>
          <button type="button" className="ghost" data-testid="build-cancel" onClick={() => { press(); onBuildCancel(); }}>Cancel</button>
        </div>
      ) : deal ? (
        <Deal room={room} index={index} space={space} me={me} busy={busy} onSend={onSend} onClose={onClose} />
      ) : null}
      {building ? null : me && canAct(table, me.id) && table.phase !== "buy" && focus < 0 ? <Actions room={room} me={me} busy={busy} focus={focus} onSend={onSend} /> : null}
    </div>
  );
}

function ShopBuy({ pick, busy, onSend }: { pick: number | null; busy: boolean; onSend: (command: Command) => void }) {
  const space = pick == null ? null : SPACES[pick];
  const priced = space && (space.kind === "city" || space.kind === "public") ? space : null;
  if (!priced) {
    return (
      <div className="stack" data-testid="card-play">
        <h2>Online shop</h2>
        <p className="note">Tap a highlighted property.</p>
        <button type="button" className="ghost" data-testid="card-pass" disabled={busy} onClick={() => { press(); onSend({ type: "cardPass" }); }}>Pass</button>
      </div>
    );
  }
  return (
    <div className="deal" data-testid="shop-confirm">
      <header style={{ background: spaceBand(priced) }}>{priced.name}</header>
      <p className="deal-cost">Buy for <b><Cash value={priced.price} /></b></p>
      <div className="deal-actions">
        <button type="button" className="btn-pass" data-testid="card-pass" disabled={busy} onClick={() => { press(); onSend({ type: "cardPass" }); }}>Pass</button>
        <button type="button" className="btn-buy" data-testid="shop-buy" disabled={busy} onClick={() => { press(); onSend({ type: "cardConfirm" }); }}>Buy</button>
      </div>
    </div>
  );
}

function Deal({
  room,
  index,
  space,
  me,
  busy,
  onSend,
  onClose,
}: {
  room: SavedRoom;
  index: number;
  space: Extract<Space, { kind: "city" | "public" }>;
  me: Seat | null;
  busy: boolean;
  onSend: (command: Command) => void;
  onClose: () => void;
}) {
  const lot = room.table.lots[index];
  const mine = me != null && lot?.owner === me.id;
  const buying = room.table.phase === "buy" && me != null && canAct(room.table, me.id) && index === me.pos;
  const rent = space.kind === "city" ? (mine ? rentAmount(room.table, index) : space.rent[0]) : (mine ? rentAmount(room.table, index) : 35);
  const built = space.kind === "city" ? (lot?.buildings ?? 0) * space.build : 0;
  const sell = saleValue(space.price + built);
  const canBuild = mine && room.table.phase === "turn" && space.kind === "city" && (lot?.buildings ?? 0) < 3 && (me?.cash ?? 0) >= space.build;
  // Selling asks for the price first: tap Sell, see what you will get,
  // then Close or Confirm. Nothing is sold until Confirm is tapped.
  // Only the whole property sells — never a single building.
  const [sellConfirm, setSellConfirm] = useState(false);
  const sellConfirmPrice = sell;
  return (
    <div className="deal" data-testid="space-detail">
      <header style={{ background: spaceBand(space) }}>{space.name}</header>
      <div className="deal-cols">
        <p><small>Price</small><b><Cash value={space.price} /></b></p>
        <p><small>Rent</small><b><Cash value={rent} /></b></p>
        <p><small>Sell Price</small><b><Cash value={sell} /></b></p>
      </div>
      {space.kind === "city" ? (
        <>
          <div className="deal-builds">
            <p><b>+<Cash value={space.rent[1]} /></b><House /></p>
            <p><b>+<Cash value={space.rent[2]} /></b><Shop /></p>
            <p><b>+<Cash value={space.rent[3]} /></b><Cafe /></p>
          </div>
          <p className="deal-cost">Each property costs <b><Cash value={space.build} /></b></p>
        </>
      ) : null}
      <div className={buying || (mine && canBuild) ? "deal-actions" : "deal-actions one"}>
        {buying ? (
          <>
            <button type="button" className="btn-pass" data-testid="pass" disabled={busy} onClick={() => { press(); onSend({ type: "pass" }); }}>Pass</button>
            {(me?.cash ?? 0) >= space.price ? <button type="button" className="btn-buy" data-testid="buy" disabled={busy} onClick={() => { press(); onSend({ type: "buy" }); }}>Buy</button> : null}
          </>
        ) : mine && room.table.phase === "turn" ? (
          sellConfirm ? (
            <>
              <span style={{ gridColumn: "1 / -1", textAlign: "center" }}>Sell {space.name} for <Cash value={sellConfirmPrice} />?</span>
              <button type="button" className="btn-buy" data-testid="deal-sell-confirm" disabled={busy} onClick={() => { press(); onSend({ type: "sell", space: index }); setSellConfirm(false); }}>Confirm</button>
              <button type="button" className="btn-pass" data-testid="deal-sell-cancel" onClick={() => { press(); setSellConfirm(false); }}>Close</button>
            </>
          ) : (
            <>
              <button type="button" className="btn-pass" disabled={busy} onClick={() => { press(); setSellConfirm(true); }}>Sell</button>
              {canBuild ? <button type="button" className="btn-buy" disabled={busy} onClick={() => { press(); onSend({ type: "build", space: index }); }}>Build</button> : <button type="button" className="btn-pass" onClick={() => { press(); onClose(); }}>Close</button>}
            </>
          )
        ) : (
          <button type="button" className="btn-pass" onClick={() => { press(); onClose(); }}>Close</button>
        )}
      </div>
    </div>
  );
}

function House() {
  return <svg viewBox="0 0 36 28" aria-hidden="true"><path d="M4 16 L18 6 L32 16 V26 H4Z" fill="#f4f1f6" stroke="#c8c2d0" /><path d="M18 6 L32 16 L28 16 L18 8Z" fill="#e4e0e8" /></svg>;
}
function Shop() {
  return <svg viewBox="0 0 36 28" aria-hidden="true"><path d="M6 14 H30 L26 26 H10Z" fill="#f4f1f6" stroke="#c8c2d0" /><path d="M4 14 H32 L28 8 H8Z" fill="#e4e0e8" stroke="#c8c2d0" /></svg>;
}
function Cafe() {
  return <svg viewBox="0 0 36 28" aria-hidden="true"><path d="M8 12 H24 V24 H8Z" fill="#f4f1f6" stroke="#c8c2d0" /><path d="M24 14 H30 V20 H24" fill="none" stroke="#c8c2d0" /><path d="M6 8 H26 L24 12 H8Z" fill="#e4e0e8" stroke="#c8c2d0" /></svg>;
}

function auctionPulse(table: Table): number[] {
  const auction = table.auction;
  if (!auction || auction.step === "who" || auction.step === "accept") return [];
  // A Forced Auction's partner step pulses every free rival's property —
  // the lander picks any rival's, and that sets the partner. Properties
  // that are part of a complete set never pulse: they cannot be picked.
  if (auction.forced === true && auction.step === "partner") {
    return SPACES.flatMap((space, index) => {
      const owner = table.lots[index]?.owner;
      return owner && owner !== auction.landerId && (space.kind === "city" || space.kind === "public") && !ownsSet(table, owner, index) ? [index] : [];
    });
  }
  const actor = auction.step === "partner" ? auction.partnerId : auction.landerId;
  if (!actor) return [];
  return SPACES.flatMap((space, index) => (table.lots[index]?.owner === actor && (space.kind === "city" || space.kind === "public") && !ownsSet(table, actor, index) ? [index] : []));
}

function AuctionCard({ index, testid }: { index: number | null; testid: string }) {
  if (index == null) {
    return (
      <div className="auction-card is-empty" data-testid={testid}>
        <header />
        <div className="auction-card-body"><span>Choose...</span></div>
      </div>
    );
  }
  const space = SPACES[index];
  if (!space || (space.kind !== "city" && space.kind !== "public")) return null;
  const color = spaceBand(space);
  return (
    <div className="auction-card" data-testid={testid}>
      <header style={{ background: color }}>{space.name}</header>
      <div className="auction-card-body"><Cash value={space.price} /></div>
    </div>
  );
}

export function AuctionWindow({ room }: { room: SavedRoom }) {
  const auction = room.table.auction;
  if (!auction) return null;
  // Left slot is always the lander's offer, right slot the partner's.
  const landerIndex = auction.step === "lander" && auction.pick != null ? auction.pick : auction.landerSpace;
  const partnerIndex = auction.step === "partner" && auction.pick != null ? auction.pick : auction.partnerSpace;
  return (
    <div className="auction-window" data-testid="auction-window">
      <img className="auction-sign-img" data-testid="auction-sign" src="/auction-sign.webp" alt="Auction" draggable={false} />
      <div className="auction-cards">
        <AuctionCard index={landerIndex} testid="auction-card-lander" />
        <AuctionCard index={partnerIndex} testid="auction-card-partner" />
      </div>
    </div>
  );
}

export function SwapAnim({ left, right }: { left: number; right: number }) {
  return (
    <div className="swap-anim" data-testid="swap-anim" aria-hidden="true">
      <div className="swap-card is-left"><AuctionCard index={left} testid="swap-card-left" /></div>
      <div className="swap-card is-right"><AuctionCard index={right} testid="swap-card-right" /></div>
    </div>
  );
}

function AuctionDock({ room, me, busy, onSend }: { room: SavedRoom; me: string; busy: boolean; onSend: (command: Command) => void }) {
  const auction = room.table.auction;
  const hidden = <button type="button" className="primary is-pulse" disabled aria-hidden="true" tabIndex={-1} style={{ visibility: "hidden" }}>Roll</button>;
  if (!auction) return hidden;
  // Final step: the lander decides. Confirm takes the swap, Pass declines it.
  if (auction.step === "accept" && me === auction.landerId) {
    return (
      <div className="auction-dock-duo">
        <button type="button" className="btn-pass" data-testid="auction-decline" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPass" }); }}>Pass</button>
        <button type="button" className="primary" data-testid="auction-accept" disabled={busy} onClick={() => { press(); onSend({ type: "auctionConfirm" }); }}>Confirm</button>
      </div>
    );
  }
  // In a Forced Auction the lander picks both sides, so they are the
  // actor in the partner step too.
  const actor = auction.forced === true ? auction.landerId : auction.step === "partner" ? auction.partnerId : auction.landerId;
  if (me !== actor) return hidden;
  // Before picking, the bottom button is Pass — the lander gets it from the
  // very start, and the partner only once the lander has made an offer
  // (the partner step only happens after the lander confirms). After
  // picking, the same button becomes Confirm.
  if (auction.pick == null) {
    return <button type="button" className="primary" data-testid="auction-pass" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPass" }); }}>Pass</button>;
  }
  return <button type="button" className="primary" data-testid="auction-confirm" disabled={busy} onClick={() => { press(); onSend({ type: "auctionConfirm" }); }}>Confirm</button>;
}

/** A Fortune travel flies the counter straight to its square: a straight
 *  line across the board, arcing up (bigger, fastest in the middle) and
 *  slowing as it lands, with a shadow gliding along the board underneath. */
export function FlyToken({ fly }: { fly: { seatId: string; from: number; to: number; p: number; hue: string } }) {
  const fromCell = spotCell(fly.from);
  const toCell = spotCell(fly.to);
  const fromX = ((fromCell.column - 0.5) / 9) * 100;
  const fromY = ((fromCell.row - 0.5) / 9) * 100;
  const toX = ((toCell.column - 0.5) / 9) * 100;
  const toY = ((toCell.row - 0.5) / 9) * 100;
  // Ease-in-out (sine): slow off the mark, fastest in the middle, slowing
  // as it lands. The arc peaks at the middle too.
  const eased = (1 - Math.cos(fly.p * Math.PI)) / 2;
  const arc = Math.sin(fly.p * Math.PI);
  const x = fromX + (toX - fromX) * eased;
  const y = fromY + (toY - fromY) * eased;
  const scale = 1 + 0.7 * arc;
  const lift = arc * 26;
  const shadowScale = 1 - 0.45 * arc;
  const shadowOpacity = 0.45 - 0.28 * arc;
  return (
    <>
      <span className="fly-shadow" aria-hidden="true" style={{ left: `${x}%`, top: `${y}%`, transform: `translate(-50%, -50%) scale(${shadowScale})`, opacity: shadowOpacity }} />
      <span className="fly-token" data-testid={`token-${fly.seatId}`} aria-hidden="true" style={{ left: `${x}%`, top: `${y}%`, background: fly.hue, transform: `translate(-50%, -50%) translateY(${-lift}px) scale(${scale})` }} />
    </>
  );
}

/** Postcard name fitting (exactly as in the mock-up): each word sits on its
 *  own line, so PARTY CHEST stacks neatly instead of squeezing
 *  onto one line. Long single words step down a size (fit7 / fit8) so
 *  ISTANBUL, GRENOBLE and WAITROSE sit inside the tile with air around
 *  them. The spaces between the word spans keep the tile's textContent
 *  reading as the plain name ("PARTY CHEST"). */
function TileName({ name, className }: { name: string; className?: string }) {
  const words = name.split(" ");
  const longest = words.reduce((max, word) => Math.max(max, word.length), 0);
  const fit = longest >= 10 ? " fit10" : longest === 9 ? " fit9" : longest === 8 ? " fit8" : longest === 7 ? " fit7" : "";
  // The " " text runs between the word spans keep the tile's textContent
  // reading as the plain name ("PARTY CHEST"); as whitespace-only runs
  // between flex items they take no space on the tile.
  return (
    <span className={`${className ?? "title"}${fit}`}>
      {words.flatMap((word, i) =>
        i === 0
          ? [<span key={i} className="wl">{word}</span>]
          : [" ", <span key={i} className="wl">{word}</span>],
      )}
    </span>
  );
}

export function Tiles({ room, positions, pulse, flyingId, onPick }: { room: SavedRoom; positions: Record<string, number>; pulse: Set<number>; flyingId: string | null; onPick: (index: number) => void }) {
  const seats = room.table.seats;
  return (
    <>
      {SPACES.map((item, index) => {
        const slot = spotCell(index);
        const lot = room.table.lots[index];
        const owner = seats.find((seat) => seat.id === lot?.owner && !seat.out);
        const riders = seats.filter((seat) => !seat.out && seat.id !== flyingId && (positions[seat.id] ?? seat.pos) === index);
        const face = faceOf(room.table, index);
        const isShop = item.kind === "public";
        return (
          <button
            key={item.name + index}
            type="button"
            className={`${item.kind === "city" ? "cell is-city" : "cell is-spot"}${face.kind === "tax" ? " is-tax" : ""}${isShop && owner ? " shop-owned" : ""}${pulse.has(index) ? " is-pulse" : ""}`}
            data-testid={`space-${index}`}
            style={{ gridColumn: slot.column, gridRow: slot.row, ["--group" as string]: item.kind === "city" ? GROUP_INK[item.group] : undefined, ["--group-pale" as string]: item.kind === "city" ? GROUP_PALE[item.group] : undefined }}
            onClick={() => { press(); onPick(index); }}
          >
            {face.kind === "tax" ? <span className="price"><Cash value={room.table.tax} /></span> : null}
            {item.kind === "city" ? (
              <>
                {/* Screenshot style (Kiren 2026-12-22): pale tint of the
                    set colour on top with the price in dark text, set
                    colour filling the body below. Owned: the current
                    rent sits in a rectangle in the OWNER'S colour,
                    the full thickness
                    of the top bar. */}
                {owner ? (
                  <span className="price is-owned">
                    <span className="rent-rect" style={{ background: owner.hue, color: counterInk(owner.hue) }}><Cash value={rentAmount(room.table, index)} /></span>
                  </span>
                ) : (
                  <span className="price"><Cash value={item.price} /></span>
                )}
                <TileName name={item.name} className="title" />
              </>
            ) : face.kind === "gone" ? null : isShop ? (
              <>
                {/* Shops as in the screenshot: cream tile, shop icon in
                    its own colour, name in dark text underneath. Owned:
                    rent rectangle in the owner's colour across the top. */}
                {owner ? (
                  <span className="price shop-price is-owned">
                    <span className="rent-rect" style={{ background: owner.hue, color: counterInk(owner.hue) }}><Cash value={rentAmount(room.table, index)} /></span>
                  </span>
                ) : null}
                <SpaceIcon kind={face.kind} name={face.name} />
                <TileName name={face.name} className="shopname" />
              </>
            ) : (
              <>
                <SpaceIcon kind={face.kind} name={face.name} />
                {face.name ? <TileName name={face.name} className="spotname" /> : null}
              </>
            )}
            {riders.length ? (
              <span className={`tokens n-${Math.min(6, riders.length)}`}>
                {riders.map((seat) => (
                  <span key={seat.id} className="token" data-testid={`token-${seat.id}`} style={{ ["--face" as string]: seat.hue }} />
                ))}
              </span>
            ) : null}
          </button>
        );
      })}
    </>
  );
}

export function Die({ face, tumbling, color, testId }: { face: number | null; tumbling: boolean; color?: string; testId?: string }) {
  const [shown, setShown] = useState(face ?? 1);
  useEffect(() => {
    if (!tumbling) {
      if (face) setShown(face);
      return;
    }
    const timer = window.setInterval(() => setShown(1 + Math.floor(Math.random() * 6)), 80);
    return () => window.clearInterval(timer);
  }, [face, tumbling]);
  if (!face && !tumbling) return null;
  return (
    <div className={tumbling ? "die is-spin" : "die"} data-testid={testId ?? "die"}>
      <span className="pips">
        {(PIPS[shown] ?? PIPS[1]).map(([row, col]) => (
          <i key={`${row}-${col}`} style={{ gridRow: row + 1, gridColumn: col + 1, background: color ?? "#be0311" }} />
        ))}
      </span>
    </div>
  );
}

// Dot positions for each face, as [row, col] in a 3x3 grid (row 0 = top, col 0 = left).
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

export function ScoreReveal({ table }: { table: Table }) {
  const scores = table.chestScores;
  const game = table.chest?.game ?? "fast";
  const better = GAMES[game].better;
  const [step, setStep] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(1, (now - start) / 1400);
      setStep(next);
      if (next < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [table.chest?.id]);
  const revealed = step >= 1;
  const best = scores.reduce<number | null>((top, score) => {
    if (top == null) return score.native;
    return better === "higher" ? Math.max(top, score.native) : Math.min(top, score.native);
  }, null);
  const winners = scores.filter((score) => score.native === best);
  const left = scores[0];
  const right = scores[1];
  const tip = left && right ? Math.max(-16, Math.min(16, (right.native - left.native) * (better === "higher" ? 1.4 : -1.4))) : 0;
  return (
    <div className="reveal" data-testid="score-reveal">
      {game === "bugs" && left && right ? (
        <div className="scales" data-testid="scales" style={{ transform: `rotate(${revealed ? tip : 0}deg)` }}>
          <b>{table.seats.find((seat) => seat.id === left.playerId)?.name}</b>
          <i />
          <b>{table.seats.find((seat) => seat.id === right.playerId)?.name}</b>
        </div>
      ) : null}
      <ul className="plain">
        {scores.map((score) => {
          const name = table.seats.find((seat) => seat.id === score.playerId)?.name ?? "Player";
          const won = revealed && winners.length < scores.length && winners.some((item) => item.playerId === score.playerId);
          return <li key={score.playerId} className={won ? "is-winner" : ""}>{name} · {revealed ? <CashLine text={score.text} /> : countText(game, score.native, step)}</li>;
        })}
      </ul>
      {revealed ? (
        <p className="reveal-banner" data-testid="reveal-winner">
          {winners.length === 0 ? "No scores" : winners.length === scores.length ? "It's a tie" : `${winners.map((score) => table.seats.find((seat) => seat.id === score.playerId)?.name).filter(Boolean).join(" and ")} wins`}
        </p>
      ) : null}
    </div>
  );
}

function countText(game: GameId, native: number, step: number) {
  const value = native * step;
  if (game === "draw") return `${(value / 1000).toFixed(3)}s`;
  if (game === "marble") return `${(value / 1000).toFixed(2)}s`;
  if (game === "fast") return <Cash value={Math.round(value)} />;
  if (game === "cut" || game === "memgrid") return `${Math.round(value)}%`;
  if (game === "prompt" || game === "pattern") return `${Math.floor(value / 1_000_000)}/3`;
  if (game === "holdtime") return `${(value / 1000).toFixed(2)}s`;
  if (game === "swipe") return `${Math.floor(value / 1000)} swipes`;
  return String(Math.round(value));
}

async function shareRoom(code: string, mode: "share" | "copy", setNote: (note: string) => void) {
  press();
  const url = roomLink(code);
  if (mode === "copy") {
    try {
      await navigator.clipboard.writeText(url);
      setNote("Link copied.");
    } catch {
      setNote(url);
    }
    return;
  }
  const result = await shareOut(`Join my ${code} table: ${url}`, url);
  if (result === "copied") setNote("Link copied.");
  else if (result === "shared") setNote("Share sheet opened.");
  else if (result === "failed") setNote(url);
}

type ErrorBoundaryProps = { onExit: () => void; children: ReactNode };
type ErrorBoundaryState = { message: string | null };

// If anything inside the table screen throws, show a way back instead of
// a blank, stuck screen.
export class TableErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { message: null };
  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : "Something went wrong." };
  }
  render() {
    if (this.state.message) {
      return (
        <div className="screen">
          <section className="card stack">
            <h2>Something went wrong</h2>
            <p>{this.state.message}</p>
            <button type="button" className="primary" onClick={this.props.onExit}>Home</button>
          </section>
        </div>
      );
    }
    return this.props.children;
  }
}
