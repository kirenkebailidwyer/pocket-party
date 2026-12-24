// TV Mode — the phone controller. A player in a TV room plays from here:
// cash and score, a big Roll button on your go, property deeds fanned along
// the bottom (tap one and the full deed slides up), Buy/Pass, build/sell,
// chat, the auction picking flow, and Party Chest full-screen. The board
// itself lives on the TV. The look is the approved TV-mode mock-up, exactly:
// dark green felt, gold trim, Playfair/Oswald/Outfit, Monopoly title deeds.
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { MutableRefObject } from "react";
import { ApiError, actTable, leaveRoom, pollTable, submitChestScore } from "../api.ts";
import { Cash, CashLine } from "../components/cash.tsx";
import { press } from "../feedback.ts";
import type { MotionChoice, MotionSample } from "../motion.ts";
import {
  PUBLIC_RENT,
  SPACES,
  TURN_MS,
  buildChoices,
  cardTargets,
  netWorth,
  ownsSet,
  saleValue,
  spaceBand,
  spinChoices,
  tradeableCount,
  type Command,
  type Lot,
  type SavedRoom,
  type Seat,
  type Space,
} from "../shared/board.ts";
import { loadQuizSeen, loadSeen } from "../shared/quiz.ts";
import { preloadChestShots } from "../shared/party.ts";
import { SPELLING_SEEN_KEY } from "../shared/spelling.ts";
import { ChatBar, ChestPlay, Die, ScoreReveal, canAct, useBoardView } from "./Table.tsx";
import { effectChips } from "../components/spin.tsx";

// Card colours match the board exactly: one shared source (spaceBand).
function deedBand(space: Space): string {
  return spaceBand(space);
}

type Priced = Extract<Space, { kind: "city" | "public" }>;
type Sheet = { kind: "wallet" | "buy" | "view"; index: number } | null;

