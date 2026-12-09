// Spelling Bee words become the same card shape as Kuiz Time!, so one screen
// can show either game. The correct spelling is answers[0] until the screen shuffles it.
import type { QuizQuestion } from "./quiz.ts";

export const SPELLING_SEEN_KEY = "pp-spelling-seen";

export type SpellingLevel = "easy" | "medium" | "hard";

export type SpellingWord = {
  id: string;
  level: SpellingLevel;
  word: string;
  hint: string;
  wrong: string[];
};

export function spellingToQuestion(word: SpellingWord): QuizQuestion {
  const hint = word.hint.trim();
  const shown = hint ? hint.charAt(0).toUpperCase() + hint.slice(1) : word.word;
  return {
    id: word.id,
    category: word.level.charAt(0).toUpperCase() + word.level.slice(1),
    question: shown,
    answers: [word.word, ...word.wrong],
    correct: 0,
  };
}
