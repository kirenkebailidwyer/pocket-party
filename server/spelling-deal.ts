// Picks one Spelling Bee deck for the whole room. Same handler on Render and Netlify.
import type { Table } from "../src/shared/board.ts";
import bank from "../src/shared/spelling-bank.json" with { type: "json" };
import { QUIZ_DECK, cleanSeenIds, mulberry32, pickQuizDeck } from "../src/shared/quiz.ts";
import { spellingToQuestion, type SpellingWord } from "../src/shared/spelling.ts";

const words = (bank as SpellingWord[]).map(spellingToQuestion);

export function noteSpellingReport(table: Table, playerId: string, seen: unknown): void {
  const chest = table.chest;
  if (!chest || chest.game !== "spelling") return;
  const seat = table.seats.find((item) => item.id === playerId);
  if (!seat || seat.bot) return;
  chest.quizReports = { ...(chest.quizReports ?? {}), [playerId]: cleanSeenIds(seen) };
}

export async function ensureSpellingDeck(table: Table): Promise<void> {
  const chest = table.chest;
  if (!chest || chest.game !== "spelling" || chest.questions?.length) return;
  // Deal with whatever reports have arrived: a human who never reported
  // their seen word IDs is treated as having seen nothing, instead of
  // stalling the chest for everyone. A missed report only risks
  // repeating a word for that player — pickQuizDeck already handles
  // wrapping/repeats.
  const reports = chest.quizReports ?? {};
  const seen = new Set<string>(table.spellingSeen ?? []);
  for (const list of Object.values(reports)) for (const id of list) seen.add(id);
  const dealt = pickQuizDeck(words, [...seen], [], QUIZ_DECK, mulberry32(chest.seed || 1));
  chest.questions = dealt.questions;
  chest.quizWrapped = dealt.wrapped;
  const next = new Set(dealt.wrapped ? [] : seen);
  for (const question of dealt.questions) next.add(question.id);
  table.spellingSeen = [...next];
}
