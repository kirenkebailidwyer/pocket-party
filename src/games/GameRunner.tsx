import type { GameId } from "../shared/party.ts";
import { GAMES } from "../shared/party.ts";
import { Balance } from "./Balance.tsx";
import { BugTap, ChangeCounter, CrazyCutters, FastTap, FrogHop, MemoryMatch, NumberDash, QuickCount, SimonSays, StackGame } from "./extra.tsx";
import { MarbleTilt } from "./MarbleTilt.tsx";
import { QuickDraw } from "./QuickDraw.tsx";
import { ShakeOff } from "./ShakeOff.tsx";
import { DirectionSwipe, MemoryGrid, NumberPrompt, PatternTap, TimeHold } from "./vault.tsx";
import { Quiz } from "./Quiz.tsx";
import { SPELLING_SEEN_KEY } from "../shared/spelling.ts";
import type { QuizQuestion } from "../shared/quiz.ts";
import type { GameProps } from "./types.ts";

export function GameRunner({ game, questions, wrapped, players, meId, liveScores, onProgress, ...props }: GameProps & { game: GameId; questions?: QuizQuestion[]; wrapped?: boolean; players?: { id: string; name: string; hue: string }[]; meId?: string; liveScores?: Record<string, number>; onProgress?: (correct: number) => void }) {
  if (game === "quiz" || game === "spelling") {
    const spelling = game === "spelling";
    return (
      <section className="kuiz-screen" data-testid="play" data-game={game}>
        <Quiz
          {...props}
          questions={questions}
          wrapped={wrapped}
          players={players}
          meId={meId}
          liveScores={liveScores}
          onProgress={onProgress}
          title={spelling ? "Spelling Bee" : "Kuiz Time!"}
          seenKey={spelling ? SPELLING_SEEN_KEY : "pp-quiz-seen"}
          testId={spelling ? "spelling" : "quiz"}
          bank={spelling ? "spelling" : "quiz"}
        />
      </section>
    );
  }
  return (
    <section className="play bank-play is-full" data-testid="play" data-game={game}>
      <p className="play-label">
        <b>{GAMES[game].code}</b> {GAMES[game].name}
      </p>
      {game === "shake" ? <ShakeOff {...props} /> : null}
      {game === "marble" ? <MarbleTilt {...props} /> : null}
      {game === "draw" ? <QuickDraw {...props} /> : null}
      {game === "balance" ? <Balance {...props} /> : null}
      {game === "stack" ? <StackGame {...props} /> : null}
      {game === "bugs" ? <BugTap {...props} /> : null}
      {game === "cut" ? <CrazyCutters {...props} /> : null}
      {game === "simon" ? <SimonSays {...props} /> : null}
      {game === "memory" ? <MemoryMatch {...props} /> : null}
      {game === "frog" ? <FrogHop {...props} /> : null}
      {game === "fast" ? <FastTap {...props} /> : null}
      {game === "numbers" ? <NumberDash {...props} /> : null}
      {game === "count" ? <QuickCount {...props} /> : null}
      {game === "change" ? <ChangeCounter {...props} /> : null}
      {game === "prompt" ? <NumberPrompt {...props} /> : null}
      {game === "pattern" ? <PatternTap {...props} /> : null}
      {game === "holdtime" ? <TimeHold {...props} /> : null}
      {game === "swipe" ? <DirectionSwipe {...props} /> : null}
      {game === "memgrid" ? <MemoryGrid {...props} /> : null}
    </section>
  );
}
