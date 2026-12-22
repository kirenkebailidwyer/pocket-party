// TV Mode — the host screen. A laptop (HDMI to the TV) shows the lobby
// with the big room code, then the board — no Roll button, no chat, no
// deeds. The phones are the controllers. The TV only watches: it polls the
// room and never acts (except settings/start/play-again as the host).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, actTable, leaveRoom, pollTable, roomLink, shareOut } from "../api.ts";
import { CashLine } from "../components/cash.tsx";
import { MusicButton, MusicPrompt, MuteButton } from "../components/ui.tsx";
import { press, sfx } from "../feedback.ts";
import {
  GROUP_INK,
  SHOP_COLORS,
  SPACES,
  TURN_MS,
  netWorth,
  propertyCount,
  type Command,
  type SavedRoom,
} from "../shared/board.ts";
import {
  AuctionWindow,
  BankBubble,
  Die,
  FlyToken,
  Lobby,
  SpaceBubble,
  SwapAnim,
  TableErrorBoundary,
  Tiles,
  useBoardView,
} from "./Table.tsx";
import { EndFlow } from "./GameHub.tsx";
import { SpinCentre, effectChips } from "../components/spin.tsx";


// UI C "Two Rails" — exactly as mocked in the TV UI Options space, with
// Kiren's two changes: rail backgrounds super translucent, and the left
// rail is the leaderboard (players move up/down by net worth).
function TvRails({ room, table, turnSeat, timer, code, onClose }: {
  room: SavedRoom;
  table: SavedRoom["table"];
  turnSeat: SavedRoom["table"]["seats"][number] | null;
  timer: number | null;
  code: string;
  onClose: () => void;
}) {
  const ranked = table.seats
    .map((seat, index) => ({ seat, index, worth: netWorth(table, seat) }))
    .sort((a, b) => b.worth - a.worth || a.index - b.index);
  const orderKey = ranked.map((r) => r.seat.id).join("|");
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const prevTops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const tops = new Map<string, number>();
    for (const [id, el] of cardRefs.current) tops.set(id, el.offsetTop);
    for (const [id, el] of cardRefs.current) {
      const before = prevTops.current.get(id);
      const nowTop = tops.get(id) ?? 0;
      if (before != null && before !== nowTop) {
        el.animate(
          [{ transform: `translateY(${before - nowTop}px)` }, { transform: "translateY(0)" }],
          { duration: 600, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" },
        );
      }
    }
    prevTops.current = tops;
  }, [orderKey]);
  const secs = timer == null ? null : Math.max(0, Math.ceil(timer * (TURN_MS / 1000)));
  const clock = secs == null ? "–:––" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const feed = (table.log ?? []).filter((line) => {
    const seat = table.seats.find((item) => line.startsWith(item.name));
    if (!seat) return false;
    if (/^.+ rolled [\d +]+\.$/.test(line)) return false;
    return true;
  }).slice(0, 10);
  void room;
  return (
    <>
      <aside className="tv-rail-l" data-testid="tv-rail-left">
        <div className="tv-timerbox">
          <div className="tv-clock" data-testid="turn-clock">{clock}</div>
          <p className="tv-goal">Round {table.lap + 1} · first to <b>£{table.settings.goal.toLocaleString("en-GB")}</b> net worth</p>
        </div>
        <div className="tv-players" data-testid="standing">
          {ranked.map(({ seat, worth }) => {
            const count = propertyCount(table, seat.id);
            const pips = table.lots.flatMap((lot, i) => {
              if (lot.owner !== seat.id) return [];
              const space = SPACES[i];
              if (space.kind === "city") return [GROUP_INK[space.group]];
              if (space.kind === "public") return [SHOP_COLORS[space.name]?.c ?? "#e8c15a"];
              return [];
            });
            const isTurn = turnSeat?.id === seat.id;
            return (
              <div
                key={seat.id}
                ref={(el) => { if (el) cardRefs.current.set(seat.id, el); else cardRefs.current.delete(seat.id); }}
                className={`tv-pcard${isTurn ? " is-turn" : ""}`}
                data-testid={`tv-player-${seat.id}`}
                data-worth={worth}
              >
                <div className="tv-prow">
                  <i style={{ background: seat.hue }}>{seat.name.slice(0, 1)}</i>
                  <strong>{seat.name}{seat.out ? " · out" : ""}</strong>
                  {isTurn ? <span className="tv-go-tag" data-testid="tv-turn">{seat.name.toUpperCase()}’S GO</span> : null}
                </div>
                <div className="tv-pnums">
                  <span className="tv-cash" data-testid={`cash-${seat.id}`}>£{seat.cash.toLocaleString("en-GB")}</span>
                  <span className="tv-worth" data-testid={`worth-${seat.id}`}>worth £{worth.toLocaleString("en-GB")}</span>
                </div>
                {effectChips(table, seat.id).length ? <p className="effect-chips">{effectChips(table, seat.id).map((chip) => <span key={chip}>{chip}</span>)}</p> : null}
                <p className="tv-pmeta">{count} {count === 1 ? "property" : "properties"}{pips.length ? <>{"  "}<span className="tv-pips">{pips.map((c, i) => <i key={i} style={{ background: c }} />)}</span></> : null}</p>
              </div>
            );
          })}
        </div>
      </aside>
      <aside className="tv-rail-r" data-testid="tv-rail-right">
        <h3 className="tv-feed-head">Latest on the board</h3>
        <ul className="tv-feed" data-testid="tv-feed">
          {feed.map((line, i) => {
            const seat = table.seats.filter((item) => line.startsWith(item.name)).sort((a, b) => b.name.length - a.name.length)[0];
            return (
              <li key={`${i}:${line}`}>
                {seat ? <i style={{ background: seat.hue }}>{seat.name.slice(0, 1)}</i> : null}
                <span><CashLine text={line} /></span>
              </li>
            );
          })}
        </ul>
        <div className="tv-roomblock">
          <p>Join on your phone</p>
          <p>Room code <b>{code}</b></p>
          <p className="tv-controls-line">
            <button type="button" className="tv-ctrl-link" onClick={onClose}>Close room</button>
            {" · "}<MusicButton />{" · "}<MuteButton />
          </p>
          <MusicPrompt />
        </div>
      </aside>
    </>
  );
}

