/**
 * Rules of the party games: Around the Clock, Shanghai, Halve-It, Killer, Battleship, Bermuda and Gotcha, for any
 * number of players (humans and bots alike, the bot only decides where its dart goes, see partyBot.ts).
 *
 * Everything here is plain data in, plain data out. A game is a PartyState; every dart goes through
 * applyPartyDart, which returns the next state and leaves the old one untouched, so the screen can keep earlier
 * states for undo.
 */

import type { BotLevel } from "@/types/game";
import { SEGMENTS_CLOCKWISE } from "@/utils/dartboardGeometry";
import { isBustThrowForRule, type OutRule } from "@/utils/x01Rules";

export type PartyMode = "clock" | "shanghai" | "halveIt" | "killer" | "battleship" | "bermuda" | "gotcha" | "minigolf" | "vault";
export const PARTY_MODES: PartyMode[] = ["battleship", "minigolf", "vault", "killer", "bermuda", "gotcha", "shanghai", "halveIt", "clock"];

export const DARTS_PER_TURN = 3;
/** Shanghai: the full game runs through 1 to 20, the short ones stop at 10 or 7. */
export const SHANGHAI_ROUND_CHOICES = [7, 10, 20] as const;
export const HALVE_IT_START = 40;

/** What a Halve-It or Bermuda round is thrown at. */
export type HalveItTarget =
  | { kind: "number"; value: number } | { kind: "double" } | { kind: "triple" } | { kind: "bull" }
  | { kind: "outerBull" } | { kind: "innerBull" };
/** Same order as the solo training drill, so the game feels the same in both places. */
export const HALVE_IT_TARGETS: HalveItTarget[] = [
  { kind: "number", value: 20 }, { kind: "double" }, { kind: "number", value: 19 }, { kind: "number", value: 18 }, { kind: "bull" },
  { kind: "number", value: 17 }, { kind: "triple" }, { kind: "number", value: 16 }, { kind: "number", value: 15 }, { kind: "double" },
];
/** Bermuda: 13 rounds from the 12 up to the bullseye, a missed round halves the score. */
export const BERMUDA_TARGETS: HalveItTarget[] = [
  { kind: "number", value: 12 }, { kind: "number", value: 13 }, { kind: "number", value: 14 }, { kind: "double" },
  { kind: "number", value: 15 }, { kind: "number", value: 16 }, { kind: "number", value: 17 }, { kind: "triple" },
  { kind: "number", value: 18 }, { kind: "number", value: 19 }, { kind: "number", value: 20 },
  { kind: "outerBull" }, { kind: "innerBull" },
];

/** The rounds of a game that is played on a list of changing targets. */
export const roundTargetsFor = (mode: PartyMode): HalveItTarget[] => (mode === "bermuda" ? BERMUDA_TARGETS : HALVE_IT_TARGETS);

/** Around the Clock: 1 to 20 in order, then the bull. */
export const CLOCK_TARGETS: number[] = [...Array.from({ length: 20 }, (_, i) => i + 1), 25];

/** Battleship: what a "field" of the sea is. Numbers: the 20 numbers, any ring. Rings: every number three times, as single, double and treble. */
export type SeaGrid = "numbers" | "rings";
export type RingLayer = "S" | "D" | "T";
export const RING_LAYERS: RingLayer[] = ["S", "D", "T"];

export interface BattleshipOptions {
  grid: SeaGrid;
  /** Number and length of the ships, see fleetLengths. */
  fleet: "small" | "normal" | "large";
  /** A hit (or a sunk ship) gives the shooter more darts in the same turn. */
  extraDarts: "off" | "hit" | "hitSunk";
  /** The bull fires a salvo of random shots: outer bull one, bullseye three. */
  bullSalvo: boolean;
  /** Rings only: a miss on a number that still hides a ship in another ring is announced ("hot"). */
  hints: boolean;
  /** Everybody gets a random fleet, nobody has to hide one. */
  autoFleet: boolean;
  /**
   * Friendly fire. On: a dart hits every ship on the field, the shooter's own too. Off: a dart at a field that holds
   * only the shooter's own ships hurts nothing and the field stays open, but the table now knows a ship of the
   * shooter lies there. Where ships of several players lie on one field, a dart always hits all of them.
   * Games saved before this setting existed have none and count as "on".
   */
  friendlyFire: boolean;
}
/** True when the shooter's own ships can be hit by their own darts. */
export const friendlyFireOn = (options: BattleshipOptions): boolean => options.friendlyFire !== false;
/** Steps from the plain game to the full one; the setup screen offers these first and the single settings behind "more". */
export const BATTLESHIP_PRESETS: Record<"classic" | "rings" | "pro", BattleshipOptions> = {
  classic: { grid: "numbers", fleet: "normal", extraDarts: "off", bullSalvo: false, hints: false, autoFleet: false, friendlyFire: false },
  rings: { grid: "rings", fleet: "normal", extraDarts: "hit", bullSalvo: false, hints: true, autoFleet: false, friendlyFire: false },
  pro: { grid: "rings", fleet: "large", extraDarts: "hitSunk", bullSalvo: true, hints: false, autoFleet: false, friendlyFire: true },
};
/** The ship lengths of a fleet, in fields. A ring has three times the fields of the numbers and the double and treble are hard to hit, so the rings get longer ships. */
export function fleetLengths(options: BattleshipOptions): number[] {
  const byGrid = {
    numbers: { small: [3, 2], normal: [4, 3, 2], large: [5, 4, 3, 2] },
    rings: { small: [4, 3, 2], normal: [5, 4, 3, 2], large: [6, 5, 4, 3, 2] },
  };
  return byGrid[options.grid][options.fleet];
}
/** Most extra darts a turn can collect. */
export const MAX_EXTRA_DARTS = 3;

