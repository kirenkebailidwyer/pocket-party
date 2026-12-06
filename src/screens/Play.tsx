import { useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { CountFace, MotionGate, MuteButton } from "../components/ui.tsx";
import { GameRunner } from "../games/GameRunner.tsx";
import { needsMotionPermission, type MotionChoice } from "../motion.ts";
import type { MotionSample } from "../motion.ts";
import { BEAT_MS, GAMES, type Difficulty, type GameId, type GameOutcome } from "../shared/party.ts";

export function PlayRound({
  game,
  difficulty,
  seed,
  initialElapsedMs,
  choice,
  onChoice,
  sample,
  live,
  onComplete,
  onQuit,
}: {
  game: GameId;
  difficulty: Difficulty;
  seed: number;
  initialElapsedMs: number;
  choice: MotionChoice;
  onChoice: (choice: Exclude<MotionChoice, "unknown">) => void;
  sample: MutableRefObject<MotionSample>;
  live: boolean;
  onComplete: (outcome: GameOutcome) => void;
  onQuit: () => void;
}) {
  const [step, setStep] = useState<"gate" | "count" | "play">(() => (needsGate(game, choice) ? "gate" : "count"));
  useEffect(() => {
    document.body.dataset.mode = "play";
    return () => {
      delete document.body.dataset.mode;
    };
  }, []);

  return (
    <div className="screen">
      <div className="top-row">
        <button type="button" className="text-link" data-testid="quit" onClick={onQuit}>Quit</button>
        <MuteButton />
      </div>
      <p className="instruction" data-testid="instruction">{GAMES[game].how}</p>
      {step === "gate" ? <MotionGate title={GAMES[game].name} onChoice={(next) => { onChoice(next); setStep("count"); }} /> : null}
      {step === "count" ? <Countdown onGo={() => setStep("play")} /> : null}
      {step === "play" ? (
        <GameRunner
          game={game}
          seed={seed}
          difficulty={difficulty}
          initialElapsedMs={initialElapsedMs}
          live={choice === "touch" ? false : live}
          sample={sample}
          onComplete={onComplete}
        />
      ) : null}
    </div>
  );
}

function needsGate(game: GameId, choice: MotionChoice): boolean {
  return GAMES[game].needsMotion && needsMotionPermission() && choice === "unknown";
}

function Countdown({ onGo }: { onGo: () => void }) {
  const [label, setLabel] = useState("3");
  const onGoRef = useRef(onGo);
  onGoRef.current = onGo;
  useEffect(() => {
    const labels = ["3", "2", "1", "GO"] as const;
    let index = 0;
    const id = window.setInterval(() => {
      index += 1;
      if (index >= labels.length) {
        window.clearInterval(id);
        onGoRef.current();
        return;
      }
      setLabel(labels[index] ?? "GO");
    }, BEAT_MS);
    return () => window.clearInterval(id);
  }, []);
  return <CountFace label={label} />;
}