export function TvScreen({
  code,
  playerId,
  onExit,
}: {
  code: string;
  playerId: string;
  onExit: () => void;
}) {
  const [room, setRoom] = useState<SavedRoom | null>(null);
  const [error, setError] = useState("");
  const [fatal, setFatal] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [clock, setClock] = useState(0);
  const [offset, setOffset] = useState(0);
  const [swapAnim, setSwapAnim] = useState<{ left: number; right: number } | null>(null);
  const lastAuctionPair = useRef<{ left: number; right: number } | null>(null);
  const lastTradeLine = useRef("");
  // Same stale-poll guards as the phone table: ignore a poll that was sent
  // before a pick or a roll and returns after the fresh state.
  const maxRolls = useRef(0);
  const maxRev = useRef(0);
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
  // The lobby is driven by the server table (never the animated view).
  const table = room && room.table.phase === "lobby"
    ? room.table
    : (view.table ?? room?.table ?? null);

  // Wide stage for the TV, and the board layout while a game is on.
  useEffect(() => {
    document.body.dataset.tv = "1";
    const mode = table && table.phase !== "lobby" && table.phase !== "over" ? "board" : "";
    document.body.dataset.mode = mode;
    if (mode) document.documentElement.dataset.mode = mode;
    else delete document.documentElement.dataset.mode;
    return () => {
      delete document.body.dataset.tv;
      delete document.body.dataset.mode;
      delete document.documentElement.dataset.mode;
    };
  }, [table?.phase]);

  useEffect(() => {
    if (!room || room.table.phase === "lobby" || room.table.phase === "over") return;
    const id = window.setInterval(() => setClock((value) => value + 1), 200);
    return () => window.clearInterval(id);
  }, [room?.table.phase]);
  void clock;

  // Remember the two properties on offer while the auction is at the
  // accept step, so the swap animation knows which cards to slide.
  useEffect(() => {
    const auction = room?.table.auction;
    if (auction?.step === "accept" && auction.landerSpace != null && auction.partnerSpace != null) {
      lastAuctionPair.current = { left: auction.landerSpace, right: auction.partnerSpace };
    }
  }, [room?.table.auction]);
  // When the trade lands in the log, play the card-swap animation.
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
  // The sticker moment owns the end sound now (EndFlow plays the winner's
  // fanfare as the sticker animates in).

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

  async function onShare(mode: "share" | "copy") {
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

  const turnSeat = table.seats[table.turn] ?? null;
  const inGame = table.phase !== "lobby" && table.phase !== "over";
  const turnTimer = !inGame || table.phase === "chest" ? null : Math.max(0, 1 - (Date.now() + offset - table.turnStartedAt) / TURN_MS);

  return (
    <>
      <div className="table-bg" aria-hidden="true" />
      <TableErrorBoundary onExit={onExit}>
      <div className="screen tv-screen">
      {table.phase === "lobby" ? (
        <div className="tv-lobby">
          <div className="top-row">
            <button type="button" className="text-link" onClick={() => { press(); void leaveRoom(code, playerId).catch(() => undefined).finally(onExit); }}>Close room</button>
            <span className="hud-btns"><MusicButton /><MuteButton /></span>
          </div>
          <MusicPrompt />
          {error ? <p className="error"><CashLine text={error} /></p> : null}
          <Lobby room={room} me={playerId} busy={busy} note={note} onSend={(command) => void send(command)} onShare={(mode) => void onShare(mode)} />
        </div>
      ) : table.phase === "over" ? (
        <div className="endgame" data-testid="endgame">
          <div className="endgame-board" aria-hidden="true">
            <div className="track" data-testid="board">
              <Tiles room={room} positions={view.positions} flyingId={null} pulse={new Set()} onPick={() => undefined} />
            </div>
          </div>
          <div className="top-row">
            <span />
            <span className="hud-btns"><MusicButton /><MuteButton /></span>
          </div>
          <MusicPrompt />
          {error ? <p className="error"><CashLine text={error} /></p> : null}
          <EndFlow table={table} meId={playerId} tv busy={busy} onPlayAgain={() => { press(); void send({ type: "again" }); }} onHome={() => { press(); onExit(); }} />
        </div>
      ) : (
        <div className="fit tv-board tv-c" data-testid="tv-c">
          <TvRails room={room} table={table} turnSeat={table.phase === "chest" ? turnSeat : turnSeat} timer={turnTimer} code={code} onClose={() => { press(); void leaveRoom(code, playerId).catch(() => undefined).finally(onExit); }} />
          {error ? <p className="error tv-c-error"><CashLine text={error} /></p> : null}
          {table.phase === "chest" && table.chest ? (
            <p className="tv-chest-note" data-testid="tv-chest-note">Party Chest — look at your phone!</p>
          ) : null}
          <div className="board-slot tv-board-slot">
            <div className="track" data-testid="board">
              {!view.animating && room.table.phase === "auction" && room.table.auction ? <AuctionWindow room={room} /> : null}
              {!view.animating && room.table.phase === "spin" && room.table.spin ? <SpinCentre table={room.table} big /> : null}
              {swapAnim ? <SwapAnim left={swapAnim.left} right={swapAnim.right} /> : null}
              {room.table.phase === "auction" || room.table.phase === "spin" ? null : room.table.settings.twoDice ? (
                <div className="dice-pair" data-testid="dice-pair">
                  <Die face={view.dieFace} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} />
                  <Die face={view.dieFace2} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} testId="die-2" />
                </div>
              ) : (
                <Die face={view.dieFace} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} />
              )}
              {view.animating || room.table.phase === "auction" || room.table.phase === "spin" ? null : <BankBubble table={room.table} />}
              <Tiles
                room={room}
                positions={view.positions}
                flyingId={view.fly?.seatId ?? null}
                pulse={new Set(view.animating ? [] : room.table.phase === "auction" && room.table.auction ? [] : [])}
                onPick={() => { /* The TV never picks — the phones do. */ }}
              />
              {view.fly ? <FlyToken fly={view.fly} /> : null}
              {view.animating || room.table.phase === "auction" || room.table.phase === "spin" ? null : <SpaceBubble table={room.table} />}
            </div>
          </div>
        </div>
      )}
      </div>
      </TableErrorBoundary>
    </>
  );
}