export const GOTCHA_TARGETS: number[] = [101, 201, 301, 501, 701, 1001];

/** Minigolf: how a course is made and played. */
export interface MinigolfOptions {
  /** Holes to play. */
  holes: number;
  /** Easy: three single fields. Normal: four fields with doubles and trebles. Hard: five, ending on a double or the bullseye. */
  difficulty: "easy" | "normal" | "hard";
  /** Strokes a player may take on a hole; whoever has not holed by then scores one more than this. */
  maxStrokes: number;
  /** A dart that hits a later field of the hole exactly lets the ball skip the fields in between. */
  shortcuts: boolean;
}
export const MINIGOLF_HOLE_CHOICES = [3, 6, 9] as const;
export const MINIGOLF_MAX_STROKES = { min: 4, max: 9 };

/** Vault Cracker: how the vaults are made. */
export interface VaultOptions {
  /** Locks in every vault; each has a secret number from 1 to 20. */
  locks: number;
  /** The bull helps: the outer bull tells whether the secret number is odd or even, the bullseye opens the lock. */
  bullHelp: boolean;
}
export const VAULT_LOCK_CHOICES = [3, 4, 5] as const;

export interface PartyOptions {
  minigolf: MinigolfOptions;
  vault: VaultOptions;
  /** Shanghai: how many numbers are played, from 1 up. */
  shanghaiRounds: number;
  /** Battleship: the variations. */
  battleship: BattleshipOptions;
  /** Killer: lives per player. */
  lives: number;
  /** Killer: what counts as a hit on a number. "double" is the classic rule, "any" the easy one. */
  killerZone: "double" | "any";
  /** Gotcha: the score to reach exactly. */
  gotchaTarget: number;
  /** Gotcha: how the target score has to be reached. */
  gotchaOut: OutRule;
}
export const DEFAULT_PARTY_OPTIONS: PartyOptions = {
  minigolf: { holes: 6, difficulty: "normal", maxStrokes: 6, shortcuts: true },
  vault: { locks: 3, bullHelp: false },
  battleship: BATTLESHIP_PRESETS.classic, shanghaiRounds: 20, lives: 3, killerZone: "double", gotchaTarget: 301, gotchaOut: "double" };

export interface PartyDart {
  /** The number hit: 1-20, 25 for the bull, 0 for a miss. */
  number: number;
  multiplier: 1 | 2 | 3;
  points: number;
}

export interface PartyPlayer {
  name: string;
  /** Set for a bot; the screen throws its darts. */
  botLevel?: BotLevel;
  /** Shanghai, Halve-It, Bermuda, Gotcha: points. */
  score: number;
  /** Gotcha: the score at the start of the turn in progress (a bust goes back to it). */
  turnStartScore: number;
  /** Around the Clock: how many targets are done (index into CLOCK_TARGETS). */
  progress: number;
  /** Killer: the player's own number, lives left, and whether they may take lives. */
  number: number;
  lives: number;
  isKiller: boolean;
  /** Killer, Battleship: out of the game. */
  out: boolean;
  /** Battleship: the hidden fleet, every ship is the list of fields (see cellIdFor) it covers. */
  ships: string[][];
  /** Minigolf: strokes taken on the hole in play, and how many fields of the hole the ball has passed (the next one to hit has this index). */
  strokes: number;
  ballAt: number;
  /** Minigolf: the score of every hole played so far. */
  holeScores: number[];
  /** Vault Cracker: the secret number of every lock, how many locks are open, and what is known about the current one (it lies above lo and below hi). */
  code: number[];
  unlocked: number;
  lo: number;
  hi: number;
  /** The darts of the turn in progress (or of the last finished one, until the next turn begins). */
  turnDarts: PartyDart[];
}

/** One minigolf hole: the fields to hit one after the other, the last one is the cup. Fields are named like Battleship fields: "20S", "5D", "12T", "25S" (outer bull), "25D" (bullseye). */
export interface GolfHole {
  fields: string[];
  par: number;
}

/** One ship a shot hit: whose it is, whether it went down and, if so, its length (0 while it still floats: the table must not learn which ship it is). */
export interface ShotHit { seat: number; sunk: boolean; length: number }
/** One shot of Battleship, as everybody at the table (or in the room) may know it. */
export interface ShotLogEntry {
  /** The seat that fired. */
  by: number;
  cell: string;
  result: "water" | "near" | "hit" | "sunk" | "own";
  /** Every ship the shot hit; ships of several players can lie on one field and all of them are hit. */
  hits: ShotHit[];
  /** Fired by a bull salvo. */
  salvo?: boolean;
}
export interface BattleStats { shots: number; hits: number; sunk: number; own: number }
/** Shots the log keeps. */
export const SHOT_LOG_LIMIT = 30;

