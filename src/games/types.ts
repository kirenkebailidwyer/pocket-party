import type { MutableRefObject } from "react";
import type { MotionSample } from "../motion.ts";
import type { Difficulty, GameOutcome } from "../shared/party.ts";

export type GameProps = {
  seed: number;
  difficulty: Difficulty;
  initialElapsedMs: number;
  live: boolean;
  sample: MutableRefObject<MotionSample>;
  onComplete: (outcome: GameOutcome) => void;
};
