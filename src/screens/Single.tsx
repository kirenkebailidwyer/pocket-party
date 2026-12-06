import { useRef, useState } from "react";
import { MuteButton } from "../components/ui.tsx";
import { press } from "../feedback.ts";
import type { MotionChoice, MotionSample } from "../motion.ts";
import type { MutableRefObject } from "react";
import { ACTIVE_LIST, GAMES, planRoundGames, randomSeed, sumScores, type Difficulty, type GameId, type GameOutcome, type RoundCount } from "../shared/party.ts";
import { PlayRound } from "./Play.tsx";

export function Practice({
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
  const [game, setGame] = useState<GameId>("marble");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [seed, setSeed] = useState(() => randomSeed());
  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState<GameOutcome | null>(null);

  if (playing) {
    return (
      <PlayRound
        game={game}
        difficulty={difficulty}
        seed={seed}
        initialElapsedMs={0}
        choice={choice}
        onChoice={onChoice}
        sample={sample}
        live={live}
        onQuit={onBack}
        onComplete={(outcome) => { setScore(outcome); setPlaying(false); }}
      />
    );
  }

  if (score) {
    return (
      <div className="screen">
        <div className="top-row">
          <button type="button" className="text-link" data-testid="back" onClick={() => { press(); onBack(); }}>Back</button>
          <MuteButton />
        </div>
        <section className="card stack" data-testid="result">
          <p className="eyebrow">{GAMES[game].code} · {difficulty}</p>
          <h2>{GAMES[game].name}</h2>
          <p className="big-score" data-testid="score-value">{score.text}</p>
          <p data-testid="better">{score.better === "lower" ? "Lower is better" : "Higher is better"}</p>
          <ul className="plain" data-testid="score-lines">
            {score.lines.map((line) => <li key={line.label}>{line.label} · {line.text}</li>)}
          </ul>
          <button type="button" className="primary" data-testid="play-again" onClick={() => { press(); setSeed(randomSeed()); setScore(null); setPlaying(true); }}>
            Play again
          </button>
          <button type="button" className="ghost" data-testid="main-menu" onClick={() => { press(); onBack(); }}>
            Main menu
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="top-row">
        <button type="button" className="text-link" data-testid="back" onClick={() => { press(); onBack(); }}>Back</button>
        <MuteButton />
      </div>
      <header className="hero slim">
        <p className="eyebrow">Practice</p>
        <h1>Pick a game</h1>
      </header>
      <DifficultyPicker value={difficulty} onChange={setDifficulty} />
      <div className="selects">
        {ACTIVE_LIST.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`select hue-${item.hue}`}
            data-testid={`play-${item.id}`}
            onClick={() => { press(); setGame(item.id); setSeed(randomSeed()); setScore(null); setPlaying(true); }}
          >
            <span className="code">{item.code}</span>
            <span><strong>{item.name}</strong><small>{item.blurb}</small></span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function LocalTournament({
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
  const [rounds, setRounds] = useState<RoundCount>(3);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [started, setStarted] = useState(false);
  const plan = useRef<GameId[]>([]);
  const seed = useRef(1);
  const [index, setIndex] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const [phase, setPhase] = useState<"play" | "gap" | "final">("play");

  if (!started) {
    return (
      <div className="screen" data-testid="tournament-setup">
        <div className="top-row">
          <button type="button" className="text-link" data-testid="back" onClick={() => { press(); onBack(); }}>Back</button>
          <MuteButton />
        </div>
        <header className="hero slim">
          <p className="eyebrow">Tournament</p>
          <h1>How many?</h1>
        </header>
        <div className="chips">
          {([3, 5, 8] as const).map((count) => (
            <button key={count} type="button" className={rounds === count ? "chip is-on" : "chip"} data-testid={`rounds-${count}`} onClick={() => { press(); setRounds(count); }}>{count === 8 ? "All" : `${count} games`}</button>
          ))}
        </div>
        <DifficultyPicker value={difficulty} onChange={setDifficulty} />
        <button
          type="button"
          className="primary"
          data-testid="start-tournament"
          onClick={() => {
            press();
            seed.current = randomSeed();
            plan.current = planRoundGames(rounds, seed.current);
            setStarted(true);
          }}
        >
          Start
        </button>
      </div>
    );
  }

  const game = plan.current[index] ?? "fast";
  if (phase === "final") {
    return (
      <div className="screen">
        <section className="card stack" data-testid="final-summary">
          <p className="eyebrow">{rounds} games · {difficulty}</p>
          <h2>Total</h2>
          <p className="big-score" data-testid="score-value">{sumScores(scores)}</p>
          <ul className="plain">
            {plan.current.map((id, item) => (
              <li key={`${id}-${item}`}>{GAMES[id].code} {GAMES[id].name} · {scores[item] ?? 0}</li>
            ))}
          </ul>
          <button type="button" className="primary" data-testid="back" onClick={() => { press(); onBack(); }}>Back</button>
        </section>
      </div>
    );
  }

  if (phase === "gap") {
    return (
      <div className="screen">
        <section className="card stack" data-testid="gap">
          <p className="eyebrow" data-testid="round-label">Round {index + 1} of {rounds}</p>
          <h2>{GAMES[game].name}</h2>
          <p className="big-score" data-testid="score-value">{scores[index] ?? 0}</p>
          <p data-testid="running-total">Running total {sumScores(scores)}</p>
          <button
            type="button"
            className="primary"
            data-testid="next-game"
            onClick={() => {
              press();
              if (index + 1 >= plan.current.length) setPhase("final");
              else {
                setIndex(index + 1);
                setPhase("play");
              }
            }}
          >
            {index + 1 >= plan.current.length ? "Results" : "Next game"}
          </button>
        </section>
      </div>
    );
  }

  return (
    <PlayRound
      key={`${game}-${index}`}
      game={game}
      difficulty={difficulty}
      seed={seed.current + index * 31}
      initialElapsedMs={0}
      choice={choice}
      onChoice={onChoice}
      sample={sample}
      live={live}
      onQuit={onBack}
      onComplete={(outcome) => {
        setScores((prev) => [...prev, outcome.points]);
        setPhase("gap");
      }}
    />
  );
}

export function DifficultyPicker({ value, onChange }: { value: Difficulty; onChange: (value: Difficulty) => void }) {
  return (
    <div className="chips" data-testid="difficulty">
      {(["easy", "medium", "hard"] as const).map((level) => (
        <button key={level} type="button" className={value === level ? "chip is-on" : "chip"} data-testid={`diff-${level}`} onClick={() => { press(); onChange(level); }}>
          {level[0]?.toUpperCase()}{level.slice(1)}
        </button>
      ))}
    </div>
  );
}
