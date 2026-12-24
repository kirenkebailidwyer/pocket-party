import { useState } from "react";
import { MotionGate } from "../components/ui.tsx";
import { press } from "../feedback.ts";
import { GameRunner } from "../games/GameRunner.tsx";
import { needsMotionPermission, type MotionChoice, type MotionSample } from "../motion.ts";
import { ACTIVE_LIST, GAMES, type GameId, type GameOutcome } from "../shared/party.ts";
import type { MutableRefObject } from "react";

export function Lab({
  choice,
  onChoice,
  sample,
  live,
  onBack,
}: {
  choice: MotionChoice;
  onChoice: (choice: Exclude<MotionChoice, "unknown">) => void;
  sample: MutableRefObject<MotionSample>;
  live: boolean;
  onBack: () => void;
}) {
  const [game, setGame] = useState<GameId | null>(null);
  const [outcome, setOutcome] = useState<GameOutcome | null>(null);
  const [seed, setSeed] = useState(1);
  const [armed, setArmed] = useState(false);
  const picked = game ? GAMES[game] : null;
  const waiting = picked?.needsMotion && needsMotionPermission() && choice === "unknown";

  return (
    <div className="screen">
      <div className="top-row">
        <button type="button" className="text-link" onClick={() => { press(); onBack(); }}>Home</button>
        <span />
      </div>
      {game == null ? (
        <section className="card stack" data-testid="test-list">
          <h2>Test mini games</h2>
          <p>Solo practice. This button comes off the home screen later.</p>
          {ACTIVE_LIST.map((item) => (
            <button key={item.id} type="button" className="ghost" data-testid={`test-${item.id}`} onClick={() => { press(); setOutcome(null); setArmed(false); setSeed(1 + Math.floor(Math.random() * 9999)); setGame(item.id); }}>
              {item.name}
            </button>
          ))}
        </section>
      ) : waiting ? (
        <MotionGate title={picked?.name ?? "Motion"} onChoice={onChoice} />
      ) : !armed && picked ? (
        <section className="card stack" data-testid="game-rules">
          <h2>{picked.name}</h2>
          <div className="chest-intro">
            {picked.shot ? <img className="chest-shot" data-testid="chest-shot" src={picked.shot} alt={`${picked.name} screenshot`} /> : null}
            <p>{picked.how}</p>
          </div>
          <button type="button" className="primary" data-testid="solo-ready" onClick={() => { press(); setArmed(true); }}>Ready</button>
        </section>
      ) : outcome ? (
        <section className="card stack" data-testid="test-result">
          <h2>{picked?.name}</h2>
          <p className="big-score">{outcome.text}</p>
          <button type="button" className="primary" onClick={() => { press(); setOutcome(null); setGame(null); }}>Back to the list</button>
        </section>
      ) : (
        <GameRunner
          key={`${game}-${seed}`}
          game={game}
          seed={seed}
          difficulty="medium"
          initialElapsedMs={0}
          live={choice === "touch" ? false : live}
          sample={sample}
          onComplete={setOutcome}
        />
      )}
    </div>
  );
}
