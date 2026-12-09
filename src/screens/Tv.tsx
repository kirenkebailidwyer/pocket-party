// TV Mode — the host screen. A laptop (HDMI to the TV) shows the lobby
// with the big room code, then the board — no Roll button, no chat, no
// deeds. The phones are the controllers. The TV only watches: it polls the
// room and never acts (except settings/start/play-again as the host).
import { useEffect, useRef, useState } from "react";
import { ApiError, actTable, leaveRoom, pollTable, roomLink, shareOut } from "../api.ts";
import { Cash, CashLine } from "../components/cash.tsx";
import { MusicButton, MuteButton } from "../components/ui.tsx";
import { press, sfx } from "../feedback.ts";
import {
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
  Confetti,
  Die,
  FlyToken,
  Lobby,
  SpaceBubble,
  Standing,
  SwapAnim,
  TableErrorBoundary,
  Tiles,
  WorthChart,
  useBoardView,
} from "./Table.tsx";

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
  useEffect(() => {
    if (table?.phase === "over" && table.winnerId) sfx("win");
  }, [table?.phase, table?.winnerId]);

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
          {error ? <p className="error"><CashLine text={error} /></p> : null}
          <Lobby room={room} me={playerId} busy={busy} note={note} onSend={(command) => void send(command)} onShare={(mode) => void onShare(mode)} />
        </div>
      ) : table.phase === "over" ? (
        <div className="tv-lobby">
          <div className="top-row">
            <span />
            <span className="hud-btns"><MusicButton /><MuteButton /></span>
          </div>
          {error ? <p className="error"><CashLine text={error} /></p> : null}
          <section className="card stack end-card" data-testid="winner">
            {table.winnerId ? <Confetti /> : null}
            <p className="eyebrow">Game over</p>
            <h2>{table.seats.find((seat) => seat.id === table.winnerId)?.name ?? "Nobody"} wins</h2>
            <p>{table.endNote}</p>
            <WorthChart seats={table.seats} />
            <ul className="plain end-stats">
              {table.seats.map((seat) => (
                <li key={seat.id}>
                  <b style={{ color: seat.hue }}>{seat.name}{seat.id === table.winnerId ? " · winner" : ""}</b>
                  <small><Cash value={seat.cash} /> cash · <Cash value={netWorth(table, seat)} /> worth · {propertyCount(table, seat.id)} owned · {seat.chestWins ?? 0} chest {seat.chestWins === 1 ? "win" : "wins"}</small>
                </li>
              ))}
            </ul>
            <div className="end-actions">
              <button type="button" className="primary" data-testid="play-again" disabled={busy} onClick={() => { press(); void send({ type: "again" }); }}>Play again</button>
              <button type="button" className="ghost" onClick={() => { press(); onExit(); }}>Home</button>
            </div>
          </section>
        </div>
      ) : (
        <div className="fit tv-board">
          <div className="tv-top">
            <Standing
              hold={view.animating}
              room={{ ...room, table: { ...table, reacts: room.table.reacts ?? [] } }}
              activeId={turnSeat?.id ?? ""}
              now={Date.now() + offset}
              timer={turnTimer}
            />
            <span className="hud-btns tv-top-btns">
              <button type="button" className="text-link" onClick={() => { press(); void leaveRoom(code, playerId).catch(() => undefined).finally(onExit); }}>Close room</button>
              <MusicButton /><MuteButton />
            </span>
          </div>
          {error ? <p className="error"><CashLine text={error} /></p> : null}
          {/* Whose go it is, every round. */}
          {table.phase !== "chest" && turnSeat ? (
            <p className="tv-turn" key={`${table.turn}:${table.lap}:${table.rolls}`} data-testid="tv-turn">
              <span style={{ background: turnSeat.hue }}>{turnSeat.name.slice(0, 1)}</span>
              {turnSeat.name}&rsquo;s go
            </p>
          ) : null}
          {/* Party Chest plays on the phones — the TV just says so. */}
          {table.phase === "chest" && table.chest ? (
            <p className="tv-chest-note" data-testid="tv-chest-note">Party Chest — look at your phone!</p>
          ) : null}
          <div className="board-slot">
            <div className="track" data-testid="board">
              {!view.animating && room.table.phase === "auction" && room.table.auction ? <AuctionWindow room={room} /> : null}
              {swapAnim ? <SwapAnim left={swapAnim.left} right={swapAnim.right} /> : null}
              {room.table.phase === "auction" ? null : room.table.settings.twoDice ? (
                <div className="dice-pair" data-testid="dice-pair">
                  <Die face={view.dieFace} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} />
                  <Die face={view.dieFace2} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} testId="die-2" />
                </div>
              ) : (
                <Die face={view.dieFace} tumbling={view.tumbling} color={room.table.seats[room.table.turn]?.hue ?? "#be0311"} />
              )}
              {view.animating || room.table.phase === "auction" ? null : <BankBubble table={room.table} />}
              <Tiles
                room={room}
                positions={view.positions}
                flyingId={view.fly?.seatId ?? null}
                pulse={new Set(view.animating ? [] : room.table.phase === "auction" && room.table.auction ? [] : [])}
                onPick={() => { /* The TV never picks — the phones do. */ }}
              />
              {view.fly ? <FlyToken fly={view.fly} /> : null}
              {view.animating || room.table.phase === "auction" ? null : <SpaceBubble table={room.table} />}
            </div>
          </div>
          <p className="tv-foot">Playing on your phone · {SPACES[turnSeat?.pos ?? 0]?.name ?? ""}</p>
        </div>
      )}
      </div>
      </TableErrorBoundary>
    </>
  );
}
