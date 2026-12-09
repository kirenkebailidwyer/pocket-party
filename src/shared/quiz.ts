// Quiz deck rules shared by the phone and both servers. The question bank
// itself stays in quiz-bank.json so it is not pulled into the board bundle.

export const QUIZ_MS = 30000;
export const QUIZ_DECK = 18;

export type QuizQuestion = {
  id: string;
  category: string;
  question: string;
  answers: string[];
  correct: number;
};

const SEEN_KEY = "pp-quiz-seen";
export const SPELLING_SEEN_KEY = "pp-spelling-seen";

export function cleanSeenIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim().slice(0, 64);
    if (!/^[\w.-]+$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 1500) break;
  }
  return out;
}

export function loadSeen(key: string): string[] {
  try {
    if (typeof localStorage === "undefined") return [];
    return cleanSeenIds(JSON.parse(localStorage.getItem(key) || "[]") as unknown);
  } catch {
    return [];
  }
}

export function clearSeen(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

export function rememberSeen(key: string, ids: string[]): void {
  const next = [...new Set([...loadSeen(key), ...cleanSeenIds(ids)])];
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* full or private */
  }
}

export function loadQuizSeen(): string[] {
  return loadSeen(SEEN_KEY);
}

export function clearQuizSeen(): void {
  clearSeen(SEEN_KEY);
}

export function rememberQuizSeen(ids: string[]): void {
  rememberSeen(SEEN_KEY, ids);
}

export function decodeHtml(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(Number(num)))
    .replace(/&quot;/g, "\"")
    .replace(/&apos;|&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&eacute;/g, "é")
    .replace(/&egrave;/g, "è")
    .replace(/&aacute;/g, "á")
    .replace(/&ntilde;/g, "ñ")
    .replace(/&uuml;/g, "ü")
    .replace(/&ouml;/g, "ö");
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export function questionKey(text: string): string {
  return `otdb-${hashString(text.trim().toLowerCase()).toString(36)}`;
}

export function parseTriviaResults(payload: unknown): QuizQuestion[] {
  const results = payload && typeof payload === "object" && "results" in payload ? (payload as { results?: unknown }).results : null;
  if (!Array.isArray(results)) return [];
  const questions: QuizQuestion[] = [];
  for (const item of results) {
    if (!item || typeof item !== "object") continue;
    const row = item as { type?: unknown; question?: unknown; correct_answer?: unknown; incorrect_answers?: unknown; category?: unknown };
    if (row.type !== "multiple" || typeof row.question !== "string" || typeof row.correct_answer !== "string" || !Array.isArray(row.incorrect_answers)) continue;
    const wrong = row.incorrect_answers.filter((answer): answer is string => typeof answer === "string").map(decodeHtml);
    const correct = decodeHtml(row.correct_answer).trim();
    const prompt = decodeHtml(row.question).replace(/\s+/g, " ").trim();
    if (!prompt || !correct || wrong.length !== 3) continue;
    const answers = [correct, ...wrong.map((answer) => answer.trim())];
    if (new Set(answers).size !== 4 || answers.some((answer) => !answer)) continue;
    const category = typeof row.category === "string" ? decodeHtml(row.category).replace(/^Entertainment:\s*/i, "").trim() : "General";
    questions.push({ id: questionKey(prompt), category: category || "General", question: prompt, answers, correct: 0 });
  }
  return questions;
}

function validQuestion(question: QuizQuestion | undefined): question is QuizQuestion {
  if (!question || typeof question.id !== "string" || typeof question.question !== "string") return false;
  if (!Array.isArray(question.answers) || question.answers.length !== 4) return false;
  if (!Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3) return false;
  return new Set(question.answers).size === 4 && question.answers.every((answer) => typeof answer === "string" && answer.trim().length > 0);
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = next[i];
    next[i] = next[j] as T;
    next[j] = swap as T;
  }
  return next;
}

/** Unseen questions first. When the pool is used up, wrap and allow them again. */
export function pickQuizDeck(
  bank: QuizQuestion[],
  seen: string[],
  fresh: QuizQuestion[],
  count: number,
  rng: () => number,
): { questions: QuizQuestion[]; wrapped: boolean } {
  const bankOk = bank.filter(validQuestion);
  const seenSet = new Set(cleanSeenIds(seen));
  const freshOk = fresh.filter((question) => validQuestion(question) && !seenSet.has(question.id));
  const freshUnique = [...new Map(freshOk.map((question) => [question.id, question])).values()];
  const unseen = bankOk.filter((question) => !seenSet.has(question.id));
  const need = Math.max(0, count - freshUnique.length);
  let fromBank: QuizQuestion[];
  let wrapped = false;
  if (unseen.length >= need) fromBank = shuffle(unseen, rng).slice(0, need);
  else {
    wrapped = unseen.length < bankOk.length;
    const already = new Set(unseen.map((question) => question.id));
    const rest = shuffle(bankOk.filter((question) => !already.has(question.id)), rng);
    fromBank = [...unseen, ...rest].slice(0, need);
  }
  return { questions: shuffle([...freshUnique, ...fromBank], rng).slice(0, count), wrapped };
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function presentQuestion(question: QuizQuestion, seed: number): { category: string; prompt: string; choices: string[]; correctIndex: number } {
  let state = (seed ^ hashString(question.id)) >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const swap = order[i];
    order[i] = order[j] ?? 0;
    order[j] = swap ?? 0;
  }
  return {
    category: question.category,
    prompt: question.question,
    choices: order.map((index) => question.answers[index] ?? ""),
    correctIndex: order.indexOf(question.correct),
  };
}

const OPENTDB = "https://opentdb.com/api.php?amount=5&type=multiple";

export async function loadFreshQuestions(fetcher: typeof fetch = fetch, timeoutMs = 2000): Promise<QuizQuestion[]> {
  try {
    const response = await fetcher(OPENTDB, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return [];
    return parseTriviaResults(await response.json());
  } catch {
    return [];
  }
}