/** What the last dart did, for the screen to say so. */
export type PartyEvent =
  | { kind: "miss" } // Battleship: nothing at sea there
  | { kind: "hit"; cell: string }
  | { kind: "sunk"; cell: string }
  | { kind: "water"; cell: string }
  | { kind: "near"; cell: string } // Battleship, rings: no ship there, but another ring of the same number hides one
  | { kind: "again"; cell: string } // Battleship: that field was already shot at
  | { kind: "own"; cell: string } // Battleship, friendly fire off: only a ship of the shooter lies there, nothing happens and the field stays open
  | { kind: "salvo"; shots: number; hits: number; sunk: number } // Battleship: the bull fired at random
  | { kind: "golf"; result: GolfResult; cell: string }
  | { kind: "vault"; result: VaultResult; number: number }
  | { kind: "bust" } // Gotcha
  | { kind: "gotcha"; names: string[] }; // Gotcha: these players were sent back to zero

/** What a minigolf stroke did: the ball rolled to the next field, skipped ahead, went into the cup, stayed in the rough (right number, wrong ring), flew into the water (off the board, costs a stroke) or just missed. */
export type GolfResult = "advance" | "shortcut" | "cup" | "rough" | "water" | "swing";
/** What a Vault Cracker dart told: the lock opened, the secret number is higher or lower, odd or even (bull help), or the dart said nothing. */
export type VaultResult = "open" | "higher" | "lower" | "odd" | "even" | "none";

export interface PartyState {
  mode: PartyMode;
  options: PartyOptions;
  players: PartyPlayer[];
  /** Whose turn it is. */
  current: number;
  /** Darts thrown in the current turn. */
  dartsThisTurn: number;
  /** Shanghai, Halve-It, Bermuda: the round being played, from 0. */
  round: number;
  finished: boolean;
  /** Indexes of the winners; more than one when a points game ends level. */
  winners: number[];
  /** Halve-It, Bermuda: the last finished turn hit nothing and the score was halved (for the screen to say so). */
  lastTurnHalved: boolean;
  /** Shanghai: the game ended by a Shanghai (single, double and treble of the number in one turn). */
  wonByShanghai: boolean;
  /** Battleship: the fields that were shot at, in order. */
  shots: string[];
  /** Battleship, rings with hints: numbers announced as hot (a ship hides in another ring of it). */
  hotNumbers: number[];
  /** Battleship: darts won in this turn by hits, on top of the usual three. */
  bonusDarts: number;
  /** What the last dart did (Battleship, Gotcha, Minigolf, Vault Cracker). */
  lastEvent: PartyEvent | null;
  /** Battleship: the latest shots with who fired and what they hit (newest last, see SHOT_LOG_LIMIT). Public, also online. */
  shotLog?: ShotLogEntry[];
  /** Battleship: per player (seat) what they fired, for the final summary. */
  stats?: BattleStats[];
  /** Battleship, friendly fire off: fields where a dart found only the shooter's own ship; everybody knows a ship lies there. */
  exposed?: string[];
  /** Minigolf: the holes of the course, the hole in play (from 0), and the scores of the hole that was just finished (until the next dart). */
  course: GolfHole[];
  hole: number;
  lastHoleScores: number[] | null;
  /**
   * Online games: fleets and vault codes are secret, so the shared state only holds placeholders for them (a ship
   * shows up with its real fields once it is sunk). What a shot hit then comes from a ShotOracle, not from `ships`.
   */
  fogged?: boolean;
  /** Fogged Battleship: for every shot that hit, how many ships it hit (to tell "hit" from "sunk" for a field). */
  hitCover?: Record<string, number>;
}

/** What the server reveals about one shot in a fogged Battleship game (see online_room_probe_shot). */
export interface ShotReport {
  cell: string;
  /** Every ship the shot hit: whose it is, whether it is sunk now and, if so, the fields it covers. */
  covering: { seat: number; sunk: boolean; cells: string[] | null }[];
  /** A ship still hides in another ring of the same number (only meaningful for a shot into water). */
  near: boolean;
  /** Whose ships hide there; with friendly fire off the shooter's own do not count for the hint. Older servers send none. */
  nearSeats?: number[];
}
/** Looks up the report of a shot taken after `shotsBefore` earlier shots; undefined when it is not known yet. */
export type ShotOracle = (cell: string, shotsBefore: string[]) => ShotReport | undefined;

/** Thrown by applyPartyDart in a fogged game when it needs the report of a shot first: fetch it and apply again. */
export class NeedShotReport extends Error {
  constructor(readonly cell: string, readonly shotsBefore: string[]) {
    super(`Shot report needed for ${cell}`);
    this.name = "NeedShotReport";
  }
}

/** A ship of `length` fields nobody has seen yet. */
export const hiddenShip = (length: number): string[] => Array.from({ length }, (_, k) => `?${k}`);
export const isHiddenShip = (ship: string[]): boolean => ship.length > 0 && ship[0].startsWith("?");

/** Turns what the score pad reports (bullseye as 50 x 1) into a dart with a number and a multiplier. */
export function toPartyDart(baseValue: number, multiplier: number): PartyDart {
  if (baseValue === 50) return { number: 25, multiplier: 2, points: 50 };
  const mul = (multiplier === 2 || multiplier === 3 ? multiplier : 1) as 1 | 2 | 3;
  if (baseValue === 25) return { number: 25, multiplier: mul === 3 ? 1 : mul, points: 25 * (mul === 3 ? 1 : mul) };
  if (baseValue < 1 || baseValue > 20) return { number: 0, multiplier: 1, points: 0 };
  return { number: baseValue, multiplier: mul, points: baseValue * mul };
}

