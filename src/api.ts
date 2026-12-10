import type { Command, SavedRoom } from "./shared/board.ts";
import type { BoardEntry, BoardId, Difficulty, GameId, PickMode, Room, RoundCount } from "./shared/party.ts";
import { GAME_NAME } from "./shared/party.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type RoomResponse = { room: Room | null; serverNow: number };
export type TableResponse = { room: SavedRoom | null; serverNow: number };
type BoardResponse = { board: BoardId; period: "all" | "today"; entries: BoardEntry[] };
type SaveResponse = { ok: true; board: BoardId; score: number; allTimeRank: number | null; todayRank: number | null };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError(0, "Can't reach the game. Check your connection and try again.");
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new ApiError(response.status, data.error || "Something went wrong.");
  return data as T;
}

function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Chest score submissions are idempotent server-side (one stored score
// per room/chest/player, keyed by player), so a failed attempt is safe
// to retry: a retry after a lost response just overwrites the same
// score. Up to 3 attempts, ~500ms apart. A 4xx is the server saying no,
// so it fails straight away, and if every attempt fails the error still
// surfaces to the caller.
async function postWithRetry<T>(path: string, body: unknown, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await post<T>(path, body);
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) throw error;
      lastError = error;
      if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw lastError;
}

export function fetchBoard(board: BoardId, period: "all" | "today"): Promise<BoardResponse> {
  return request(`/api/leaderboard?board=${board}&period=${period}`);
}

export function saveScore(body: { initials: string; board: GameId; score: number } | { initials: string; board: "tournament"; games: Record<GameId, number> }): Promise<SaveResponse> {
  return post("/api/leaderboard", body);
}

export function createRoom(name: string, playerId: string, bots = 0): Promise<TableResponse> {
  return post("/api/rooms", { action: "create", name, playerId, bots });
}

// TV Mode: create a room hosted by a screen — no seat, no bots, up to 6 players.
export function createTvRoom(playerId: string): Promise<TableResponse> {
  return post("/api/rooms", { action: "create", playerId, tv: true });
}

// TV Mode: (re)attach a screen to a TV room without taking a seat.
export function watchRoom(code: string, playerId: string): Promise<TableResponse> {
  return post("/api/rooms", { action: "watch", code, playerId });
}

export function joinRoom(code: string, name: string, playerId: string): Promise<TableResponse> {
  return post("/api/rooms", { action: "join", code, name, playerId });
}

export function pollRoom(code: string, playerId: string): Promise<RoomResponse> {
  return post("/api/rooms", { action: "poll", code, playerId });
}

export function pollTable(code: string, playerId: string): Promise<TableResponse> {
  return post("/api/rooms", { action: "poll", code, playerId });
}

export function actTable(code: string, playerId: string, command: Command): Promise<TableResponse> {
  return post("/api/rooms", { action: "act", code, playerId, command });
}

export function submitChestScore(code: string, playerId: string, outcome: { native: number; text: string }): Promise<TableResponse> {
  return postWithRetry("/api/rooms", { action: "score", code, playerId, native: outcome.native, text: outcome.text });
}

export function startRoom(code: string, playerId: string, rounds: RoundCount, pick: PickMode, difficulty: Difficulty): Promise<RoomResponse> {
  return post("/api/rooms", { action: "start", code, playerId, rounds, pick, difficulty });
}

export function chooseGame(code: string, playerId: string, game: GameId): Promise<RoomResponse> {
  return post("/api/rooms", { action: "choose", code, playerId, game });
}

export function voteGame(code: string, playerId: string, game: GameId): Promise<RoomResponse> {
  return post("/api/rooms", { action: "vote", code, playerId, game });
}

export function submitRoomScore(
  code: string,
  playerId: string,
  round: number,
  outcome: { native: number; text: string; better: "lower" | "higher" },
): Promise<RoomResponse> {
  return postWithRetry("/api/rooms", {
    action: "score",
    code,
    playerId,
    round,
    native: outcome.native,
    text: outcome.text,
    better: outcome.better,
  });
}

export function advanceRoom(code: string, playerId: string): Promise<RoomResponse> {
  return post("/api/rooms", { action: "advance", code, playerId });
}

export function leaveRoom(code: string, playerId: string): Promise<RoomResponse> {
  return post("/api/rooms", { action: "leave", code, playerId });
}

export function roomLink(code: string): string {
  return `${location.origin}${location.pathname}?room=${code}`;
}

export function scoreShareText(score: number): string {
  const url = `${location.origin}${location.pathname}`;
  return `I scored ${score} on ${GAME_NAME}, beat me: ${url}`;
}

export async function shareOut(text: string, url: string): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  if (navigator.share) {
    try {
      await navigator.share({ title: GAME_NAME, text, url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}
