// Leaderboard API used by both Render and Netlify. Same contract on both.
import {
  GAME_IDS,
  clampScore,
  isBoardId,
  isGameId,
  rankEntries,
  sanitizeInitials,
  tournamentTotal,
  type BoardEntry,
  type BoardId,
  type GameId,
} from "../../src/shared/party.ts";
import type { CommonDeps } from "../http.ts";

const WINDOW_MS = 60_000;
const MAX_HITS = 30;
const DUPLICATE_MS = 15_000;

export type LeaderboardDeps = CommonDeps & {
  clientIp: (req: Request, ip: string | undefined) => string;
  ipKey: (ip: string) => string;
};

export function createLeaderboardHandler(deps: LeaderboardDeps) {
  const { blobs, clientIp, ipKey, isResponse, json, readJson, updateJson } = deps;

  return async function handler(req: Request, context: { ip?: string }): Promise<Response> {
    try {
      if (req.method === "GET") return await readBoard(req);
      if (req.method === "POST") return await writeBoard(req, context);
      return json({ error: "That action isn't available." }, 405);
    } catch (error) {
      console.error(error);
      return json({ error: "The leaderboard hiccuped. Try again." }, 500);
    }
  };

  async function readBoard(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const board = url.searchParams.get("board") ?? "tournament";
    const period = url.searchParams.get("period") === "today" ? "today" : "all";
    if (!isBoardId(board)) return json({ error: "Unknown board." }, 400);
    const entries = await load(board);
    return json({ board, period, entries: rankEntries(entries, period, Date.now()) });
  }

  async function writeBoard(req: Request, context: { ip?: string }): Promise<Response> {
    const body = await readJson(req);
    if (isResponse(body)) return body;
    const initials = sanitizeInitials(body.initials);
    if (!initials) return json({ error: "Enter 3 letters." }, 400);

    const now = Date.now();
    const allowed = await takeRateSlot(clientIp(req, context.ip), now);
    if (!allowed) return json({ error: "Easy — too many scores at once. Wait a few seconds." }, 429);

    if (body.board === "tournament") {
      const games = readGameScores(body.games);
      if (!games) return json({ error: "Tournament scores were missing." }, 400);
      const total = tournamentTotal(games);
      await Promise.all(GAME_IDS.map((id) => addScore(id, initials, games[id], now)));
      const saved = await addScore("tournament", initials, total, now);
      return json({
        ok: true,
        board: "tournament",
        score: total,
        allTimeRank: saved.allTimeRank,
        todayRank: saved.todayRank,
      });
    }

    if (!isGameId(body.board)) return json({ error: "Unknown board." }, 400);
    const score = finiteScore(body.score);
    if (score === null) return json({ error: "That score didn't look right." }, 400);
    const saved = await addScore(body.board, initials, clampScore(score), now);
    return json({
      ok: true,
      board: body.board,
      score: clampScore(score),
      allTimeRank: saved.allTimeRank,
      todayRank: saved.todayRank,
    });
  }

  function finiteScore(value: unknown): number | null {
    const score = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    return Number.isFinite(score) ? score : null;
  }

  function readGameScores(value: unknown): Record<GameId, number> | null {
    if (!value || typeof value !== "object") return null;
    const source = value as Record<string, unknown>;
    const scores = {} as Record<GameId, number>;
    for (const id of GAME_IDS) {
      const score = finiteScore(source[id]);
      if (score === null) return null;
      scores[id] = clampScore(score);
    }
    return scores;
  }

  async function load(board: BoardId): Promise<BoardEntry[]> {
    const data = await blobs("leaderboard").get(`board:${board}`, { type: "json", consistency: "strong" });
    return Array.isArray(data) ? (data as BoardEntry[]) : [];
  }

  async function addScore(board: BoardId, initials: string, score: number, now: number): Promise<{ allTimeRank: number | null; todayRank: number | null }> {
    const next = await updateJson<BoardEntry[]>("leaderboard", `board:${board}`, (current) => {
      const entries = Array.isArray(current) ? [...current] : [];
      const duplicate = entries.find(
        (entry) => entry.initials === initials && entry.score === score && now - entry.at < DUPLICATE_MS && now - entry.at >= 0,
      );
      if (duplicate) return "keep";
      return prune([...entries, { initials, score, at: now }], now);
    });
    const entries = next ?? [];
    return {
      allTimeRank: place(entries, "all", now, initials, score),
      todayRank: place(entries, "today", now, initials, score),
    };
  }

  function place(entries: BoardEntry[], period: "all" | "today", now: number, initials: string, score: number): number | null {
    const ranked = rankEntries(entries, period, now);
    const index = ranked.findIndex((entry) => entry.initials === initials && entry.score === score);
    return index >= 0 ? index + 1 : null;
  }

  function prune(entries: BoardEntry[], now: number): BoardEntry[] {
    const recentCut = now - 2 * 24 * 60 * 60 * 1000;
    const byScore = [...entries].sort((a, b) => b.score - a.score || a.at - b.at);
    const keep = new Set<BoardEntry>();
    for (const entry of byScore.slice(0, 120)) keep.add(entry);
    for (const entry of entries) {
      if (entry.at >= recentCut) keep.add(entry);
    }
    const list = [...keep];
    if (list.length <= 500) return list;
    return list.sort((a, b) => b.at - a.at).slice(0, 500);
  }

  async function takeRateSlot(ip: string, now: number): Promise<boolean> {
    let allowed = true;
    await updateJson<number[]>("ratelimit", `ip:${ipKey(ip)}`, (current) => {
      const prev = Array.isArray(current) ? current : [];
      const recent = prev.filter((stamp) => typeof stamp === "number" && now - stamp < WINDOW_MS);
      if (recent.length >= MAX_HITS) {
        allowed = false;
        return "keep";
      }
      recent.push(now);
      return recent;
    });
    return allowed;
  }
}