/** `count` different numbers from 1 to 20, in random order. */
export function drawKillerNumbers(count: number, random: () => number = Math.random): number[] {
  const pool = Array.from({ length: 20 }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/** The id of a field of the sea: "20" on the numbers grid, "20S", "20D" or "20T" on the rings grid. */
export function cellIdFor(grid: SeaGrid, number: number, multiplier: number): string {
  if (grid === "numbers") return String(number);
  return `${number}${multiplier === 3 ? "T" : multiplier === 2 ? "D" : "S"}`;
}
export const cellNumber = (cell: string): number => parseInt(cell, 10);
/** "20" -> "20", "20T" -> "T20", "20D" -> "D20", "20S" -> "20". */
export function cellLabel(cell: string): string {
  const last = cell[cell.length - 1];
  return last === "T" || last === "D" ? `${last}${cellNumber(cell)}` : String(cellNumber(cell));
}
/** The multiplier a dart needs to land on the field: aimed at by the bots, shown by the screen. */
export const cellMultiplier = (cell: string): 1 | 2 | 3 => (cell.endsWith("T") ? 3 : cell.endsWith("D") ? 2 : 1);
/** Every field of the sea, in board order. */
export function allCells(grid: SeaGrid): string[] {
  return SEGMENTS_CLOCKWISE.flatMap((n) => (grid === "numbers" ? [String(n)] : RING_LAYERS.map((layer) => `${n}${layer}`)));
}

export type ShipDirection = "along" | "across";
/** Across the rings a ship runs from the treble through the single to the double of one number. */
const ACROSS_ORDER: RingLayer[] = ["T", "S", "D"];

/**
 * The fields a ship covers when it starts at the number (in layer on the rings grid). Along: that field and its
 * neighbours clockwise on the board, in the same ring. Across (rings only): through the rings of one number, treble,
 * single, double. Null when the ship does not fit.
 */
export function shipCells(grid: SeaGrid, number: number, layer: RingLayer, length: number, direction: ShipDirection = "along"): string[] | null {
  if (grid === "numbers" || direction === "along") {
    const first = SEGMENTS_CLOCKWISE.indexOf(number);
    return Array.from({ length }, (_, k) => cellIdFor(grid, SEGMENTS_CLOCKWISE[(first + k) % SEGMENTS_CLOCKWISE.length], layer === "T" ? 3 : layer === "D" ? 2 : 1));
  }
  const first = ACROSS_ORDER.indexOf(layer);
  if (first + length > ACROSS_ORDER.length) return null;
  return ACROSS_ORDER.slice(first, first + length).map((l) => `${number}${l}`);
}

/** A ship may be placed when none of its fields is taken by another ship of the same fleet. */
export const canPlaceShip = (fleet: string[][], cells: string[] | null): cells is string[] =>
  cells !== null && cells.every((c) => !fleet.some((ship) => ship.includes(c)));

/** A fleet with every ship of the options on a random free place. */
export function randomFleet(options: BattleshipOptions, random: () => number = Math.random): string[][] {
  const fleet: string[][] = [];
  for (const length of fleetLengths(options)) {
    for (let tries = 0; tries < 400; tries++) {
      const number = SEGMENTS_CLOCKWISE[Math.floor(random() * SEGMENTS_CLOCKWISE.length)];
      const layer = RING_LAYERS[Math.floor(random() * RING_LAYERS.length)];
      const direction: ShipDirection = options.grid === "rings" && length <= 3 && random() < 0.3 ? "across" : "along";
      const cells = shipCells(options.grid, number, layer, length, direction);
      if (canPlaceShip(fleet, cells)) { fleet.push(cells); break; }
    }
  }
  return fleet;
}

const GOLF_LAYERS: Record<MinigolfOptions["difficulty"], string[][]> = {
  easy: [["S"], ["S"], ["S"]],
  normal: [["S"], ["S", "T"], ["T", "D"], ["D"]],
  hard: [["S", "T"], ["T", "D"], ["T", "D"], ["T", "D"], ["D", "B"]],
};

/** A random hole: distinct numbers, the rings getting harder from the tee to the cup. "B" stands for the bullseye. */
export function randomGolfHole(difficulty: MinigolfOptions["difficulty"], random: () => number = Math.random): GolfHole {
  const pool = [...SEGMENTS_CLOCKWISE];
  const fields = GOLF_LAYERS[difficulty].map((layers) => {
    const layer = layers[Math.floor(random() * layers.length)];
    if (layer === "B") return "25D";
    return `${pool.splice(Math.floor(random() * pool.length), 1)[0]}${layer}`;
  });
  return { fields, par: fields.length };
}
export const randomGolfCourse = (options: MinigolfOptions, random: () => number = Math.random): GolfHole[] =>
  Array.from({ length: options.holes }, () => randomGolfHole(options.difficulty, random));

/** A vault: `locks` different secret numbers from 1 to 20. */
export const randomVaultCode = (locks: number, random: () => number = Math.random): number[] => drawKillerNumbers(locks, random);

export interface PartySetup {
  /** Battleship: the fleet of every player; a player without one gets a random fleet (bots always do). */
  fleets?: (string[][] | undefined)[];
  /** Which players are bots. */
  botLevels?: (BotLevel | undefined)[];
  /** Online: build the state without any secret (fleets and vault codes are placeholders), see PartyState.fogged. */
  fogged?: boolean;
}

export function createPartyGame(mode: PartyMode, names: string[], options: PartyOptions = DEFAULT_PARTY_OPTIONS, random: () => number = Math.random, setup: PartySetup = {}): PartyState {
  const numbers = mode === "killer" ? drawKillerNumbers(names.length, random) : names.map(() => 0);
  return {
    mode,
    options,
    players: names.map((name, i) => ({
      name,
      botLevel: setup.botLevels?.[i],
      score: mode === "halveIt" ? HALVE_IT_START : 0,
      turnStartScore: 0,
      progress: 0,
      number: numbers[i],
      lives: mode === "killer" ? options.lives : 0,
      isKiller: false,
      out: false,
      strokes: 0,
      ballAt: 0,
      holeScores: [],
      code: mode === "vault" ? (setup.fogged ? Array.from({ length: options.vault.locks }, () => 0) : randomVaultCode(options.vault.locks, random)) : [],
      unlocked: 0,
      lo: 0,
      hi: 21,
      ships: mode === "battleship"
        ? (setup.fogged ? fleetLengths(options.battleship).map(hiddenShip) : (setup.fleets?.[i] ?? randomFleet(options.battleship, random)))
        : [],
      turnDarts: [],
    })),
    current: 0,
    dartsThisTurn: 0,
    round: 0,
    finished: false,
    winners: [],
    lastTurnHalved: false,
    wonByShanghai: false,
    shots: [],
    hotNumbers: [],
    bonusDarts: 0,
    lastEvent: null,
    course: mode === "minigolf" ? randomGolfCourse(options.minigolf, random) : [],
    hole: 0,
    lastHoleScores: null,
    ...(mode === "battleship" ? { shotLog: [], exposed: [], stats: names.map(() => ({ shots: 0, hits: 0, sunk: 0, own: 0 })) } : {}),
    ...(setup.fogged ? { fogged: true, hitCover: {} } : {}),
  };
}

/** Darts the player at the board throws in this turn: three, and the ones won by hits in Battleship. */
export const turnLimit = (state: PartyState): number => DARTS_PER_TURN + state.bonusDarts;

/** How many rounds a points game has; null for games that end when someone reaches the goal. */
export function totalRounds(mode: PartyMode, options: PartyOptions = DEFAULT_PARTY_OPTIONS): number | null {
  return mode === "shanghai" ? options.shanghaiRounds : mode === "halveIt" || mode === "bermuda" ? roundTargetsFor(mode).length : null;
}

const roundTargetHit = (target: HalveItTarget, dart: PartyDart): boolean =>
  dart.number !== 0 && (
    target.kind === "number" ? dart.number === target.value :
    target.kind === "double" ? dart.multiplier === 2 :
    target.kind === "triple" ? dart.multiplier === 3 :
    target.kind === "outerBull" ? dart.number === 25 && dart.multiplier === 1 :
    target.kind === "innerBull" ? dart.number === 25 && dart.multiplier === 2 :
    dart.number === 25
  );

const highestScorers = (players: PartyPlayer[]): number[] => {
  const best = Math.max(...players.map((p) => p.score));
  return players.map((p, i) => (p.score === best ? i : -1)).filter((i) => i >= 0);
};

/** Battleship: a ship is sunk when every number it covers was shot at. */
export const isShipSunk = (ship: string[], shots: string[]): boolean => ship.every((c) => shots.includes(c));
/** Battleship: how many ships of a player are still afloat. */
export const shipsAfloat = (player: PartyPlayer, shots: string[]): number => player.ships.filter((ship) => !isShipSunk(ship, shots)).length;

/** What the public sees of one field of the sea: open water, a shot into nothing, a hit, or a sunk ship. */
export type SeaCell = "water" | "miss" | "hit" | "sunk";
export function seaCell(state: PartyState, cell: string): SeaCell {
  if (!state.shots.includes(cell)) return "water";
  if (state.fogged) {
    const covered = state.hitCover?.[cell] ?? 0;
    if (covered === 0) return "miss";
    const sunk = state.players.flatMap((p) => p.ships.filter((ship) => ship.includes(cell) && isShipSunk(ship, state.shots))).length;
    return sunk >= covered ? "sunk" : "hit";
  }
  const ships = state.players.flatMap((p) => p.ships.filter((ship) => ship.includes(cell)));
  if (ships.length === 0) return "miss";
  return ships.every((ship) => isShipSunk(ship, state.shots)) ? "sunk" : "hit";
}

/** Ends the current turn: hands over to the next player still in the game and closes the round or the game. */
function endTurn(state: PartyState): void {
  const n = state.players.length;
  if (state.mode === "minigolf" && state.players.every((p) => p.out)) {
    finishHole(state);
    return;
  }
  if (state.mode === "halveIt" || state.mode === "bermuda") {
    const player = state.players[state.current];
    const target = roundTargetsFor(state.mode)[state.round];
    const hitSomething = player.turnDarts.some((d) => roundTargetHit(target, d));
    state.lastTurnHalved = !hitSomething;
    if (!hitSomething) player.score = Math.ceil(player.score / 2);
  }
  let next = state.current;
  for (let step = 0; step < n; step++) {
    next = (next + 1) % n;
    if (next === 0) state.round += 1;
    if (!state.players[next].out) break;
  }
  const rounds = totalRounds(state.mode, state.options);
  if (rounds !== null && state.round >= rounds) {
    state.finished = true;
    state.winners = highestScorers(state.players);
    return;
  }
  state.current = next;
  state.dartsThisTurn = 0;
  state.bonusDarts = 0;
}

type ShotResult = "water" | "hit" | "sunk" | "again" | "own";

/** The score of a hole: the strokes taken when the ball went in, one more than the stroke limit when it did not. */
function finishHole(state: PartyState): void {
  const hole = state.course[state.hole];
  const limit = state.options.minigolf.maxStrokes;
  state.lastHoleScores = state.players.map((p) => (p.ballAt >= hole.fields.length ? p.strokes : Math.max(limit + 1, p.strokes)));
  state.players.forEach((p, i) => {
    p.holeScores = [...p.holeScores, state.lastHoleScores![i]];
    p.strokes = 0;
    p.ballAt = 0;
    p.out = false;
  });
  state.hole += 1;
  state.dartsThisTurn = 0;
  state.bonusDarts = 0;
  if (state.hole >= state.course.length) {
    const totals = state.players.map(golfTotal);
    const best = Math.min(...totals);
    state.finished = true;
    state.winners = totals.map((t, i) => (t === best ? i : -1)).filter((i) => i >= 0);
    return;
  }
  // The tee-off rotates from hole to hole.
  state.current = state.hole % state.players.length;
}

/** Minigolf: the strokes of all holes played so far (not the hole in play). */
export const golfTotal = (player: PartyPlayer): number => player.holeScores.reduce((sum, x) => sum + x, 0);

/**
 * Battleship: fires at one field. Every ship of anybody on it is hit at once, ships of several players that lie on
 * the same field alike. The shooter's own ships too, unless friendly fire is off: then a field that holds nothing
 * but the shooter's own ships is "own" (nothing happens, the field stays open and is marked as exposed).
 */
function fireAt(state: PartyState, cell: string, oracle?: ShotOracle, reports?: ShotReport[]): { result: ShotResult; hits: ShotHit[] } {
  if (state.shots.includes(cell)) return { result: "again", hits: [] };
  const shotsBefore = state.shots;
  const shotsAfter = [...shotsBefore, cell];
  const shooter = state.current;
  // Every ship lying on the field: whose it is and whether this shot sinks it. Sunk ships tell their length, floating ones do not.
  let hits: ShotHit[];
  let report: ShotReport | undefined;
  if (state.fogged) {
    // The fleets are secret: what the shot hit comes from the server's report.
    report = oracle?.(cell, shotsBefore);
    if (!report) throw new NeedShotReport(cell, shotsBefore);
    reports?.push(report);
    hits = report.covering.map((c) => ({ seat: c.seat, sunk: c.sunk, length: c.sunk && c.cells ? c.cells.length : 0 }));
  } else {
    hits = state.players.flatMap((p, seat) => p.ships
      .filter((ship) => ship.includes(cell))
      .map((ship) => { const sunk = isShipSunk(ship, shotsAfter); return { seat, sunk, length: sunk ? ship.length : 0 }; }));
  }
  // Friendly fire off: a field with nothing but the shooter's own ships is not a shot at all. It stays open, nothing is hurt.
  if (!friendlyFireOn(state.options.battleship) && hits.length > 0 && hits.every((h) => h.seat === shooter)) {
    state.exposed = state.exposed?.includes(cell) ? state.exposed : [...(state.exposed ?? []), cell];
    return { result: "own", hits };
  }
  state.shots = shotsAfter;
  if (report && hits.length > 0) {
    state.hitCover = { ...state.hitCover, [cell]: hits.length };
    // The players are this call's own copies (see applyPartyDart), so they can be changed in place.
    state.players.forEach((p, seat) => {
      for (const { cells } of report!.covering.filter((c) => c.sunk && c.cells && c.seat === seat)) {
        if (!cells || p.ships.some((s) => s.length === cells.length && s.every((c) => cells.includes(c)))) continue;
        const at = p.ships.findIndex((s) => isHiddenShip(s) && s.length === cells.length);
        if (at >= 0) p.ships = p.ships.map((s, k) => (k === at ? cells : s));
      }
    });
  }
  return { result: hits.length === 0 ? "water" : hits.some((h) => h.sunk) ? "sunk" : "hit", hits };
}

/** Adds one shot to the public log and to the shooter's statistics. */
function logShot(state: PartyState, entry: ShotLogEntry): void {
  state.shotLog = [...(state.shotLog ?? []), entry].slice(-SHOT_LOG_LIMIT);
  const stats = (state.stats ?? state.players.map(() => ({ shots: 0, hits: 0, sunk: 0, own: 0 }))).map((s) => ({ ...s }));
  const mine = stats[entry.by];
  if (mine) {
    if (entry.result === "own") mine.own += 1;
    else {
      mine.shots += 1;
      if (entry.result === "hit" || entry.result === "sunk") mine.hits += 1;
      mine.sunk += entry.hits.filter((h) => h.sunk && h.seat !== entry.by).length;
    }
  }
  state.stats = stats;
}

/** Battleship: one dart of the player at the board. */
function shootAt(state: PartyState, dart: PartyDart, random: () => number, oracle?: ShotOracle): void {
  const reports: ShotReport[] = [];
  const aliveBefore = state.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  const { grid, extraDarts, bullSalvo, hints } = state.options.battleship;
  const shooter = state.players[state.current];

  if (dart.number === 25 && bullSalvo) {
    // The bull fires at random fields, never at the ones of the shooter's own fleet.
    const mine = new Set(shooter.ships.flat());
    const open = allCells(grid).filter((c) => !state.shots.includes(c) && !mine.has(c));
    let hits = 0, sunk = 0, fired = 0;
    for (let k = 0; k < (dart.multiplier === 2 ? 3 : 1) && open.length > 0; k++) {
      const field = open.splice(Math.floor(random() * open.length), 1)[0];
      const { result, hits: covered } = fireAt(state, field, oracle, reports);
      if (result === "own") { logShot(state, { by: state.current, cell: field, result, hits: covered, salvo: true }); continue; }
      fired++;
      if (result === "hit") hits++;
      if (result === "sunk") { hits++; sunk++; }
      logShot(state, { by: state.current, cell: field, result: result === "again" ? "water" : result, hits: covered, salvo: true });
    }
    state.lastEvent = { kind: "salvo", shots: fired, hits, sunk };
  } else if (dart.number < 1 || dart.number > 20) {
    state.lastEvent = { kind: "miss" };
    return;
  } else {
    const cell = cellIdFor(grid, dart.number, dart.multiplier);
    const { result, hits: covered } = fireAt(state, cell, oracle, reports);
    if (result === "again") { state.lastEvent = { kind: "again", cell }; return; }
    if (result === "own") {
      state.lastEvent = { kind: "own", cell };
      logShot(state, { by: state.current, cell, result, hits: covered });
      return;
    }
    // With friendly fire off the shooter's own ships do not make a number "hot" for the shooter.
    const hideOwn = !friendlyFireOn(state.options.battleship);
    const near = result === "water" && hints && grid === "rings" && (state.fogged
      ? (reports[0]?.nearSeats ? reports[0].nearSeats.some((seat) => !hideOwn || seat !== state.current) : !!reports[0]?.near)
      : state.players.some((p, seat) => (!hideOwn || seat !== state.current) && p.ships.some((ship) => ship.some((c) => cellNumber(c) === dart.number && !state.shots.includes(c)))));
    if (near && !state.hotNumbers.includes(dart.number)) state.hotNumbers = [...state.hotNumbers, dart.number];
    state.lastEvent = { kind: near ? "near" : result, cell };
    logShot(state, { by: state.current, cell, result: near ? "near" : result, hits: covered });
    if (extraDarts !== "off" && (result === "hit" || result === "sunk")) {
      const won = result === "sunk" && extraDarts === "hitSunk" ? 2 : 1;
      state.bonusDarts = Math.min(MAX_EXTRA_DARTS, state.bonusDarts + won);
    }
  }

  for (const p of state.players) {
    if (!p.out && p.ships.length > 0 && shipsAfloat(p, state.shots) === 0) p.out = true;
  }
  const alive = state.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  if (alive.length <= 1) {
    state.finished = true;
    // The last ships of everybody left went down with one dart: nobody wins alone.
    state.winners = alive.length === 1 ? alive : aliveBefore;
  }
}

/**
 * Applies one dart of the player whose turn it is and returns the new state.
 * The turn passes on by itself after three darts; a finished game is returned unchanged.
 */
export function applyPartyDart(previous: PartyState, baseValue: number, multiplier: number, random: () => number = Math.random, oracle?: ShotOracle): PartyState {
  if (previous.finished) return previous;
  const state: PartyState = { ...previous, players: previous.players.map((p) => ({ ...p, turnDarts: [...p.turnDarts] })), lastTurnHalved: false, lastEvent: null, lastHoleScores: null };
  const dart = toPartyDart(baseValue, multiplier);
  const player = state.players[state.current];
  if (state.dartsThisTurn === 0) { player.turnDarts = []; player.turnStartScore = player.score; }
  player.turnDarts.push(dart);
  state.dartsThisTurn += 1;

  if (state.mode === "clock") {
    if (dart.number !== 0 && dart.number === CLOCK_TARGETS[player.progress]) player.progress += 1;
    if (player.progress >= CLOCK_TARGETS.length) {
      state.finished = true;
      state.winners = [state.current];
      return state;
    }
  } else if (state.mode === "shanghai") {
    const target = state.round + 1;
    if (dart.number === target) player.score += dart.points;
    const onTarget = player.turnDarts.filter((d) => d.number === target).map((d) => d.multiplier);
    if ([1, 2, 3].every((m) => onTarget.includes(m as 1 | 2 | 3))) {
      state.finished = true;
      state.winners = [state.current];
      state.wonByShanghai = true;
      return state;
    }
  } else if (state.mode === "halveIt" || state.mode === "bermuda") {
    if (roundTargetHit(roundTargetsFor(state.mode)[state.round], dart)) player.score += dart.points;
  } else if (state.mode === "gotcha") {
    const left = state.options.gotchaTarget - player.score;
    if (isBustThrowForRule(left, dart.points, dart.multiplier, state.options.gotchaOut)) {
      // Over the target, or not finished the way the rule wants: the whole turn counts for nothing.
      player.score = player.turnStartScore;
      state.lastEvent = { kind: "bust" };
      endTurn(state);
      return state;
    }
    player.score += dart.points;
    if (player.score === state.options.gotchaTarget) {
      state.finished = true;
      state.winners = [state.current];
      return state;
    }
    if (dart.points > 0) {
      // Landing exactly on the score of somebody else sends them back to zero.
      const sentBack = state.players.filter((p, i) => i !== state.current && p.score === player.score);
      if (sentBack.length > 0) {
        sentBack.forEach((p) => { p.score = 0; });
        state.lastEvent = { kind: "gotcha", names: sentBack.map((p) => p.name) };
      }
    }
  } else if (state.mode === "minigolf") {
    const hole = state.course[state.hole];
    const { maxStrokes, shortcuts } = state.options.minigolf;
    const cell = dart.number === 0 ? "" : cellIdFor("rings", dart.number, dart.multiplier);
    const hit = cell ? hole.fields.indexOf(cell) : -1;
    const next = hole.fields[player.ballAt];
    player.strokes += 1;
    let result: GolfResult = "swing";
    if (hit === player.ballAt || (shortcuts && hit > player.ballAt)) {
      result = hit === hole.fields.length - 1 ? "cup" : hit === player.ballAt ? "advance" : "shortcut";
      player.ballAt = hit + 1;
    } else if (dart.number === 0) {
      result = "water";
      player.strokes += 1;
    } else if (dart.number === cellNumber(next)) {
      result = "rough";
    }
    state.lastEvent = { kind: "golf", result, cell };
    if (player.ballAt >= hole.fields.length || player.strokes >= maxStrokes) {
      player.out = true;
      endTurn(state);
      return state;
    }
  } else if (state.mode === "vault") {
    const { bullHelp } = state.options.vault;
    const secret = player.code[player.unlocked];
    let result: VaultResult = "none";
    if (dart.number >= 1 && dart.number <= 20) {
      if (dart.number === secret) result = "open";
      else if (dart.number < secret) { result = "higher"; player.lo = Math.max(player.lo, dart.number); }
      else { result = "lower"; player.hi = Math.min(player.hi, dart.number); }
    } else if (dart.number === 25 && bullHelp) {
      result = dart.multiplier === 2 ? "open" : secret % 2 === 0 ? "even" : "odd";
    }
    state.lastEvent = { kind: "vault", result, number: dart.number };
    if (result === "open") {
      player.unlocked += 1;
      player.lo = 0;
      player.hi = 21;
      if (player.unlocked >= player.code.length) {
        state.finished = true;
        state.winners = [state.current];
        return state;
      }
    }
  } else if (state.mode === "battleship") {
    shootAt(state, dart, random, oracle);
    if (state.finished) return state;
    // A player who sank their own last ship is out: the turn ends right there.
    if (player.out) {
      endTurn(state);
      return state;
    }
  } else {
    const counts = dart.number >= 1 && dart.number <= 20 && (state.options.killerZone === "any" || dart.multiplier === 2);
    if (counts) {
      if (!player.isKiller) {
        if (dart.number === player.number) player.isKiller = true;
      } else {
        // A killer's hit takes a life from whoever owns the number, the killer included.
        const victim = state.players.find((p) => !p.out && p.number === dart.number);
        if (victim) {
          victim.lives -= 1;
          if (victim.lives <= 0) { victim.lives = 0; victim.out = true; }
        }
      }
    }
    const alive = state.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
    if (alive.length <= 1) {
      state.finished = true;
      state.winners = alive;
      return state;
    }
    // A killer who took their own last life is out: the turn ends right there.
    if (player.out) {
      endTurn(state);
      return state;
    }
  }

  if (state.dartsThisTurn >= turnLimit(state)) endTurn(state);
  return state;
}

/** Ends the turn early, counting the darts not thrown as misses (the "next player" button). */
export function passPartyTurn(previous: PartyState): PartyState {
  if (previous.mode === "minigolf" && !previous.finished) {
    // A missed dart in minigolf is water and costs strokes; handing over the turn must not.
    const state: PartyState = { ...previous, players: previous.players.map((p) => ({ ...p, turnDarts: [...p.turnDarts] })), lastEvent: null, lastHoleScores: null };
    endTurn(state);
    return state;
  }
  let state = previous;
  const thrower = previous.current;
  const round = previous.round;
  for (let i = previous.dartsThisTurn; i < turnLimit(previous); i++) {
    if (state.finished || state.current !== thrower || state.round !== round) break;
    state = applyPartyDart(state, 0, 1);
  }
  return state;
}

/** What the player at the board is aiming at, as data for the screen to put into words. */
export type PartyTarget =
  | { kind: "number"; value: number }
  | { kind: "bull" }
  | { kind: "outerBull" }
  | { kind: "innerBull" }
  | { kind: "double" }
  | { kind: "triple" }
  | { kind: "ownNumber"; value: number }
  | { kind: "others" }
  | { kind: "ships" }
  | { kind: "field"; cell: string; cup: boolean }
  | { kind: "lock"; index: number; of: number }
  | { kind: "left"; value: number };

export function currentPartyTarget(state: PartyState): PartyTarget {
  const player = state.players[state.current];
  if (state.mode === "clock") {
    const target = CLOCK_TARGETS[Math.min(player.progress, CLOCK_TARGETS.length - 1)];
    return target === 25 ? { kind: "bull" } : { kind: "number", value: target };
  }
  if (state.mode === "shanghai") return { kind: "number", value: Math.min(state.round, state.options.shanghaiRounds - 1) + 1 };
  if (state.mode === "halveIt" || state.mode === "bermuda") {
    const targets = roundTargetsFor(state.mode);
    return targets[Math.min(state.round, targets.length - 1)];
  }
  if (state.mode === "battleship") return { kind: "ships" };
  if (state.mode === "minigolf") {
    const fields = state.course[Math.min(state.hole, state.course.length - 1)].fields;
    const at = Math.min(player.ballAt, fields.length - 1);
    return { kind: "field", cell: fields[at], cup: at === fields.length - 1 };
  }
  if (state.mode === "vault") return { kind: "lock", index: Math.min(player.unlocked + 1, player.code.length), of: player.code.length };
  if (state.mode === "gotcha") return { kind: "left", value: state.options.gotchaTarget - player.score };
  return player.isKiller ? { kind: "others" } : { kind: "ownNumber", value: player.number };
}
