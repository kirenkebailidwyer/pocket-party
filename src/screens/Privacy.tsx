import { MuteButton } from "../components/ui.tsx";
import { press } from "../feedback.ts";
import { GAME_NAME } from "../shared/party.ts";

export function Privacy({ onBack }: { onBack: () => void }) {
  return (
    <div className="screen">
      <div className="top-row">
        <button type="button" className="text-link" data-testid="back" onClick={() => { press(); onBack(); }}>
          Home
        </button>
        <MuteButton />
      </div>
      <article className="card stack">
        <p className="eyebrow">Placeholder</p>
        <h1>Privacy</h1>
        <p>A full privacy page will live here later.</p>
        <p>
          {GAME_NAME} does not ask for an account. If you save a score, it stores three initials, the score, and the time.
          A friends room stores display names and scores until the room expires, a few hours after it opens.
        </p>
      </article>
    </div>
  );
}
