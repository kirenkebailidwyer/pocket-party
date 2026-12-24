import { useEffect, useRef, useState } from "react";
import { buzz, sfx } from "../feedback.ts";
import { clampScore } from "../shared/party.ts";
import {
  QUIZ_DECK,
  QUIZ_MS,
  clearSeen,
  loadSeen,
  mulberry32,
  pickQuizDeck,
  presentQuestion,
  rememberSeen,
  type QuizQuestion,
} from "../shared/quiz.ts";
import { spellingToQuestion, type SpellingWord } from "../shared/spelling.ts";
import type { GameProps } from "./types.ts";

export function Quiz({
  seed,
  questions,
  wrapped = false,
  players,
  meId,
  liveScores,
  onProgress,
  title = "Kuiz Time!",
  seenKey = "pp-quiz-seen",
  testId = "quiz",
  bank = "quiz",
  onComplete,
}: GameProps & {
  questions?: QuizQuestion[];
  wrapped?: boolean;
  players?: { id: string; name: string; hue: string }[];
  meId?: string;
  liveScores?: Record<string, number>;
  onProgress?: (correct: number) => void;
  title?: string;
  seenKey?: string;
  testId?: string;
  bank?: "quiz" | "spelling";
}) {
  const deckKey = questions?.map((question) => question.id).join("|") ?? "";
  const [pack, setPack] = useState<{ questions: QuizQuestion[]; wrapped: boolean } | null>(null);
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [left, setLeft] = useState(QUIZ_MS);
  const [mark, setMark] = useState<"tick" | "cross" | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const correctRef = useRef(0);
  const done = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const wait = useRef(0);

  useEffect(() => {
    if (questions?.length) {
      setPack({ questions, wrapped });
      return;
    }
    let dead = false;
    const loadBank = bank === "spelling"
      ? import("../shared/spelling-bank.json").then((mod) => {
        const rows = ((mod as { default?: SpellingWord[] }).default ?? mod) as SpellingWord[];
        return rows.map(spellingToQuestion);
      })
      : import("../shared/quiz-bank.json").then((mod) => ((mod as { default?: QuizQuestion[] }).default ?? mod) as QuizQuestion[]);
    void loadBank.then((rows) => {
      if (dead) return;
      const dealt = pickQuizDeck(rows, loadSeen(seenKey), [], QUIZ_DECK, mulberry32(seed || 1));
      setPack(dealt);
    }).catch(() => {
      if (!dead) setPack({ questions: [], wrapped: false });
    });
    return () => {
      dead = true;
    };
    // The deck key stays put across polls, so a fresh server array does not restart the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bank, deckKey, seed, seenKey, wrapped]);

  useEffect(() => {
    if (!pack?.questions.length) return;
    if (pack.wrapped) clearSeen(seenKey);
    rememberSeen(seenKey, pack.questions.map((question) => question.id));
  }, [pack, seenKey]);

  useEffect(() => {
    if (!pack) return;
    if (pack.questions.length === 0) {
      finish(0);
      return;
    }
    const started = performance.now();
    const timer = window.setInterval(() => {
      const remain = QUIZ_MS - (performance.now() - started);
      setLeft(Math.max(0, remain));
      if (remain <= 0) {
        window.clearInterval(timer);
        finish(correctRef.current);
      }
    }, 200);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(wait.current);
    };
  }, [pack]);

  function finish(score: number) {
    if (done.current) return;
    done.current = true;
    sfx("ding");
    const text = score === 1 ? "1 correct" : `${score} correct`;
    onCompleteRef.current({
      native: score,
      text,
      better: "higher",
      lines: [{ label: "Correct", text: String(score) }],
      points: clampScore(score * 8),
    });
  }

  if (!pack) return <p className="note" data-testid="quiz-loading">Loading questions…</p>;
  const deck = pack.questions;
  const question = deck[Math.min(index, Math.max(0, deck.length - 1))];
  if (!question) return <p className="note">No questions this round.</p>;
  const shown = presentQuestion(question, seed || 1);

  function pick(choice: number) {
    if (mark || done.current) return;
    setPicked(choice);
    const ok = choice === shown.correctIndex;
    if (ok) {
      correctRef.current += 1;
      setCorrect(correctRef.current);
      onProgress?.(correctRef.current);
      sfx("till");
    } else buzz(30);
    setMark(ok ? "tick" : "cross");
    wait.current = window.setTimeout(() => {
      setMark(null);
      setPicked(null);
      if (index + 1 >= deck.length) finish(correctRef.current);
      else setIndex((value) => value + 1);
    }, 380);
  }

  const seconds = Math.ceil(left / 1000);
  const seats = players?.length ? players : [{ id: meId ?? "me", name: "You", hue: "#e03131" }];

  return (
    <div className="kuiz" data-testid={testId}>
      <div className="kuiz-stack">
        <div className="kuiz-title">{title}</div>
        <div className="kuiz-timer" data-testid={`${testId}-timer`} aria-label={`${seconds} seconds`}>
          <span className="num">{seconds}</span>
          <span className="unit">s</span>
        </div>
        <div className="kuiz-meta">
          <span className="cat">{shown.category}</span>
          <span className="dot" aria-hidden="true">•</span>
          <span className="qn">Q{index + 1} · {correct} correct</span>
        </div>
        <div className="kuiz-card">
          <h2 className="kuiz-question" data-testid={`${testId}-question`}>{shown.prompt}</h2>
        </div>
        <div className="kuiz-answers">
          {shown.choices.map((choice, choiceIndex) => {
            const pickedThis = picked === choiceIndex;
            const reveal = mark != null;
            const right = reveal && choiceIndex === shown.correctIndex;
            const wrong = reveal && pickedThis && !right;
            return (
              <button
                key={`${question.id}-${choice}`}
                type="button"
                className={`kuiz-ans${right ? " is-right" : ""}${wrong ? " is-wrong" : ""}`}
                data-testid={`${testId}-choice`}
                disabled={mark != null}
                onClick={() => pick(choiceIndex)}
              >
                {choice}
              </button>
            );
          })}
        </div>
        <div className="kuiz-board">
          {seats.map((seat) => (
            <div key={seat.id} className="kuiz-pill">
              <span className="tok" style={{ background: seat.hue }} />
              {seat.name} <b data-testid={`${testId}-score-${seat.id}`}>{seat.id === meId || seats.length === 1 ? correct : (liveScores?.[seat.id] ?? 0)}</b>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