export function ControllerScreen({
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
  const [offset, setOffset] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [sellConfirm, setSellConfirm] = useState<{ index: number; kind: "sell" } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const sent = useRef("");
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

  const chestGamesKey = room ? (room.table.settings.chestGames ?? []).join(",") : "";
  useEffect(() => {
    if (chestGamesKey) preloadChestShots(chestGamesKey.split(",") as never[]);
    else if (room) preloadChestShots();
  }, [chestGamesKey, room != null]);
  const sending = useRef(false);
  // Controller timing: the controller must NOT update before the counter
  // is seen moving on the TV. Run the same delayed board view as the TV
  // host (silent — the TV plays the roll/hop sounds) and render from the
  // delayed table, so cash, turn, prompts and the Roll button only change
  // once the token move has played out on the TV. This hook must run before
  // the early returns below, so the hook order never changes.
  const view = useBoardView(room?.table ?? null, true);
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
  if (!room) return <div className="screen tv-ctrl"><p className="note">Opening your controller…</p></div>;
  const delayed = view.table ?? room.table;
  // Party Chest play/result and Cash or Spin read the LIVE table, not the
  // delayed board view: live Kuiz/Spelling scores, the result and Back to
  // the board must update at once on the phone, not when the token-move
  // queue drains. The delayed view still governs ordinary board play, so
  // the controller never jumps ahead of the TV token.
  const useLiveTable =
    room.table.phase === "spin" ||
    room.table.phase === "chest-done" ||
    room.table.phase === "chest" ||
    (delayed.phase === "chest-done" && (room.table.phase as string) !== "chest-done");
  const table = useLiveTable ? room.table : delayed;
  const me = table.seats.find((seat) => seat.id === playerId) ?? null;
  if (!me) return <div className="screen tv-ctrl"><p className="note">You&rsquo;re not at this table.</p></div>;

  return (
    <ControllerBody
      room={{ ...room, table }}
      me={me}
      playerId={playerId}
      code={code}
      busy={busy}
      error={error}
      offset={offset}
      animating={view.animating}
      sheet={sheet}
      setSheet={setSheet}
      sellConfirm={sellConfirm}
      setSellConfirm={setSellConfirm}
      chatOpen={chatOpen}
      setChatOpen={setChatOpen}
      choice={choice}
      onChoice={onChoice}
      sample={sample}
      live={live}
      sent={sent}
      onSend={(command) => void send(command)}
      onProgress={(correct) => void sendProgress(correct)}
      onExit={onExit}
    />
  );
}

function ControllerBody({
  room,
  me,
  playerId,
  code,
  busy,
  error,
  offset,
  animating,
  sheet,
  setSheet,
  sellConfirm,
  setSellConfirm,
  chatOpen,
  setChatOpen,
  choice,
  onChoice,
  sample,
  live,
  sent,
  onSend,
  onProgress,
  onExit,
}: {
  room: SavedRoom;
  me: Seat;
  playerId: string;
  code: string;
  busy: boolean;
  error: string;
  offset: number;
  animating: boolean;
  sheet: Sheet;
  setSheet: Dispatch<SetStateAction<Sheet>>;
  sellConfirm: { index: number; kind: "sell" } | null;
  setSellConfirm: (value: { index: number; kind: "sell" } | null) => void;
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  choice: MotionChoice;
  onChoice: (choice: Exclude<MotionChoice, "unknown">) => void;
  sample: MutableRefObject<MotionSample>;
  live: boolean;
  sent: { current: string };
  onSend: (command: Command) => void;
  onProgress: (correct: number) => void;
  onExit: () => void;
}) {
  const table = room.table;
  const turnSeat = table.seats[table.turn] ?? null;
  const myTurn = turnSeat?.id === me.id;
  const owned = SPACES.map((space, index) => ({ space, index, lot: table.lots[index] })).filter(
    (item): item is { space: Priced; index: number; lot: Lot } =>
      item.lot?.owner === me.id && (item.space.kind === "city" || item.space.kind === "public"),
  );
  const [expandedStack, setExpandedStack] = useState<string | null>(null);
  // Card flutter: deeds stack by set colour (shops together as one
  // gold stack); tapping a stack expands it, tapping a card opens it.
  const stacks: { key: string; label: string; colour: string; items: typeof owned; fullSet: boolean }[] = [];
  for (const item of owned) {
    const key = item.space.kind === "city" ? item.space.group : "shops";
    let stack = stacks.find((entry) => entry.key === key);
    if (!stack) {
      stack = {
        key,
        label: key === "shops" ? "Shops" : `${key[0].toUpperCase()}${key.slice(1)} set`,
        colour: deedBand(item.space),
        items: [],
        fullSet: false,
      };
      stacks.push(stack);
    }
    stack.items.push(item);
  }
  for (const stack of stacks) {
    stack.fullSet = stack.key !== "shops" && stack.items.some((item) => ownsSet(table, me.id, item.index));
  }
  const expanded = stacks.find((stack) => stack.key === expandedStack) ?? null;
  const canRoll = !animating && table.phase === "turn" && myTurn && me.jail === 0 && canAct(table, me.id) && !table.locked && !table.pendingTravel;
  const jailed = me.justJailed && me.jail > 0 && !table.locked;
  const buyIndex = table.phase === "buy" && myTurn && canAct(table, me.id) ? me.pos : null;
  const due = table.dues[0];
  const secs = table.phase === "chest" || table.phase === "lobby" || table.phase === "over"
    ? null
    : Math.max(0, Math.ceil((1 - (Date.now() + offset - table.turnStartedAt) / TURN_MS) * (TURN_MS / 1000)));
  const clock = secs == null ? "" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  // Landing on a property slides its deed up with Buy/Pass.
  useEffect(() => {
    if (buyIndex != null) setSheet({ kind: "buy", index: buyIndex });
    else setSheet((current) => (current?.kind === "buy" ? null : current));
  }, [buyIndex]);
  // A fresh sheet starts without a sell confirm showing.
  useEffect(() => {
    setSellConfirm(null);
  }, [sheet?.kind, sheet?.index]);

  const openWallet = (index: number) => {
    press();
    setSheet({ kind: "wallet", index });
  };

  return (
    <div className="screen tv-ctrl" data-testid="controller">
      <div className="ctrl-top-btns">
        <button type="button" className="ctrl-chat-btn" data-testid="ctrl-chat-btn" onClick={() => { press(); setChatOpen(!chatOpen); }}>Chat</button>
        <button type="button" className="ctrl-leave" onClick={() => { press(); void leaveRoom(code, playerId).catch(() => undefined).finally(onExit); }}>Leave</button>
      </div>
      <div className="ctrl-head-card">
        <span className="ctrl-me">
          <i style={{ background: me.hue }}>{me.name.slice(0, 1)}</i>
          <span className="ctrl-me-text">
            <b>{me.name}</b>
            <small>You&rsquo;re on {SPACES[me.pos]?.name ?? ""} ·</small>
            <small>Round {table.lap + 1}</small>
          </span>
        </span>
        <span className="ctrl-money">
          <b><Cash value={me.cash} /></b>
          <small>Cash · Worth <Cash value={netWorth(table, me)} /></small>
        </span>
      </div>

      <div className="ctrl-standings" data-testid="ctrl-standings">
        {table.seats.map((seat) => (
          <span key={seat.id} className={`ctrl-chip${seat.id === turnSeat?.id ? " is-turn" : ""}${seat.id === me.id ? " is-me" : ""}${seat.out ? " is-out" : ""}`}>
            <i style={{ background: seat.hue }}>{seat.name.slice(0, 1)}</i>
            <b><Cash value={netWorth(table, seat)} /></b>
          </span>
        ))}
      </div>

      <p className="ctrl-turn" data-testid="ctrl-turn">
        {table.phase === "chest" ? "Party Chest" : table.phase === "chest-done" ? "Party Chest result" : table.phase === "auction" ? "Auction" : myTurn ? "Your go" : `${turnSeat?.name ?? "Someone"}’s go`}
        {clock ? <span className="ctrl-clock">{clock}</span> : null}
      </p>

      {effectChips(table, me.id).length ? <p className="effect-chips">{effectChips(table, me.id).map((chip) => <span key={chip}>{chip}</span>)}</p> : null}
      {error ? <p className="error"><CashLine text={error} /></p> : null}

      <div className="ctrl-main">
        {me.out ? (
          <p className="note">You&rsquo;re out of the game — the board is on the TV.</p>
        ) : table.phase === "chest" ? (
          <div className="ctrl-chest">
            <ChestPlay
              room={room}
              playerId={playerId}
              choice={choice}
              onChoice={onChoice}
              sample={sample}
              live={live}
              sent={sent}
              offset={offset}
              onReady={() => {
                const chest = room.table.chest;
                void onSend({ type: "ready", seen: chest?.game === "spelling" ? loadSeen(SPELLING_SEEN_KEY) : loadQuizSeen() });
              }}
              onScored={(outcome) => {
                void submitChestScore(code, playerId, { native: Number(outcome.native), text: outcome.text }).catch(() => undefined);
              }}
              onProgress={onProgress}
            />
          </div>
        ) : table.phase === "chest-done" ? (
          <div className="ctrl-result" data-testid="chest-result">
            <p className="eyebrow">Party Chest</p>
            <h2><CashLine text={table.chest?.result || "Party Chest"} /></h2>
            {table.chest?.prize ? <p data-testid="chest-prize">Prize: <Cash value={table.chest.prize} /></p> : null}
            <ScoreReveal table={table} />
            <button type="button" className="ctrl-gold-btn" data-testid="chest-next" disabled={busy} onClick={() => { press(); onSend({ type: "chestNext" }); }}>Back to the board</button>
          </div>
        ) : room.table.phase === "spin" && room.table.spin ? (
          <div className="ctrl-auction" data-testid="spin-panel">
            <p className="eyebrow">Spin or Cash — look at the TV</p>
            {room.table.spin?.seatId !== me.id ? (
              <p className="ctrl-note">{table.seats.find((seat) => seat.id === room.table.spin?.seatId)?.name ?? "Someone"} is on Go… watch the TV.</p>
            ) : room.table.spin?.stage === "choice" ? (
              <div className="stacked">
                <button type="button" className="spin-btn-spin" data-testid="spin-spin" disabled={busy} onClick={() => { press(); onSend({ type: "spinSpin" }); }}>SPIN</button>
                <button type="button" className="spin-btn-cash" data-testid="spin-cash" disabled={busy} onClick={() => { press(); onSend({ type: "spinCash" }); }}>CASH £200</button>
              </div>
            ) : room.table.spin?.stage === "wheel" ? (
              <div className="stacked">
                <button type="button" className="spin-btn-stop" data-testid="spin-stop" disabled={busy} onClick={() => { press(); onSend({ type: "spinStop" }); }}>STOP</button>
              </div>
            ) : room.table.spin?.stage === "pick" && room.table.spin.pickKind ? (
              <>
                <h3>Choose a property</h3>
                <div className="spin-pick-list">
                  {spinChoices(room.table, me, room.table.spin.pickKind).map((index) => (
                    <button key={index} type="button" className="ctrl-prop-row" data-testid={`spin-pick-${index}`} disabled={busy} onClick={() => { press(); onSend({ type: "spinPick", space: index }); }}>
                      <span><span className="ctrl-pick-band" style={{ background: deedBand(SPACES[index]), display: "inline-block", width: 14, height: 14, marginRight: 8 }} />{SPACES[index].name}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="ctrl-note">{room.table.spin?.message} Look at the TV.</p>
            )}
            {room.table.spin?.stage === "result" ? <p className="ctrl-note" data-testid="spin-result-note">{room.table.spin.message}</p> : null}
          </div>
        ) : table.phase === "auction" && table.auction ? (
          <AuctionPanel room={room} me={me} busy={busy} onSend={onSend} onViewDeed={(index) => { press(); setSheet({ kind: "view", index }); }} />
        ) : table.phase === "card" && table.fortune && "kind" in table.fortune ? (
          <CardPanel room={room} me={me} busy={busy} onSend={onSend} />
        ) : table.phase === "debt" ? (
          <div className="ctrl-note" data-testid="debt-note">
            {due?.from === me.id ? <>Sell something to cover <Cash value={due.amount} /> — tap a deed below.</> : "Waiting on a sale."}
          </div>
        ) : table.phase === "buy" && buyIndex != null ? (
          <div className="ctrl-note">Your deed is below — buy it or pass.</div>
        ) : jailed ? (
          <div className="ctrl-jail" data-testid="jail-panel">
            <p className="ctrl-note">Walkies.</p>
            <button type="button" className="ctrl-gold-btn" data-testid="jail-pay" disabled={busy || me.cash < 150} onClick={() => { press(); onSend({ type: "jailPay" }); }}>Pay <Cash value={150} /> for a dog walker</button>
            <button type="button" className="ctrl-ghost-btn" data-testid="jail-stay" disabled={busy} onClick={() => { press(); onSend({ type: "jailStay" }); }}>Take Arlo for a walk</button>
          </div>
        ) : (
          <div className="ctrl-roll-area" data-testid="roll-area">
            {!myTurn && turnSeat ? (
              <p className="ctrl-turn-banner" data-testid="turn-banner"><b>{turnSeat.name}</b> is rolling… watch the TV</p>
            ) : null}
            <div className="ctrl-dice" data-testid="ctrl-dice">
              {table.settings.twoDice ? (
                <>
                  <Die face={table.die ?? 1} tumbling={false} color={turnSeat?.hue ?? "#be0311"} />
                  <Die face={table.die2 ?? 1} tumbling={false} color={turnSeat?.hue ?? "#be0311"} testId="die-2" />
                </>
              ) : (
                <Die face={table.die ?? 1} tumbling={false} color={turnSeat?.hue ?? "#be0311"} />
              )}
            </div>
            {canRoll ? (
              <button
                type="button"
                className="ctrl-roll"
                data-testid="roll"
                disabled={busy}
                onClick={() => { press(); onSend({ type: "roll" }); }}
              >{table.held ? "ROLL AGAIN" : "ROLL"}<small>TAP TO THROW</small></button>
            ) : (
              <button type="button" className="ctrl-roll is-off" data-testid="roll" disabled>
                ROLL<small>{myTurn && animating ? "MOVING…" : "NOT YOUR GO"}</small>
              </button>
            )}
            <p className="ctrl-roll-hint">
              {table.phase === "turn" ? (myTurn ? (table.held ? "You rolled a double — roll again." : "It's your go — the board's watching on TV.") : `Waiting for ${turnSeat?.name ?? "the next player"}…`) : "Watch the TV."}
            </p>
          </div>
        )}
      </div>

      {/* Property deeds stacked by colour along the bottom edge.
          Tap a stack to expand it; tap a card to lift it out. */}
      {owned.length > 0 && (table.phase === "turn" || table.phase === "debt") && !me.out ? (
        <div className="ctrl-props" data-testid="ctrl-props">
          <div className="ctrl-props-head">
            <span>Your properties · {owned.length}</span>
            <span>{expanded ? "Tap a card to lift it out" : "Tap a colour stack"}</span>
          </div>
          {expanded ? (
            <div className="ctrl-stack-expanded" data-testid={`stack-expanded-${expanded.key}`}>
              <button type="button" className="ctrl-stack-close" data-testid="stack-close" onClick={() => { press(); setExpandedStack(null); }}>
                {expanded.label}{expanded.fullSet ? " · full set" : ""} ×
              </button>
              <div className="ctrl-stack-cards">
                {expanded.items.map((item) => (
                  <button
                    key={item.index}
                    type="button"
                    className="ctrl-mini-deed is-expanded-card"
                    data-testid={`mini-deed-${item.index}`}
                    onClick={() => openWallet(item.index)}
                  >
                    <span className="ctrl-mini-band" style={{ background: deedBand(item.space) }}>
                      <span className="ctrl-mini-deed-label">TITLE DEED</span>
                      <span className="ctrl-mini-name">{item.space.name}</span>
                    </span>
                    <span className="ctrl-mini-price"><Cash value={item.space.price} /></span>
                    {item.lot && item.lot.buildings > 0 ? (
                      <span className="ctrl-mini-houses" aria-label={`${item.lot.buildings} building${item.lot.buildings === 1 ? "" : "s"}`}>
                        {Array.from({ length: Math.min(3, item.lot.buildings) }, (_, h) => <i key={h} />)}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="ctrl-fan ctrl-stacks" data-testid="ctrl-fan">
            {stacks.map((stack) => {
              const top = stack.items[stack.items.length - 1];
              const isOpen = expandedStack === stack.key;
              return (
                <button
                  key={stack.key}
                  type="button"
                  className={`ctrl-stack${isOpen ? " is-open" : ""}${stack.fullSet ? " is-full-set" : ""}`}
                  data-testid={`card-stack-${stack.key}`}
                  data-count={stack.items.length}
                  aria-expanded={isOpen}
                  aria-label={`${stack.label}, ${stack.items.length} ${stack.items.length === 1 ? "card" : "cards"}${stack.fullSet ? ", full set" : ""}`}
                  onClick={() => {
                    press();
                    if (stack.items.length === 1) openWallet(top.index);
                    else setExpandedStack(isOpen ? null : stack.key);
                  }}
                >
                  {stack.items.slice(0, 3).map((item, i) => (
                    <span
                      key={item.index}
                      className="ctrl-mini-deed ctrl-stack-card"
                      style={{ transform: `translate(${i * 4 - 4}px, ${-i * 3}px) rotate(${(i - 1) * 3}deg)`, zIndex: i }}
                    >
                      <span className="ctrl-mini-band" style={{ background: deedBand(item.space) }}>
                        <span className="ctrl-mini-deed-label">TITLE DEED</span>
                        <span className="ctrl-mini-name">{i === Math.min(3, stack.items.length) - 1 ? top.space.name : ""}</span>
                      </span>
                      {i === Math.min(3, stack.items.length) - 1 ? <span className="ctrl-mini-price"><Cash value={top.space.price} /></span> : null}
                    </span>
                  ))}
                  <span className="ctrl-stack-count">{stack.items.length}</span>
                  {stack.fullSet ? <span className="ctrl-stack-set">SET</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {chatOpen && table.settings.chat !== false ? (
        <div className="ctrl-chat" data-testid="ctrl-chat">
          <button type="button" className="ctrl-chat-close" onClick={() => { press(); setChatOpen(false); }}>Close chat</button>
          <ChatBar
            messages={table.chat ?? []}
            seats={table.seats}
            meId={playerId}
            onSend={(text) => { onSend({ type: "chat", text }); }}
          />
        </div>
      ) : null}

      {sheet ? (
        <DeedSheet
          room={room}
          me={me}
          index={sheet.index}
          kind={sheet.kind}
          busy={busy}
          sellConfirm={sellConfirm}
          onSellConfirm={setSellConfirm}
          onSend={onSend}
          onClose={() => { press(); setSheet(null); }}
        />
      ) : null}
    </div>
  );
}

// The full title deed, sliding up from the bottom — the mock-up's deed,
// with the game's own prices and rents.
function DeedSheet({
  room,
  me,
  index,
  kind,
  busy,
  sellConfirm,
  onSellConfirm,
  onSend,
  onClose,
}: {
  room: SavedRoom;
  me: Seat;
  index: number;
  kind: "wallet" | "buy" | "view";
  busy: boolean;
  sellConfirm: { index: number; kind: "sell" } | null;
  onSellConfirm: (value: { index: number; kind: "sell" } | null) => void;
  onSend: (command: Command) => void;
  onClose: () => void;
}) {
  const table = room.table;
  const space = SPACES[index];
  const lot = table.lots[index];
  if (!space || (space.kind !== "city" && space.kind !== "public")) return null;
  const priced: Priced = space;
  const mine = lot?.owner === me.id;
  const buildings = priced.kind === "city" ? (lot?.buildings ?? 0) : 0;
  const sellPrice = saleValue(priced.price + (priced.kind === "city" ? buildings * priced.build : 0));
  const canBuild = kind === "wallet" && mine && table.phase === "turn" && priced.kind === "city" && buildings < 3 && me.cash >= priced.build && buildChoices(table, me.id).includes(index);
  const buying = kind === "buy" && table.phase === "buy";
  const confirmItem = sellConfirm && sellConfirm.index === index ? sellConfirm : null;
  const confirmPrice = confirmItem ? sellPrice : 0;
  return (
    <div className="ctrl-sheet-wrap" data-testid="deed-sheet">
      {/* The buy deed is modal: the player must Buy or Pass, not dismiss it. */}
      <button type="button" className="ctrl-scrim" aria-label="Put back" disabled={buying} onClick={buying ? undefined : onClose} />
      <div className="ctrl-sheet">
        <div className="ctrl-deed">
          <div className="ctrl-deed-band" style={{ background: deedBand(priced) }}>
            <span>Title deed</span>
            <strong>{priced.name}</strong>
          </div>
          <div className="ctrl-deed-body">
            <p className="ctrl-deed-price">Price <b><Cash value={priced.price} /></b></p>
            {priced.kind === "city" ? (
              <table className="ctrl-rents">
                <tbody>
                  <tr><td>Rent</td><td><Cash value={priced.rent[0]} /></td></tr>
                  <tr><td>With 1 building</td><td><Cash value={priced.rent[1]} /></td></tr>
                  <tr><td>With 2 buildings</td><td><Cash value={priced.rent[2]} /></td></tr>
                  <tr><td>With 3 buildings</td><td><Cash value={priced.rent[3]} /></td></tr>
                </tbody>
              </table>
            ) : (
              <p className="ctrl-deed-note">Rent <Cash value={PUBLIC_RENT} /> for each public owned.</p>
            )}
            {priced.kind === "city" ? (
              <p className="ctrl-deed-costs">Each building costs <b><Cash value={priced.build} /></b>{buildings > 0 ? <> · {buildings} built</> : null}</p>
            ) : null}
            {(table.lots[index]?.super ?? 0) > 0 ? <p className="ctrl-deed-costs">★ Super extension <b>+£250 rent</b></p> : null}
            <p className="ctrl-deed-costs">Mortgage value <b><Cash value={Math.floor(priced.price / 2)} /></b></p>
            <p className="ctrl-deed-fine">Owning the full set raises the rent. Rent is charged when another player lands here.</p>
          </div>
        </div>
        {confirmItem ? (
          <div className="ctrl-sheet-confirm" data-testid="sell-confirm">
            <p>Sell {priced.name} for <Cash value={confirmPrice} />?</p>
            <div className="ctrl-sheet-btns">
              <button type="button" className="ctrl-gold-btn" data-testid="sell-confirm-btn" disabled={busy} onClick={() => { press(); onSend({ type: confirmItem.kind, space: index }); onSellConfirm(null); onClose(); }}>Confirm</button>
              <button type="button" className="ctrl-ghost-btn" data-testid="sell-cancel" onClick={() => { press(); onSellConfirm(null); }}>Cancel</button>
            </div>
          </div>
        ) : buying ? (
          <div className="ctrl-sheet-btns">
            <button type="button" className="ctrl-ghost-btn" data-testid="pass" disabled={busy} onClick={() => { press(); onSend({ type: "pass" }); onClose(); }}>Pass</button>
            {me.cash >= priced.price ? (
              <button type="button" className="ctrl-gold-btn" data-testid="buy" disabled={busy} onClick={() => { press(); onSend({ type: "buy" }); onClose(); }}>Buy <Cash value={priced.price} /></button>
            ) : null}
          </div>
        ) : kind === "wallet" && mine ? (
          <div className="ctrl-sheet-btns">
            <button type="button" className="ctrl-ghost-btn" data-testid="deed-put-back" onClick={onClose}>Put back</button>
            {canBuild ? (
              <button type="button" className="ctrl-gold-btn" data-testid="deed-build" disabled={busy} onClick={() => { press(); onSend({ type: "build", space: index }); onClose(); }}>Build <Cash value={priced.build} /></button>
            ) : null}
            <button type="button" className="ctrl-ghost-btn" data-testid="deed-sell" disabled={busy} onClick={() => { press(); onSellConfirm({ index, kind: "sell" }); }}>Sell <Cash value={sellPrice} /></button>
          </div>
        ) : (
          <div className="ctrl-sheet-btns">
            <button type="button" className="ctrl-ghost-btn" data-testid="deed-put-back" onClick={onClose}>Put back</button>
          </div>
        )}
      </div>
    </div>
  );
}

// TV auction, Kiren's simple flow: Auction/Pass stacked, pick your own
// card from the colour stacks, player list (left-rail card look, dots +
// count), colour box, property, detail card Pass/Confirm, then the other
// player gets Pass/Confirm.
function AuctionPanel({
  room,
  me,
  busy,
  onSend,
  onViewDeed,
}: {
  room: SavedRoom;
  me: Seat;
  busy: boolean;
  onSend: (command: Command) => void;
  onViewDeed: (index: number) => void;
}) {
  const table = room.table;
  const auction = table.auction;
  const [personId, setPersonId] = useState<string | null>(null);
  const [colour, setColour] = useState<string | null>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [openStack, setOpenStack] = useState<string | null>(null);
  if (!auction) return null;
  const lander = table.seats.find((seat) => seat.id === auction.landerId);
  const partner = auction.partnerId ? table.seats.find((seat) => seat.id === auction.partnerId) : null;
  const ownedBy = (seatId: string) => SPACES.map((space, index) => ({ space, index, lot: table.lots[index] })).filter(
    (item): item is { space: Priced; index: number; lot: Lot } =>
      item.lot?.owner === seatId && (item.space.kind === "city" || item.space.kind === "public"),
  );
  const rivals = table.seats.filter((seat) => seat.id !== auction.landerId && !seat.out);
  const iAmLander = auction.landerId === me.id;
  const iAmPartner = auction.partnerId === me.id;
  const groupKey = (space: Priced) => (space.kind === "city" ? space.group : "shops");
  const groupLabel = (key: string) => (key === "shops" ? "Shops" : `${key[0].toUpperCase()}${key.slice(1)} set`);
  const propRow = (item: { space: Priced; index: number; lot: Lot }, ownerId: string, onPick: () => void) => {
    const fullSet = ownsSet(table, ownerId, item.index);
    return (
      <button
        key={item.index}
        type="button"
        className={`ctrl-prop-row${fullSet ? " is-greyed" : ""}`}
        data-testid={`auction-pick-${item.index}`}
        disabled={busy || fullSet}
        onClick={() => { press(); onPick(); }}
      >
        <span>
          <span className="ctrl-pick-band" style={{ background: deedBand(item.space), display: "inline-block", width: 14, height: 14, marginRight: 8 }} />
          {item.space.name}{item.lot.buildings > 0 ? ` ${item.lot.buildings}▲` : ""}
          {fullSet ? <small>Complete set — can't trade</small> : null}
        </span>
        <span><Cash value={item.space.price} /></span>
      </button>
    );
  };

  if (auction.step === "offer") {
    if (!iAmLander) return <div className="ctrl-note" data-testid="auction-panel">{lander?.name ?? "Someone"} landed on Auction…</div>;
    const canAuction = tradeableCount(table, me.id) > 0;
    return (
      <div className="ctrl-auction" data-testid="auction-panel">
        <p className="eyebrow">Auction</p>
        <h3>{canAuction ? "Swap a property?" : "Nothing to auction — your properties are in complete sets, or you own none yet."}</h3>
        <div className="stacked">
          {canAuction ? <button type="button" className="is-auction" data-testid="auction-start" disabled={busy} onClick={() => { press(); onSend({ type: "auctionStart" }); }}>Auction</button> : null}
          <button type="button" className="is-pass" data-testid="auction-pass" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPass" }); }}>Pass</button>
        </div>
      </div>
    );
  }

  if (auction.step === "lander") {
    if (!iAmLander) return <div className="ctrl-note" data-testid="auction-panel">{lander?.name ?? "Someone"} is choosing a property to put up…</div>;
    const mine = ownedBy(me.id);
    const stacks = [...new Set(mine.map((item) => groupKey(item.space)))];
    return (
      <div className="ctrl-auction" data-testid="auction-panel">
        <p className="eyebrow">Auction</p>
        <h3>Pick your card</h3>
        <div className="spin-pick-list">
          {stacks.map((key) => {
            const items = mine.filter((item) => groupKey(item.space) === key);
            const open = openStack === key || stacks.length === 1;
            return (
              <div key={key} className="ctrl-colour-box">
                <button type="button" style={{ background: deedBand(items[0].space) }} data-testid={`auction-stack-${key}`} onClick={() => { press(); setOpenStack(open && stacks.length > 1 ? null : key); }}>
                  <span>{groupLabel(key)}</span><span>{items.length} {open ? "▾" : "▸"}</span>
                </button>
                {open ? items.map((item) => propRow(item, me.id, () => onSend({ type: "auctionSelect", space: item.index }))) : null}
              </div>
            );
          })}
        </div>
        <div className="ctrl-sheet-btns">
          <button type="button" className="ctrl-ghost-btn" data-testid="auction-back" disabled={busy} onClick={() => { press(); onSend({ type: "auctionBack" }); }}>Back</button>
          <button type="button" className="ctrl-ghost-btn" data-testid="auction-pass" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPass" }); }}>Pass</button>
          <button type="button" className="ctrl-gold-btn" data-testid="auction-confirm" disabled={busy || auction.pick == null} onClick={() => { press(); onSend({ type: "auctionConfirm" }); }}>Confirm</button>
        </div>
      </div>
    );
  }

  if (auction.step === "who" || auction.step === "partner") {
    if (!iAmLander) return <div className="ctrl-note" data-testid="auction-panel">{lander?.name ?? "Someone"} is choosing who to trade with…</div>;
    const person = personId ? table.seats.find((seat) => seat.id === personId) : null;
    if (person && detail != null) {
      const space = SPACES[detail];
      if (space.kind === "city" || space.kind === "public") {
        return (
          <div className="ctrl-auction" data-testid="auction-panel">
            <p className="eyebrow">Auction</p>
            <div className="ctrl-detail" data-testid="auction-detail">
              <header style={{ background: deedBand(space) }}>{space.name}</header>
              <div className="body">
                <p>{person.name}’s property · <Cash value={space.price} /></p>
                <p>Swap for your {auction.landerSpace != null ? SPACES[auction.landerSpace].name : "property"}? You both collect £100.</p>
              </div>
              <div className="row">
                <button type="button" className="is-pass big-btn" data-testid="auction-detail-pass" disabled={busy} onClick={() => { press(); setDetail(null); }}>Pass</button>
                <button type="button" className="is-confirm big-btn" data-testid="auction-detail-confirm" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPickPartner", playerId: person.id, space: detail }); }}>Confirm</button>
              </div>
            </div>
          </div>
        );
      }
    }
    if (person) {
      const items = ownedBy(person.id);
      const colours = [...new Set(items.map((item) => groupKey(item.space)))];
      return (
        <div className="ctrl-auction" data-testid="auction-panel">
          <p className="eyebrow">Auction</p>
          <h3>{person.name}’s properties</h3>
          {items.length === 0 ? <p className="ctrl-note">{person.name} owns no properties.</p> : null}
          <div className="spin-pick-list">
            {colours.map((key) => {
              const groupItems = items.filter((item) => groupKey(item.space) === key);
              const open = colour === key || colours.length === 1;
              return (
                <div key={key} className="ctrl-colour-box">
                  <button type="button" style={{ background: deedBand(groupItems[0].space) }} data-testid={`auction-colour-${key}`} onClick={() => { press(); setColour(open && colours.length > 1 ? null : key); }}>
                    <span>{groupLabel(key)}</span><span>{groupItems.length} {open ? "▾" : "▸"}</span>
                  </button>
                  {open ? groupItems.map((item) => propRow(item, person.id, () => setDetail(item.index))) : null}
                </div>
              );
            })}
          </div>
          <div className="ctrl-sheet-btns">
            <button type="button" className="ctrl-ghost-btn" data-testid="auction-back" disabled={busy} onClick={() => { press(); setPersonId(null); setColour(null); }}>Back</button>
            <button type="button" className="ctrl-ghost-btn" data-testid="auction-pass" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPass" }); }}>Pass</button>
          </div>
        </div>
      );
    }
    return (
      <div className="ctrl-auction" data-testid="auction-panel">
        <p className="eyebrow">Auction</p>
        <h3>Trade with who?</h3>
        <div className="spin-pick-list">
          {rivals.map((seat) => {
            const items = ownedBy(seat.id);
            return (
              <button key={seat.id} type="button" className="ctrl-player-card" data-testid={`auction-who-${seat.id}`} disabled={busy} onClick={() => { press(); setPersonId(seat.id); setColour(null); setDetail(null); }}>
                <i style={{ background: seat.hue, width: 34, height: 34, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, color: "#fff" }}>{seat.name.slice(0, 1)}</i>
                <span className="who">
                  <b>{seat.name}{seat.jail > 0 ? " · Walkies" : ""}</b>
                  <span className="dots">{items.map((item) => <i key={item.index} style={{ background: deedBand(item.space) }} />)}</span>
                </span>
                <span>{items.length} {items.length === 1 ? "property" : "properties"}</span>
              </button>
            );
          })}
        </div>
        <div className="ctrl-sheet-btns">
          <button type="button" className="ctrl-ghost-btn" data-testid="auction-back" disabled={busy} onClick={() => { press(); onSend({ type: "auctionBack" }); }}>Back</button>
          <button type="button" className="ctrl-ghost-btn" data-testid="auction-pass" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPass" }); }}>Pass</button>
        </div>
      </div>
    );
  }

  const landerSpace = auction.landerSpace != null ? SPACES[auction.landerSpace] : null;
  const partnerSpace = auction.partnerSpace != null ? SPACES[auction.partnerSpace] : null;
  const deciderIsPartner = auction.acceptBy === "partner";
  const iDecide = deciderIsPartner ? iAmPartner : iAmLander;
  const decider = deciderIsPartner ? partner : lander;
  return (
    <div className="ctrl-auction" data-testid="auction-panel">
      <p className="eyebrow">Auction</p>
      <h3>Swap?</h3>
      <div className="ctrl-swap" data-testid="auction-swap">
        <button type="button" className="ctrl-swap-card" onClick={() => { if (auction.landerSpace != null) onViewDeed(auction.landerSpace); }}>
          <span className="ctrl-swap-band" style={{ background: landerSpace ? deedBand(landerSpace) : "#888" }} />
          <b>{landerSpace?.name ?? "—"}</b>
          <span>{lander?.name ?? ""}</span>
          <span><Cash value={landerSpace && (landerSpace.kind === "city" || landerSpace.kind === "public") ? landerSpace.price : 0} /></span>
        </button>
        <span className="ctrl-swap-badge">Swap</span>
        <button type="button" className="ctrl-swap-card" onClick={() => { if (auction.partnerSpace != null) onViewDeed(auction.partnerSpace); }}>
          <span className="ctrl-swap-band" style={{ background: partnerSpace ? deedBand(partnerSpace) : "#888" }} />
          <b>{partnerSpace?.name ?? "—"}</b>
          <span>{partner?.name ?? ""}</span>
          <span><Cash value={partnerSpace && (partnerSpace.kind === "city" || partnerSpace.kind === "public") ? partnerSpace.price : 0} /></span>
        </button>
      </div>
      {iDecide ? (
        <div className="stacked">
          <button type="button" className="is-confirm" data-testid="auction-accept" disabled={busy} onClick={() => { press(); onSend({ type: "auctionConfirm" }); }}>Confirm</button>
          <button type="button" className="is-pass" data-testid="auction-decline" disabled={busy} onClick={() => { press(); onSend({ type: "auctionPass" }); }}>Pass</button>
        </div>
      ) : (
        <p className="ctrl-note">Waiting for {decider?.name ?? "the other player"} to confirm or pass…</p>
      )}
    </div>
  );
}

// A Fortune card on the phone: the targets are a tappable list (there is
// no board to tap on a controller).
function CardPanel({
  room,
  me,
  busy,
  onSend,
}: {
  room: SavedRoom;
  me: Seat;
  busy: boolean;
  onSend: (command: Command) => void;
}) {
  const table = room.table;
  const fortune = table.fortune;
  if (!fortune || !("kind" in fortune)) return null;
  if (!canAct(table, me.id)) {
    const turnSeat = table.seats[table.turn];
    return <div className="ctrl-note">{turnSeat?.name ?? "Someone"} is playing a Fortune card…</div>;
  }
  const title = fortune.kind === "heist" ? "Heist" : fortune.kind === "swap" ? "Forced auction" : fortune.kind === "annex" ? "Annex" : fortune.kind === "summer" ? "Summer house" : "Online shop";
  const note = fortune.step === "theirs"
    ? "Choose an opponent's property."
    : fortune.kind === "heist"
      ? "Steal a property that is not in a full set."
      : fortune.kind === "annex"
        ? "Add £25 rent. You can stack these."
        : fortune.kind === "summer"
          ? "Add £75 rent. It cannot share a property with an Annex."
          : fortune.kind === "shop"
            ? "Tap a property to buy it."
            : "Choose one of your properties, then one of theirs.";
  const targets = cardTargets(table);
  if (fortune.kind === "shop" && fortune.pick != null) {
    const space = SPACES[fortune.pick];
    const priced = space && (space.kind === "city" || space.kind === "public") ? space : null;
    if (!priced) return <div className="ctrl-note">Tap a highlighted property.</div>;
    return (
      <div className="ctrl-card" data-testid="card-play">
        <p className="eyebrow">Fortune</p>
        <h2>{priced.name}</h2>
        <p className="ctrl-note">Buy for <Cash value={priced.price} /></p>
        <div className="ctrl-sheet-btns">
          <button type="button" className="ctrl-ghost-btn" data-testid="card-pass" disabled={busy} onClick={() => { press(); onSend({ type: "cardPass" }); }}>Pass</button>
          <button type="button" className="ctrl-gold-btn" data-testid="shop-buy" disabled={busy} onClick={() => { press(); onSend({ type: "cardConfirm" }); }}>Buy</button>
        </div>
      </div>
    );
  }
  return (
    <div className="ctrl-card" data-testid="card-play">
      <p className="eyebrow">Fortune</p>
      <h2>{title}</h2>
      <p className="ctrl-note">{note}</p>
      <div className="ctrl-pick-list">
        {targets.map((index) => {
          const space = SPACES[index];
          if (!space || (space.kind !== "city" && space.kind !== "public")) return null;
          const lot = table.lots[index];
          return (
            <button
              key={index}
              type="button"
              className={`ctrl-pick-row${fortune.pick === index ? " is-pick" : ""}`}
              data-testid={`card-pick-${index}`}
              onClick={() => { press(); onSend({ type: "cardPick", space: index }); }}
            >
              <span className="ctrl-pick-band" style={{ background: deedBand(space) }} />
              <span className="ctrl-pick-name">{space.name}</span>
              {lot && lot.buildings > 0 ? <span className="ctrl-pick-builds">{lot.buildings}▲</span> : null}
              <span className="ctrl-pick-price"><Cash value={space.price} /></span>
            </button>
          );
        })}
      </div>
      <div className="ctrl-sheet-btns">
        <button type="button" className="ctrl-ghost-btn" data-testid="card-pass" disabled={busy} onClick={() => { press(); onSend({ type: "cardPass" }); }}>Pass</button>
        {fortune.pick != null ? (
          <button type="button" className="ctrl-gold-btn" data-testid="card-confirm" disabled={busy} onClick={() => { press(); onSend({ type: "cardConfirm" }); }}>Confirm</button>
        ) : null}
      </div>
    </div>
  );
}
