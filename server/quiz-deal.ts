// Picks one Quiz deck for the whole room. Render and Netlify both call this
// from the shared room handler, so every player gets the same questions.
import type { Table } from "../src/shared/board.ts";
import bank from "../src/shared/quiz-bank.json" with { type: "json" };
import { QUIZ_DECK, cleanSeenIds, loadFreshQuestions, mulberry32, pickQuizDeck, type QuizQuestion } from "../src/shared/quiz.ts";

const questions = bank as QuizQuestion[];

export function noteQuizReport(table: Table, playerId: string, seen: unknown): void {
  const chest = table.chest;
  if (!chest || chest.game !== "quiz") return;
  const seat = table.seats.find((item) => item.id === playerId);
  if (!seat || seat.bot) return;
  chest.quizReports = { ...(chest.quizReports ?? {}), [playerId]: cleanSeenIds(seen) };
}

export async function ensureQuizDeck(table: Table): Promise<void> {
  const chest = table.chest;
  if (!chest || chest.game !== "quiz" || chest.questions?.length) return;
  // Deal with whatever reports have arrived: a human who never reported
  // their seen question IDs is treated as having seen nothing, instead
  // of stalling the chest for everyone. A missed report only risks
  // repeating a question for that player — pickQuizDeck already handles
  // wrapping/repeats.
  const reports = chest.quizReports ?? {};
  const seen = new Set<string>(table.quizSeen ?? []);
  for (const list of Object.values(reports)) for (const id of list) seen.add(id);
  const fresh = await loadFreshQuestions();
  const dealt = pickQuizDeck(questions, [...seen], fresh, QUIZ_DECK, mulberry32(chest.seed || 1));
  chest.questions = dealt.questions;
  chest.quizWrapped = dealt.wrapped;
  const next = new Set(dealt.wrapped ? [] : seen);
  for (const question of dealt.questions) next.add(question.id);
  table.quizSeen = [...next];
}
