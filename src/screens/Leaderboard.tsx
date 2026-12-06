import { useEffect, useState } from "react";
import { ApiError, fetchBoard } from "../api.ts";
import { MuteButton } from "../components/ui.tsx";
import { press } from "../feedback.ts";
import { ACTIVE_LIST, type BoardEntry, type BoardId } from "../shared/party.ts";

const BOARDS: { id: BoardId; label: string }[] = [
  { id: "tournament", label: "Tournament" },
  ...ACTIVE_LIST.map((game) => ({ id: game.id, label: game.code })),
];

export function Leaderboard({ onBack }: { onBack: () => void }) {
  const [board, setBoard] = useState<BoardId>("tournament");
  const [period, setPeriod] = useState<"all" | "today">("all");
  const [entries, setEntries] = useState<BoardEntry[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let dead = false;
    setStatus("loading");
    fetchBoard(board, period)
      .then((data) => {
        if (dead) return;
        setEntries(data.entries);
        setStatus("ready");
      })
      .catch((caught: unknown) => {
        if (dead) return;
        setStatus("error");
        setError(caught instanceof ApiError ? caught.message : "Couldn't load scores.");
      });
    return () => {
      dead = true;
    };
  }, [board, period, nonce]);

  return (
    <div className="screen" data-testid="board-screen">
      <div className="top-row">
        <button type="button" className="text-link" data-testid="back" onClick={() => { press(); onBack(); }}>
          Home
        </button>
        <MuteButton />
      </div>
      <header className="hero slim">
        <p className="eyebrow">Top 50</p>
        <h1>Leaderboard</h1>
      </header>
      <div className="chips">
        {BOARDS.map((item) => (
          <button key={item.id} type="button" className={item.id === board ? "chip is-on" : "chip"} data-testid={`board-${item.id}`} onClick={() => { press(); setBoard(item.id); }}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="chips">
        <button type="button" className={period === "all" ? "chip is-on" : "chip"} data-testid="period-all" onClick={() => { press(); setPeriod("all"); }}>
          All-time
        </button>
        <button type="button" className={period === "today" ? "chip is-on" : "chip"} data-testid="period-today" onClick={() => { press(); setPeriod("today"); }}>
          Today (UTC)
        </button>
      </div>
      {status === "loading" ? <p className="note">Loading scores…</p> : null}
      {status === "error" ? (
        <div className="card stack">
          <p className="error">{error}</p>
          <button type="button" className="ghost" onClick={() => { press(); setNonce((current) => current + 1); }}>
            Try again
          </button>
        </div>
      ) : null}
      {status === "ready" && entries.length === 0 ? <p className="note">No scores yet. Be the first name up.</p> : null}
      {status === "ready" && entries.length > 0 ? (
        <ol className="board" data-testid="board-list">
          {entries.map((entry, index) => (
            <li key={`${entry.initials}-${entry.at}-${index}`} data-testid="board-row">
              <span className={`place place-${index + 1}`}>{index + 1}</span>
              <strong>{entry.initials}</strong>
              <b>{entry.score}</b>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
