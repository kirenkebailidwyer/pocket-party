import { useState } from "react";
import { ApiError, createRoom, joinRoom } from "../api.ts";
import { MuteButton } from "../components/ui.tsx";
import { press } from "../feedback.ts";
import { normalizeCode } from "../shared/party.ts";

export function Friends({
  initialCode,
  playerId,
  onBack,
  onRoom,
}: {
  initialCode: string;
  playerId: string;
  onBack: () => void;
  onRoom: (code: string, name: string) => void;
}) {
  const [hostName, setHostName] = useState("");
  const [joinName, setJoinName] = useState("");
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"host" | "join" | "">("");

  async function host() {
    setError("");
    setBusy("host");
    try {
      const data = await createRoom(hostName, playerId);
      if (!data.room) throw new ApiError(500, "Couldn't open a room.");
      onRoom(data.room.code, hostName.trim());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't open a room.");
    } finally {
      setBusy("");
    }
  }

  async function join() {
    setError("");
    const normalized = normalizeCode(code);
    if (!normalized) {
      setError("Check the code. Rooms use 4 letters or numbers.");
      return;
    }
    setBusy("join");
    try {
      await joinRoom(normalized, joinName, playerId);
      onRoom(normalized, joinName.trim());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Couldn't join that room.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="screen" data-testid="friends-screen">
      <div className="top-row">
        <button type="button" className="text-link" data-testid="back" onClick={() => { press(); onBack(); }}>
          Home
        </button>
        <MuteButton />
      </div>
      <header className="hero slim">
        <p className="eyebrow">Same room</p>
        <h1>Play with friends</h1>
        <p>2–8 players. Everyone plays the same round, then the scores land together.</p>
      </header>
      {initialCode ? <p className="note">Joining room {initialCode}</p> : null}
      <section className="card stack">
        <h2>Join with a code</h2>
        <label>
          Your name
          <input data-testid="join-name" maxLength={12} value={joinName} autoComplete="off" onChange={(event) => setJoinName(event.target.value)} />
        </label>
        <label>
          Room code
          <input data-testid="join-code" maxLength={4} value={code} autoCapitalize="characters" autoComplete="off" onChange={(event) => setCode(event.target.value.toUpperCase())} />
        </label>
        <button type="button" className="primary" data-testid="join-go" disabled={busy !== ""} onClick={() => { press(); void join(); }}>
          {busy === "join" ? "Joining…" : "Join"}
        </button>
      </section>
      <section className="card stack">
        <h2>Host a room</h2>
        <label>
          Your name
          <input data-testid="host-name" maxLength={12} value={hostName} autoComplete="off" onChange={(event) => setHostName(event.target.value)} />
        </label>
        <button type="button" className="primary" data-testid="host-create" disabled={busy !== ""} onClick={() => { press(); void host(); }}>
          {busy === "host" ? "Opening…" : "Open the room"}
        </button>
      </section>
      {error ? <p className="error" data-testid="friends-error">{error}</p> : null}
    </div>
  );
}
