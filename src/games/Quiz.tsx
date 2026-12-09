import { useEffect, useRef, useState } from "react";
import { buzz, sfx } from "../feedback.ts";
import { clampScore } from "../shared/party.ts";
import {
  QUIZ_DECK,
  QUIZ_MS,
  clearQuizSeen,
  loadQuizSeen,
  mulberry32,
  pickQuizDeck,
  presentQuestion,
  rememberQuizSeen,
  type QuizQuestion,
} from "../shared/quiz.ts";
import type { GameProps } from "./types.ts";

export function Quiz({
  seed,
  questions,
  wrapped = false,
  onComplete,
}: GameProps & { questions?: QuizQuestion[]; wrapped?: boolean }) {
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
    void import("../shared/quiz-bank.json").then((mod) => {
      if (dead) return;
      const bank = ((mod as { default?: QuizQuestion[] }).default ?? mod) as QuizQuestion[];
      const dealt = pickQuizDeck(bank, loadQuizSeen(), [], QUIZ_DECK, mulberry32(seed || 1));
      setPack(dealt);
    }).catch(() => {
      if (!dead) setPack({ questions: [], wrapped: false });
    });
    return () => {
      dead = true;
    };
    // The deck key stays put across polls, so a fresh server array does not restart the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckKey, seed, wrapped]);

  useEffect(() => {
    if (!pack?.questions.length) return;
    if (pack.wrapped) clearQuizSeen();
    rememberQuizSeen(pack.questions.map((question) => question.id));
  }, [pack]);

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

  return (
    <div className="quiz" data-testid="quiz">
      <p className="quiz-cat">{shown.category}</p>
      <p className="readout" data-testid="quiz-timer">{Math.ceil(left / 1000)}s · {correct} correct</p>
      <h2 className="quiz-question" data-testid="quiz-question">{shown.prompt}</h2>
      {mark ? <p className={mark === "tick" ? "dash-mark tick" : "dash-mark cross"} data-testid="quiz-mark">{mark === "tick" ? "✓" : "✗"}</p> : null}
      <div className="dash-grid">
        {shown.choices.map((choice, choiceIndex) => (
          <button
            key={`${question.id}-${choice}`}
            type="button"
            className={picked === choiceIndex ? (mark === "tick" ? "primary quiz-choice is-right" : "primary quiz-choice is-wrong") : "primary quiz-choice"}
            data-testid="quiz-choice"
            disabled={mark != null}
            onClick={() => pick(choiceIndex)}
          >
            {choice}
          </button>
        ))}
      </div>
    </div>
  );
}
