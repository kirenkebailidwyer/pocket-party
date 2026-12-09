import { useEffect, useState } from "react";
import { actTable, ApiError, createRoom, createTvRoom, joinRoom } from "../api.ts";
import { MuteButton } from "../components/ui.tsx";
import { press } from "../feedback.ts";
import { ACTIVE_IDS, normalizeCode } from "../shared/party.ts";

type Panel = "menu" | "single" | "create" | "join" | "rules" | "tv";

export function Home({
  initialCode,
  playerId,
  onRoom,
  onPrivacy,
  onTest,
}: {
  initialCode: string;
  playerId: string;
  onRoom: (code: string, name: string, tv?: boolean) => void;
  onPrivacy: () => void;
  onTest: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(initialCode ? "join" : "menu");
  const [name, setName] = useState("");
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | "bots" | "tv" | "">("");
  const [bots, setBots] = useState(panel === "create" ? 0 : 1);
  // God mode (dev only): title tap -> confirm box -> pick bots -> straight
  // into a game with god mode on. "off" | "confirm" | "setup".
  const [god, setGod] = useState<"off" | "confirm" | "setup">("off");

  useEffect(() => {
    document.body.dataset.mode = "menu";
    document.documentElement.dataset.mode = "menu";
    return () => { delete document.body.dataset.mode; delete document.documentElement.dataset.mode; };
  }, []);

  function back() {
    press();
    setError("");
    setPanel("menu");
  }

  function needName() {
    if (name.trim()) return true;
    setError("Enter a name, up to 12 letters.");
    return false;
  }

  async function create(start: boolean) {
    if (!needName()) return;
    setError("");
    setBusy(start ? "bots" : "create");
    try {
      const data = await createRoom(name, playerId, bots);
      if (!data.room) throw new ApiError(500, "Couldn't open a room.");
      if (start) await actTable(data.room.code, playerId, { type: "start" });
      onRoom(data.room.code, name.trim());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't open a room.");
    } finally {
      setBusy("");
    }
  }

  // TV Mode: this laptop is the TV screen — no seat, no colour, it only
  // watches. Up to 6 players join from their phones with the room code and
  // play from the phone controller. Settings stay on this screen.
  async function createTv() {
    setError("");
    setBusy("tv");
    try {
      const data = await createTvRoom(playerId);
      if (!data.room) throw new ApiError(500, "Couldn't open a TV room.");
      onRoom(data.room.code, "TV", true);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't open a TV room.");
    } finally {
      setBusy("");
    }
  }

  // God mode: create a room with the chosen bot count, turn god mode on,
  // and start straight away — no lobby stop.
  async function godStart(botCount: number) {
    if (!needName()) return;
    setError("");
    setBusy("bots");
    try {
      const data = await createRoom(name, playerId, botCount);
      if (!data.room) throw new ApiError(500, "Couldn't open a room.");
      await actTable(data.room.code, playerId, {
        type: "settings",
        goal: 3000, rounds: 30, rentInJail: true, floor: -500,
        sellToSurvive: false, partyChest: true, chestInstead: "fortune",
        chestGames: [...ACTIVE_IDS], chat: true, god: true,
      });
      await actTable(data.room.code, playerId, { type: "start" });
      onRoom(data.room.code, name.trim());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't open a room.");
    } finally {
      setBusy("");
    }
  }

  async function join() {
    if (!needName()) return;
    setError("");
    const normalized = normalizeCode(code);
    if (!normalized) {
      setError("Check the code. Rooms use 4 letters or numbers.");
      return;
    }
    setBusy("join");
    try {
      await joinRoom(normalized, name, playerId);
      onRoom(normalized, name.trim());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't join that room.");
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <div className="menu-bg" aria-hidden="true" />
      <div className="screen menu" data-testid="home">
      <div className="top-row">
        {panel === "menu" ? <span /> : <button type="button" className="text-link" data-testid="menu-back" onClick={back}>Back</button>}
        <MuteButton />
      </div>
      {panel === "menu" && god === "off" ? (
        <>
          <button type="button" className="menu-sign" data-testid="god-mode-title" onClick={() => { press(); setError(""); setGod("confirm"); }}>
            <img src="/logo-menu.webp" alt="Monoparty" />
          </button>
          <div className="menu-list">
            <button type="button" className="menu-btn" data-testid="menu-single" onClick={() => { press(); setBots(1); setError(""); setPanel("single"); }}>Single player</button>
            <button type="button" className="menu-btn" data-testid="menu-create" onClick={() => { press(); setBots(0); setError(""); setPanel("create"); }}>Create game</button>
            <button type="button" className="menu-btn" data-testid="menu-join" onClick={() => { press(); setError(""); setPanel("join"); }}>Join game</button>
            <button type="button" className="menu-btn" data-testid="menu-tv" onClick={() => { press(); setError(""); setPanel("tv"); }}>TV Mode</button>
            <button type="button" className="menu-btn" data-testid="menu-rules" onClick={() => { press(); setPanel("rules"); }}>How to play</button>
          </div>
          <div className="menu-links">
            <button type="button" className="text-link" data-testid="test-games" onClick={() => { press(); onTest(); }}>Test mini games</button>
            <button type="button" className="text-link" data-testid="privacy" onClick={() => { press(); onPrivacy(); }}>Privacy</button>
          </div>
        </>
      ) : null}
      {god === "confirm" ? (
        <section className="card stack">
          <h2>God mode</h2>
          <p>Dev only. Move the player whose turn it is to any space — no dice. Tap a space and they go there.</p>
          <button type="button" className="menu-btn" data-testid="god-confirm" onClick={() => { press(); setGod("setup"); }}>Confirm god mode</button>
          <button type="button" className="ghost" onClick={() => { press(); setGod("off"); }}>Cancel</button>
        </section>
      ) : null}
      {god === "setup" ? (
        <section className="card stack">
          <h2>God mode</h2>
          <label>
            Your name
            <input data-testid="player-name" maxLength={12} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
          </label>
          <p>Bots</p>
          <div className="chips" data-testid="bot-count">
            {[1, 2, 3, 4].map((count) => (
              <button key={count} type="button" className={bots === count ? "chip is-on" : "chip"} disabled={busy !== ""} onClick={() => { press(); setBots(count); void godStart(count); }}>{count}</button>
            ))}
          </div>
          <p className="note">Pick a bot count and you&apos;re straight in. Tap any space to move the player whose turn it is.</p>
          <button type="button" className="ghost" onClick={() => { press(); setGod("off"); }}>Cancel</button>
        </section>
      ) : null}
      {panel === "single" || panel === "create" ? (
        <section className="card stack">
          <h2>{panel === "single" ? "Single player" : "Create game"}</h2>
          <label>
            Your name
            <input data-testid="player-name" maxLength={12} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
          </label>
          <p>Bots</p>
          <div className="chips" data-testid="bot-count">
            {(panel === "single" ? [1, 2, 3, 4] : [0, 1, 2, 3, 4]).map((count) => (
              <button key={count} type="button" className={bots === count ? "chip is-on" : "chip"} onClick={() => { press(); setBots(count); }}>{count}</button>
            ))}
          </div>
          <p className="note">{panel === "single" ? "They roll, buy, and play the mini games with you." : "Zero bots waits for friends. Add bots if you want them at the table."}</p>
          <button
            type="button"
            className="menu-btn"
            data-testid={panel === "single" ? "play-bots" : "create-game"}
            disabled={busy !== ""}
            onClick={() => { press(); void create(panel === "single"); }}
          >
            {busy !== "" ? "Opening…" : panel === "single" ? "Play" : "Create game"}
          </button>
        </section>
      ) : null}
      {panel === "join" ? (
        <section className="card stack">
          <h2>Join game</h2>
          <label>
            Your name
            <input data-testid="player-name" maxLength={12} value={name} autoComplete="off" onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            Room code
            <input data-testid="join-code" maxLength={4} value={code} autoCapitalize="characters" autoComplete="off" onChange={(event) => setCode(event.target.value.toUpperCase())} />
          </label>
          <button type="button" className="menu-btn" data-testid="join-go" disabled={busy !== ""} onClick={() => { press(); void join(); }}>
            {busy === "join" ? "Joining…" : "Join"}
          </button>
        </section>
      ) : null}
      {panel === "tv" ? (
        <section className="card stack">
          <h2>TV Mode</h2>
          <p>Put this screen on the TV — plug the laptop in with HDMI. You are the screen: you don&rsquo;t play, you just watch the board.</p>
          <p>Up to 6 players join from their phones with the room code and play from the phone controller. You set the table and start the game from here.</p>
          <button type="button" className="menu-btn" data-testid="create-tv" disabled={busy !== ""} onClick={() => { press(); void createTv(); }}>
            {busy === "tv" ? "Opening…" : "Create TV game"}
          </button>
        </section>
      ) : null}
      {panel === "rules" ? (
        <section className="card stack">
          <h2>How to play</h2>
          <p>Roll the die and move that many spaces. Roll a 6 and you go again.</p>
          <p>Land on an unsold city or shop and you can buy it. Other players pay you rent when they land there. Own a whole colour to build.</p>
          <p>Party Chest starts a mini game. Everyone plays, and the winner takes the prize on the reels.</p>
          <p>Fortune draws a card: cash, a shop, a trip, or a twist.</p>
          <p>Walkies: take Arlo for a walk, or pay a dog walker and roll on. Auctions are a trade. They wait if the other player is on walkies.</p>
          <p>First to the net-worth goal wins. Last player standing wins if everyone else is out.</p>
          <button type="button" className="menu-btn" onClick={back}>Back</button>
        </section>
      ) : null}
      {error ? <p className="error" data-testid="home-error">{error}</p> : null}
    </div>
    </>
  );
}
