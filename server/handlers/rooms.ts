// Room API used by both Render (server/rooms.ts) and Netlify
// (netlify/functions/rooms.ts). Game rules live in src/shared/board.ts.
// Chat on/off is a lobby setting: the host sends { type: "settings", chat }.
import {
  BoardError,
  addBots,
  addSeat,
  apply,
  chestReady,
  emptyTable,
  fairDie,
  tick,
  type ChestScore,
  type Command,
  type SavedRoom,
} from "../../src/shared/board.ts";
import { ROOM_TTL_MS, makeRoomCode, normalizeCode, sanitizeName, validPlayerId } from "../../src/shared/party.ts";
import type { CommonDeps } from "../http.ts";
import { ensureQuizDeck, noteQuizReport } from "../quiz-deal.ts";
import { ensureSpellingDeck, noteSpellingReport } from "../spelling-deal.ts";

type Body = Record<string, unknown>;

export function createRoomsHandler(deps: CommonDeps) {
  const { blobs, isResponse, json, readJson, updateJson } = deps;

  class HttpError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }

  return async function handler(req: Request, _context: { ip?: string }): Promise<Response> {
    try {
      if (req.method === "GET") return await poll(new URL(req.url).searchParams);
      if (req.method !== "POST") return json({ error: "That action isn't available." }, 405);
      const body = await readJson(req);
      if (isResponse(body)) return body;
      const action = body.action;
      if (action === "create") return await create(body);
      if (action === "join") return await join(body);
      if (action === "poll") return await poll(body);
      if (action === "act") return await act(body);
      if (action === "score") return await score(body);
      if (action === "leave") return await leave(body);
      if (action === "watch") return await watch(body);
      return json({ error: "Unknown action." }, 400);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      if (error instanceof BoardError) return json({ error: error.message }, 400);
      console.error(error);
      return json({ error: "The room hiccuped. Try again." }, 500);
    }
  };

  function rng(): number {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return (buf[0] ?? 1) / 4294967296;
  }

  async function create(body: Body): Promise<Response> {
    // TV Mode: the creator is the screen, not a player — no name, no bots.
    const tv = body.tv === true;
    const name = tv ? "TV" : sanitizeName(body.name);
    const playerId = body.playerId;
    if (!name) throw new HttpError(400, "Enter a name, up to 12 letters.");
    if (!validPlayerId(playerId)) throw new HttpError(400, "Missing player.");
    const store = blobs("rooms");
    const now = Date.now();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = makeRoomCode();
      const room: SavedRoom = {
        code,
        createdAt: now,
        expiresAt: now + ROOM_TTL_MS,
        hostId: playerId,
        table: emptyTable(playerId, name, now, tv),
      };
      const bots = Number(body.bots);
      if (!tv && Number.isFinite(bots) && bots > 0) addBots(room.table, bots, now);
      const wrote = await store.setJSON(code, room, { onlyIfNew: true });
      if (wrote.modified) return json({ room, serverNow: now });
    }
    throw new HttpError(503, "Couldn't open a room. Try again.");
  }

  async function join(body: Body): Promise<Response> {
    const code = requireCode(body);
    const name = sanitizeName(body.name);
    const playerId = requirePlayer(body);
    if (!name) throw new HttpError(400, "Enter a name, up to 12 letters.");
    const room = await mutate(code, (current, now) => {
      addSeat(current.table, playerId, name, now);
      const seat = current.table.seats.find((item) => item.id === playerId);
      if (seat) seat.lastSeen = now;
      current.hostId = current.table.hostId;
      return current;
    });
    return payload(room);
  }

  async function poll(source: Body | URLSearchParams): Promise<Response> {
    const code = normalizeCode(readField(source, "code"));
    const playerId = readField(source, "playerId");
    if (!code) throw new HttpError(400, "Check the code. Rooms use 4 letters or numbers.");
    if (!validPlayerId(playerId)) throw new HttpError(400, "Missing player.");
    const loaded = await load(code);
    const seat = loaded.room.table.seats.find((item) => item.id === playerId);
    // A TV screen watches the room: no seat, but it may poll.
    const isScreen = loaded.room.table.screens?.includes(playerId) ?? false;
    if (!seat && !isScreen) throw new HttpError(404, "You're not in this room. Join again.");
    const now = Date.now();
    const scores = await readScores(loaded.room);
    const dirty = tick(loaded.room.table, now, scores, fairDie);
    // A screen has no lastSeen to refresh, so a clean poll needs no write.
    const fresh = isScreen || (seat != null && now - seat.lastSeen < 2500);
    if (!dirty && fresh) return json({ room: loaded.room, serverNow: now });
    const room = await mutate(code, (current, stamped) => {
      const scoresNow = current.table.chest ? scores : [];
      tick(current.table, stamped, scoresNow, fairDie);
      const me = current.table.seats.find((item) => item.id === playerId);
      const screen = current.table.screens?.includes(playerId) ?? false;
      if (!me && !screen) throw new HttpError(404, "You're not in this room. Join again.");
      if (me) me.lastSeen = stamped;
      current.hostId = current.table.hostId;
      return current;
    });
    if (room && (room.table.phase === "chest" || room.table.phase === "chest-done")) {
      const merged = new Map(room.table.chestScores.map((score) => [score.playerId, score]));
      for (const score of scores) merged.set(score.playerId, score);
      room.table.chestScores = [...merged.values()];
    }
    return payload(room, now);
  }

  async function act(body: Body): Promise<Response> {
    const code = requireCode(body);
    const playerId = requirePlayer(body);
    const command = body.command;
    if (!command || typeof command !== "object") throw new HttpError(400, "Missing move.");
    const room = await mutate(code, async (current, now) => {
      const me = current.table.seats.find((item) => item.id === playerId);
      const type = (command as { type?: unknown }).type;
      // A TV host screen has no seat: it may only set the table, start it,
      // or play again. Everything else needs a seat.
      const isScreenHost = !me && current.table.tv === true && current.table.screens?.includes(playerId) && playerId === current.table.hostId;
      if (!me && !isScreenHost) throw new HttpError(404, "You're not in this room. Join again.");
      if (isScreenHost && type !== "settings" && type !== "start" && type !== "again") throw new HttpError(403, "The TV only watches the game.");
      if (me) me.lastSeen = now;
      if (command && typeof command === "object" && (command as { type?: unknown }).type === "ready") {
        noteQuizReport(current.table, playerId, (command as { seen?: unknown }).seen);
        await ensureQuizDeck(current.table);
        noteSpellingReport(current.table, playerId, (command as { seen?: unknown }).seen);
        await ensureSpellingDeck(current.table);
      }
      apply(current.table, playerId, command as Command, now, rng, fairDie);
      current.hostId = current.table.hostId;
      return current;
    });
    return payload(room);
  }

  async function score(body: Body): Promise<Response> {
    const code = requireCode(body);
    const playerId = requirePlayer(body);
    const native = typeof body.native === "number" ? body.native : Number(body.native);
    if (!Number.isFinite(native) || native < -100000 || native > 1_000_000_000) throw new HttpError(400, "That score didn't look right.");
    const text = tidy(body.text, native);
    const loaded = await load(code);
    const chest = loaded.room.table.chest;
    if (!chest || (loaded.room.table.phase !== "chest" && loaded.room.table.phase !== "chest-done")) throw new HttpError(409, "No chest game is running.");
    await blobs("rooms").setJSON(`${code}:chest:${chest.id}:${playerId}`, { playerId, native, text });
    const scores = await readScores(loaded.room);
    const room = await mutate(code, (current, now) => {
      const me = current.table.seats.find((item) => item.id === playerId);
      if (!me) throw new HttpError(404, "You're not in this room. Join again.");
      me.lastSeen = now;
      if (current.table.phase === "chest" && chestReady(current.table, scores, now)) tick(current.table, now, scores, fairDie);
      else current.table.chestScores = scores;
      return current;
    });
    return payload(room);
  }

  async function leave(body: Body): Promise<Response> {
    const code = requireCode(body);
    const playerId = requirePlayer(body);
    const room = await mutate(code, (current, now) => {
      const me = current.table.seats.find((item) => item.id === playerId);
      if (!me) {
        // A screen leaving just unregisters itself; the game goes on.
        const screens = current.table.screens ?? [];
        if (screens.includes(playerId)) current.table.screens = screens.filter((id) => id !== playerId);
        return current;
      }
      apply(current.table, playerId, { type: "forfeit" }, now, rng);
      current.hostId = current.table.hostId;
      if (current.table.seats.length === 0) return "delete";
      return current;
    });
    return payload(room);
  }

  // TV Mode: (re)attach a screen to a TV room. A screen takes no seat — it
  // only watches the room and, if it is the host, sets the table and starts it.
  async function watch(body: Body): Promise<Response> {
    const code = requireCode(body);
    const playerId = requirePlayer(body);
    const room = await mutate(code, (current) => {
      if (!current.table.tv) throw new HttpError(400, "That room isn't a TV game.");
      const screens = current.table.screens ?? [];
      if (!screens.includes(playerId)) current.table.screens = [...screens, playerId];
      return current;
    });
    return payload(room);
  }

  async function readScores(room: SavedRoom): Promise<ChestScore[]> {
    const chest = room.table.chest;
    if (!chest) return [];
    const store = blobs("rooms");
    const listed = await store.list({ prefix: `${room.code}:chest:${chest.id}:` });
    const scores: ChestScore[] = [];
    for (const item of listed.blobs) {
      const mark = (await store.get(item.key, { type: "json", consistency: "strong" })) as { playerId?: string; native?: number; text?: string } | null;
      const playerId = item.key.slice(item.key.lastIndexOf(":") + 1);
      if (!playerId || typeof mark?.native !== "number") continue;
      scores.push({ playerId, native: mark.native, text: tidy(mark.text, mark.native) });
    }
    return scores;
  }

  function tidy(value: unknown, native: number): string {
    const fallback = String(Math.round(native));
    if (typeof value !== "string") return fallback;
    const text = value.replace(/[^\w .%:/+-]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);
    return text || fallback;
  }

  async function payload(room: SavedRoom | null, serverNow = Date.now()): Promise<Response> {
    return json({ room, serverNow });
  }

  function requireCode(body: Body): string {
    const code = normalizeCode(body.code);
    if (!code) throw new HttpError(400, "Check the code. Rooms use 4 letters or numbers.");
    return code;
  }

  function requirePlayer(body: Body): string {
    if (!validPlayerId(body.playerId)) throw new HttpError(400, "Missing player.");
    return body.playerId;
  }

  function readField(source: Body | URLSearchParams, key: string): unknown {
    if (source instanceof URLSearchParams) return source.get(key);
    return source[key];
  }

  async function load(code: string): Promise<{ room: SavedRoom }> {
    const current = await blobs("rooms").get(code, { type: "json", consistency: "strong" });
    if (!current || !(current as SavedRoom).table) throw new HttpError(404, "That room doesn't exist.");
    const room = current as SavedRoom;
    if (room.expiresAt < Date.now()) {
      await blobs("rooms").delete(code);
      throw new HttpError(410, "That room expired. Rooms last 4 hours.");
    }
    return { room };
  }

  async function mutate(code: string, update: (room: SavedRoom, now: number) => SavedRoom | "delete" | Promise<SavedRoom | "delete">): Promise<SavedRoom | null> {
    let expired = false;
    const room = await updateJson<SavedRoom>("rooms", code, async (current) => {
      if (!current?.table) throw new HttpError(404, "That room doesn't exist.");
      const now = Date.now();
      if (current.expiresAt < now) {
        expired = true;
        return "delete";
      }
      const next = await update(structuredClone(current), now);
      if (next === "delete") return "delete";
      // Every saved write gets a higher revision, so a client can tell a
      // stale poll (sent before a pick or a roll) from the fresh state and
      // ignore it instead of snapping the piece — or a picked colour — back
      // to the old value.
      next.table.rev = (next.table.rev ?? 0) + 1;
      return next;
    });
    if (expired) throw new HttpError(410, "That room expired. Rooms last 4 hours.");
    return room;
  }
}
