import { useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { ApiError, advanceRoom, chooseGame, leaveRoom, pollRoom, roomLink, shareOut, startRoom, submitRoomScore, voteGame } from "../api.ts";
import { CountFace, MotionGate, MuteButton } from "../components/ui.tsx";
import { press } from "../feedback.ts";
import { GameRunner } from "../games/GameRunner.tsx";
import { needsMotionPermission, type MotionChoice, type MotionSample } from "../motion.ts";
import {
  ACTIVE_LIST,
  COUNTDOWN_MS,
  DISCONNECT_MS,
  GAMES,
  countdownLabel,
  effectiveHostId,
  gameWinners,
  playerWins,
  roomPhase,
  roundMark,
  type Difficulty,
  type GameId,
  type GameOutcome,
  type PickMode,
  type Room,
  type RoundCount,
} from "../shared/party.ts";
import { DifficultyPicker } from "./Single.tsx";

export function RoomScreen({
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
  const [room, setRoom] = useState<Room | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const [fatal, setFatal] = useState("");
  const [busy, setBusy] = useState(false);
  const [rounds, setRounds] = useState<RoundCount>(3);
  const [pick, setPick] = useState<PickMode>("random");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<{ key: string; text: string } | null>(null);
  const [, setTick] = useState(0);
  const sent = useRef<string | null>(null);
  const elapsedFor = useRef({ key: "", ms: 0 });

  function apply(next: { room: Room | null; serverNow: number }) {
    if (next.room) setRoom(next.room);
    setOffset(next.serverNow - Date.now());
  }

  useEffect(() => {
    let dead = false;
    let timer = 0;
    const tick = async () => {
      try {
        const data = await pollRoom(code, playerId);
        if (dead) return;
        apply(data);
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
    const clock = window.setInterval(() => setTick((value) => value + 1), 200);
    return () => {
      dead = true;
      window.clearTimeout(timer);
      window.clearInterval(clock);
    };
  }, [code, playerId]);

  const now = Date.now() + offset;
  const phase = room ? roomPhase(room, now) : "lobby";
  const me = room?.players.find((player) => player.id === playerId) ?? null;
  const isHost = room ? effectiveHostId(room, now) === playerId : false;
  const roundKey = room?.round ? `${room.round.index}` : "";
  const pendingText = pending && pending.key === roundKey ? pending.text : null;

  useEffect(() => {
    document.body.dataset.mode = phase === "countdown" || phase === "playing" ? "play" : "";
    return () => {
      delete document.body.dataset.mode;
    };
  }, [phase]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(outcome: GameOutcome) {
    if (!room?.round) return;
    const key = `${room.round.index}`;
    if (sent.current === key) return;
    sent.current = key;
    setPending({ key, text: outcome.text });
    try {
      apply(await submitRoomScore(code, playerId, room.round.index, outcome));
    } catch (caught) {
      sent.current = null;
      setError(caught instanceof ApiError ? caught.message : "Score didn't save.");
    }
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
  if (!room || !me) return <div className="screen"><p className="note">Opening the room…</p></div>;

  const round = room.round;
  const playAt = round ? round.startedAt + COUNTDOWN_MS : 0;
  const roundId = round ? `${round.index}-${round.seed}` : "";
  if (round && phase === "playing" && elapsedFor.current.key !== roundId) {
    elapsedFor.current = { key: roundId, ms: Math.max(0, now - playAt) };
  }
  const late = !!(round && me.joinedAt > round.startedAt + 800);
  const shown = (round ? roundMark(me, round.index)?.text : null) ?? pendingText;

  return (
    <div className="screen">
      <div className="top-row">
        <button type="button" className="text-link" onClick={() => { press(); void leaveRoom(code, playerId).catch(() => undefined).finally(onExit); }}>Leave</button>
        <MuteButton />
      </div>
      {error ? <p className="error">{error}</p> : null}
      {phase === "lobby" ? (
        <Lobby
          room={room}
          now={now}
          isHost={isHost}
          rounds={rounds}
          pick={pick}
          difficulty={difficulty}
          busy={busy}
          note={note}
          choice={choice}
          onChoice={onChoice}
          setRounds={setRounds}
          setPick={setPick}
          setDifficulty={setDifficulty}
          onStart={() => void run(async () => apply(await startRoom(code, playerId, rounds, pick, difficulty)))}
          onShare={(mode) => void shareRoom(room.code, mode, setNote)}
        />
      ) : null}
      {phase === "pick" && isHost ? <Picker title="Host picks" testPrefix="game-choice" onPick={(game) => void run(async () => apply(await chooseGame(code, playerId, game)))} /> : null}
      {phase === "pick" && !isHost ? <p className="note">Waiting for the host to pick the next game.</p> : null}
      {phase === "vote" ? <Picker title="Vote for a game" testPrefix="vote" onPick={(game) => void run(async () => apply(await voteGame(code, playerId, game)))} /> : null}
      {phase === "countdown" && round ? (
        <>
          <p className="instruction" data-testid="instruction">{GAMES[round.game].how}</p>
          <CountFace label={countdownLabel(playAt - now)} />
        </>
      ) : null}
      {phase === "playing" && round && shown == null && !late ? (
        <GameRunner
          key={`${round.index}-${round.seed}`}
          game={round.game}
          seed={round.seed}
          difficulty={room.settings?.difficulty ?? "medium"}
          initialElapsedMs={elapsedFor.current.ms}
          live={choice === "touch" ? false : live}
          sample={sample}
          onComplete={(outcome) => void submit(outcome)}
        />
      ) : null}
      {phase === "playing" && (shown != null || late) ? (
        <section className="card stack" data-testid="score-locked">
          <h2>{late ? "This round already started" : "Score locked in"}</h2>
          {shown != null ? <p className="big-score">{shown}</p> : <p>You'll join the next one.</p>}
        </section>
      ) : null}
      {phase === "results" && round ? <Results room={room} now={now} isHost={isHost} busy={busy} onAdvance={() => void run(async () => apply(await advanceRoom(code, playerId)))} /> : null}
      {phase === "podium" ? <Podium room={room} onExit={onExit} /> : null}
    </div>
  );
}

function Lobby(props: {
  room: Room;
  now: number;
  isHost: boolean;
  rounds: RoundCount;
  pick: PickMode;
  difficulty: Difficulty;
  busy: boolean;
  note: string;
  choice: MotionChoice;
  onChoice: (choice: Exclude<MotionChoice, "unknown">) => void;
  setRounds: (value: RoundCount) => void;
  setPick: (value: PickMode) => void;
  setDifficulty: (value: Difficulty) => void;
  onStart: () => void;
  onShare: (mode: "share" | "copy") => void;
}) {
  const { room, now, isHost } = props;
  return (
    <>
      <header className="hero slim">
        <p className="eyebrow">Room</p>
        <h1 data-testid="room-code">{room.code}</h1>
        <p>Share this code. Rooms close after 4 hours.</p>
      </header>
      <div className="row">
        <button type="button" className="ghost" data-testid="share-room" onClick={() => props.onShare("share")}>Share</button>
        <button type="button" className="ghost" data-testid="copy-link" onClick={() => props.onShare("copy")}>Copy link</button>
      </div>
      {props.note ? <p className="note">{props.note}</p> : null}
      {needsMotionPermission() && props.choice === "unknown" ? <MotionGate title="Motion games" onChoice={props.onChoice} /> : null}
      <ul className="players" data-testid="player-list">
        {room.players.map((player) => (
          <li key={player.id} data-testid="player-row">
            <span>{player.name}</span>
            <small>{player.id === effectiveHostId(room, now) ? "Host" : "Player"}{now - player.lastSeen > DISCONNECT_MS ? " · away" : ""}</small>
          </li>
        ))}
      </ul>
      {isHost ? (
        <section className="card stack" data-testid="multi-setup">
          <h2>Tournament</h2>
          <div className="chips">
            {([3, 5, 8] as const).map((count) => (
              <button key={count} type="button" className={props.rounds === count ? "chip is-on" : "chip"} data-testid={`rounds-${count}`} onClick={() => { press(); props.setRounds(count); }}>{count === 8 ? "All" : count}</button>
            ))}
          </div>
          <div className="chips">
            {(["random", "host", "vote"] as const).map((mode) => (
              <button key={mode} type="button" className={props.pick === mode ? "chip is-on" : "chip"} data-testid={`pick-${mode}`} onClick={() => { press(); props.setPick(mode); }}>{mode === "host" ? "Host picks" : mode === "vote" ? "Vote" : "Random"}</button>
            ))}
          </div>
          <DifficultyPicker value={props.difficulty} onChange={props.setDifficulty} />
          <button type="button" className="primary" data-testid="start-game" disabled={props.busy} onClick={() => { press(); props.onStart(); }}>Start</button>
        </section>
      ) : <p className="note">Waiting for the host to start.</p>}
    </>
  );
}

function Picker({ title, testPrefix, onPick }: { title: string; testPrefix: string; onPick: (game: GameId) => void }) {
  return (
    <section className="card stack">
      <h2>{title}</h2>
      <div className="selects compact">
        {ACTIVE_LIST.map((game) => (
          <button key={game.id} type="button" className={`select hue-${game.hue}`} data-testid={`${testPrefix}-${game.id}`} onClick={() => { press(); onPick(game.id); }}>
            <span className="code">{game.code}</span>
            <span><strong>{game.name}</strong><small>{game.blurb}</small></span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Results({ room, now, isHost, busy, onAdvance }: { room: Room; now: number; isHost: boolean; busy: boolean; onAdvance: () => void }) {
  const round = room.round;
  if (!round) return null;
  const better = GAMES[round.game].better;
  const ranked = [...room.players].sort((a, b) => {
    const av = roundMark(a, round.index)?.native;
    const bv = roundMark(b, round.index)?.native;
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return better === "lower" ? av - bv : bv - av;
  });
  const winnerIds = new Set(gameWinners(room.players, round.index, round.game));
  const winnerNames = room.players.filter((player) => winnerIds.has(player.id)).map((player) => player.name);
  const last = room.settings ? round.index + 1 >= room.settings.rounds : true;
  return (
    <section className="card stack" data-testid="round-result">
      <p className="eyebrow" data-testid="round-label">Round {round.index + 1} of {room.settings?.rounds ?? "?"} · {room.settings?.difficulty}</p>
      <h2>{GAMES[round.game].name}</h2>
      <p data-testid="better">{better === "lower" ? "Lower is better" : "Higher is better"}</p>
      <p data-testid="round-winner">{winnerNames.length > 1 ? `Tie · ${winnerNames.join(", ")}` : winnerNames[0] ? `${winnerNames[0]} wins` : "No scores yet"}</p>
      <ol className="board">
        {ranked.map((player) => (
          <li key={player.id}><span>{player.name}{now - player.lastSeen > DISCONNECT_MS ? " · away" : ""}</span><b>{roundMark(player, round.index)?.text ?? "—"}</b></li>
        ))}
      </ol>
      <p data-testid="running-wins">{room.players.map((player) => `${player.name} ${playerWins(player, room.players, room.history)}`).join(" · ")}</p>
      {isHost ? <button type="button" className="primary" data-testid="next-round" disabled={busy} onClick={() => { press(); onAdvance(); }}>{last ? "Podium" : "Next round"}</button> : <p className="note">Waiting for the host.</p>}
    </section>
  );
}

function Podium({ room, onExit }: { room: Room; onExit: () => void }) {
  const ranked = [...room.players].sort((a, b) => playerWins(b, room.players, room.history) - playerWins(a, room.players, room.history) || a.joinedAt - b.joinedAt);
  let place = 0;
  let lastWins = Number.POSITIVE_INFINITY;
  return (
    <section className="card stack" data-testid="podium">
      <p className="eyebrow">Final · {room.settings?.difficulty} · game wins</p>
      <h2>Standings</h2>
      <ol className="podium">
        {ranked.map((player, index) => {
          const wins = playerWins(player, room.players, room.history);
          if (wins < lastWins) {
            place = index + 1;
            lastWins = wins;
          }
          return (
            <li key={player.id} data-testid="podium-row">
              <span className={`place place-${place}`}>{place}</span>
              <span data-testid="podium-name">{player.name}</span>
              <b data-testid="podium-wins">{wins}</b>
            </li>
          );
        })}
      </ol>
      <ul className="plain" data-testid="native-results">
        {room.history.map((game, index) => (
          <li key={`${game}-${index}`}>
            {GAMES[game].name}: {room.players.map((player) => `${player.name} ${roundMark(player, index)?.text ?? "—"}`).join(", ")}
          </li>
        ))}
      </ul>
      <button type="button" className="primary" onClick={() => { press(); onExit(); }}>Home</button>
    </section>
  );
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
  const result = await shareOut(`Join my room ${code}: ${url}`, url);
  if (result === "copied") setNote("Link copied.");
  else if (result === "shared") setNote("Share sheet opened.");
  else if (result === "failed") setNote(url);
}
