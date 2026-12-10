// End-of-game awards: the full set of eleven, computed from the actual
// finished game. The three dealt cards are picked deterministically from
// the table state (winner + rolls + lap + seat order), so every screen at
// the table — winner, losers, TV — deals the same three, with no repeats.
// Ties go to the first tied player in seat order (strict > when scanning).
import { SPACES, netWorth, propertyCount, type Seat, type Table } from "./board.ts";

export type AwardIcon =
  | "book" | "coins" | "rain" | "city" | "chest" | "gem"
  | "globe" | "flame" | "star" | "receipt" | "paw";

export type AwardDef = {
  id: string;
  name: string;
  what: string;
  icon: AwardIcon;
  color: string;
};

export const AWARDS: AwardDef[] = [
  { id: "student", name: "The Student", what: "Most rent paid overall", icon: "book", color: "#3b82e2" },
  { id: "tycoon", name: "Rent Tycoon", what: "Most rent collected overall", icon: "coins", color: "#b8860b" },
  { id: "jinx", name: "The Jinx", what: "Most unlucky", icon: "rain", color: "#5b7a8c" },
  { id: "mogul", name: "Property Mogul", what: "Most properties owned", icon: "city", color: "#2fa84f" },
  { id: "chest", name: "Chest Champion", what: "Most mini games won", icon: "chest", color: "#e8873a" },
  { id: "prime", name: "Prime Real Estate", what: "Most expensive rent space", icon: "gem", color: "#0e9594" },
  { id: "globetrotter", name: "Globetrotter", what: "Most spaces moved in total", icon: "globe", color: "#4a6fd4" },
  { id: "streak", name: "Hot Streak", what: "Biggest chest streak", icon: "flame", color: "#e63946" },
  { id: "fortune", name: "Fortune's Favourite", what: "Most fortune cards", icon: "star", color: "#9b59d0" },
  { id: "tax", name: "Tax man's friend", what: "Most tax lands", icon: "receipt", color: "#6d6d6d" },
  { id: "walker", name: "Big Walker", what: "Most time spent on Walkies", icon: "paw", color: "#a9713a" },
];

export function money(n: number): string {
  return `£${n.toLocaleString("en-GB")}`;
}

/** A misfortune (The Jinx) is a tax landing + a Walkies trip + a rent
 *  payment of £100 or more. */
export function misfortunes(seat: Seat): number {
  return (seat.taxLands ?? 0) + (seat.walkiesTrips ?? 0) + (seat.bigRentCount ?? 0);
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

export type AwardResult = { def: AwardDef; winner: Seat; score: string };

/** The winner of one award definition, with the score line shown on the
 *  stamp and in the full-time list. First tied player in seat order wins. */
export function awardWinner(table: Table, def: AwardDef): AwardResult | null {
  const seats = table.seats;
  if (seats.length === 0) return null;
  const first = seats[0];
  if (!first) return null;
  let winner = first;
  let score = "";
  switch (def.id) {
    case "student": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.rentPaid ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      score = `${money(top)} paid in rent`;
      break;
    }
    case "tycoon": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.rentCollected ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      score = `${money(top)} collected`;
      break;
    }
    case "jinx": {
      let top = -1;
      for (const seat of seats) {
        const value = misfortunes(seat);
        if (value > top) { top = value; winner = seat; }
      }
      score = `${top} ${plural(top, "misfortune", "misfortunes")}`;
      break;
    }
    case "mogul": {
      let top = -1;
      for (const seat of seats) {
        const value = propertyCount(table, seat.id);
        if (value > top) { top = value; winner = seat; }
      }
      score = `${top} ${plural(top, "property", "properties")}`;
      break;
    }
    case "chest": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.chestWins ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      score = `${top} mini ${plural(top, "game", "games")} won`;
      break;
    }
    case "prime": {
      // The player who PAID the single biggest rent, naming the space.
      let top = -1;
      for (const seat of seats) {
        const value = seat.biggestRentPaid ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      const space = winner.biggestRentSpace != null ? SPACES[winner.biggestRentSpace]?.name : null;
      score = top > 0 && space ? `${space} · ${money(top)} in one hit` : "No rent paid";
      break;
    }
    case "globetrotter": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.spacesMoved ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      score = `${top} spaces moved`;
      break;
    }
    case "streak": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.bestChestStreak ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      score = `${top} chest ${plural(top, "win", "wins")} in a row`;
      break;
    }
    case "fortune": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.fortuneDrawn ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      score = `${top} fortune ${plural(top, "card", "cards")}`;
      break;
    }
    case "tax": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.taxLands ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      score = `${top} tax ${plural(top, "landing", "landings")}`;
      break;
    }
    case "walker": {
      let top = -1;
      for (const seat of seats) {
        const value = seat.walkiesTrips ?? 0;
        if (value > top) { top = value; winner = seat; }
      }
      const trips = winner.walkiesTrips ?? 0;
      const turns = winner.walkiesTurns ?? 0;
      score = `${trips} ${plural(trips, "trip", "trips")} · ${turns} ${plural(turns, "turn", "turns")}`;
      break;
    }
    default:
      return null;
  }
  return { def, winner, score };
}

function hashSeed(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Three awards dealt at random from the eleven, no repeats. Seeded from
 *  the finished table, so every client deals the same three. */
export function dealAwards(table: Table): AwardResult[] {
  const seed = hashSeed(
    `${table.winnerId ?? ""}:${table.rolls}:${table.lap}:${table.seats.map((seat) => seat.id).join(",")}`,
  );
  const rng = mulberry32(seed);
  const pool = [...AWARDS];
  const dealt: AwardResult[] = [];
  while (dealt.length < 3 && pool.length > 0) {
    const index = Math.floor(rng() * pool.length);
    const def = pool.splice(index, 1)[0];
    if (!def) break;
    const result = awardWinner(table, def);
    if (result) dealt.push(result);
  }
  return dealt;
}

export type GameStat = { value: string; label: string };

/** The eight full-time stat tiles, from the actual finished game. */
export function gameStats(table: Table): GameStat[] {
  const seats = table.seats;
  const sum = (pick: (seat: Seat) => number) =>
    seats.reduce((total, seat) => total + (pick(seat) ?? 0), 0);
  const biggestRent = Math.max(0, ...seats.map((seat) => seat.biggestRentPaid ?? 0));
  return [
    { value: String(table.lap), label: "Rounds played" },
    { value: money(sum((seat) => seat.rentPaid ?? 0)), label: "Total rent paid" },
    { value: String(sum((seat) => seat.housesBuilt ?? 0)), label: "Houses built" },
    { value: String(table.chestSeq ?? 0), label: "Party Chest games" },
    { value: String(sum((seat) => seat.fortuneDrawn ?? 0)), label: "Fortune cards drawn" },
    { value: String(sum((seat) => seat.walkiesTrips ?? 0)), label: "Trips to Walkies" },
    { value: money(biggestRent), label: "Biggest single rent" },
    { value: String(sum((seat) => seat.spacesMoved ?? 0)), label: "Spaces moved, all players" },
  ];
}

/** Final standings, richest first. */
export function standings(table: Table): Seat[] {
  return [...table.seats].sort(
    (a, b) => netWorth(table, b) - netWorth(table, a) || b.cash - a.cash,
  );
}
