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

export type PartyMode = "clock" | "shanghai" | "halveIt" | "killer" | "battleship" | "bermuda" | "gotcha";
export const PARTY_MODES: PartyMode[] = ["battleship", "killer", "bermuda", "gotcha", "shanghai", "halveIt", "clock"];

export const DARTS_PER_TURN = 3;
export const SHANGHAI_ROUNDS = 7;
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

/** Battleship: every ship covers this many neighbouring numbers on the board. */
export const BATTLESHIP_FLEET: number[] = [4, 3, 2];

export const GOTCHA_TARGETS: number[] = [101, 201, 301, 501, 701, 1001];

export interface PartyOptions {
  /** Killer: lives per player. */
  lives: number;
  /** Killer: what counts as a hit on a number. "double" is the classic rule, "any" the easy one. */
  killerZone: "double" | "any";
  /** Gotcha: the score to reach exactly. */
  gotchaTarget: number;
  /** Gotcha: how the target score has to be reached. */
  gotchaOut: Exclude<OutRule, "master">;
}
export const DEFAULT_PARTY_OPTIONS: PartyOptions = { lives: 3, killerZone: "double", gotchaTarget: 301, gotchaOut: "double" };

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
  /** Battleship: the hidden fleet, every ship is the list of numbers it covers. */
  ships: number[][];
  /** The darts of the turn in progress (or of the last finished one, until the next turn begins). */
  turnDarts: PartyDart[];
}

/** What the last dart did, for the screen to say so. */
export type PartyEvent =
  | { kind: "miss" } // Battleship: nothing at sea there
  | { kind: "hit"; segment: number }
  | { kind: "sunk"; segment: number }
  | { kind: "water"; segment: number }
  | { kind: "again"; segment: number } // Battleship: that number was already shot at
  | { kind: "bust" } // Gotcha
  | { kind: "gotcha"; names: string[] }; // Gotcha: these players were sent back to zero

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
  /** Battleship: the numbers that were shot at, in order. */
  shots: number[];
  /** What the last dart did (Battleship, Gotcha). */
  lastEvent: PartyEvent | null;
}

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

/** The `length` numbers a ship covers when it starts at `start`: that number and its neighbours clockwise on the board. */
export function shipSegments(start: number, length: number): number[] {
  const first = SEGMENTS_CLOCKWISE.indexOf(start);
  return Array.from({ length }, (_, k) => SEGMENTS_CLOCKWISE[(first + k) % SEGMENTS_CLOCKWISE.length]);
}

/** A ship may be placed when none of its numbers is taken by another ship of the same fleet. */
export const canPlaceShip = (fleet: number[][], segments: number[]): boolean =>
  segments.every((s) => !fleet.some((ship) => ship.includes(s)));

/** A fleet with every ship of BATTLESHIP_FLEET on a random free place. */
export function randomFleet(random: () => number = Math.random): number[][] {
  const fleet: number[][] = [];
  for (const length of BATTLESHIP_FLEET) {
    for (let tries = 0; tries < 200; tries++) {
      const segments = shipSegments(SEGMENTS_CLOCKWISE[Math.floor(random() * SEGMENTS_CLOCKWISE.length)], length);
      if (canPlaceShip(fleet, segments)) { fleet.push(segments); break; }
    }
  }
  return fleet;
}

export interface PartySetup {
  /** Battleship: the fleet of every player; a player without one gets a random fleet (bots always do). */
  fleets?: (number[][] | undefined)[];
  /** Which players are bots. */
  botLevels?: (BotLevel | undefined)[];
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
      ships: mode === "battleship" ? (setup.fleets?.[i] ?? randomFleet(random)) : [],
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
    lastEvent: null,
  };
}

/** How many rounds a points game has; null for games that end when someone reaches the goal. */
export function totalRounds(mode: PartyMode): number | null {
  return mode === "shanghai" ? SHANGHAI_ROUNDS : mode === "halveIt" || mode === "bermuda" ? roundTargetsFor(mode).length : null;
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
export const isShipSunk = (ship: number[], shots: number[]): boolean => ship.every((s) => shots.includes(s));
/** Battleship: how many ships of a player are still afloat. */
export const shipsAfloat = (player: PartyPlayer, shots: number[]): number => player.ships.filter((ship) => !isShipSunk(ship, shots)).length;

/** What the public sees of one number on the board: open water, a shot into nothing, a hit, or a sunk ship. */
export type SeaCell = "water" | "miss" | "hit" | "sunk";
export function seaCell(state: PartyState, segment: number): SeaCell {
  if (!state.shots.includes(segment)) return "water";
  const ships = state.players.flatMap((p) => p.ships.filter((ship) => ship.includes(segment)));
  if (ships.length === 0) return "miss";
  return ships.every((ship) => isShipSunk(ship, state.shots)) ? "sunk" : "hit";
}

/** Ends the current turn: hands over to the next player still in the game and closes the round or the game. */
function endTurn(state: PartyState): void {
  const n = state.players.length;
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
  const rounds = totalRounds(state.mode);
  if (rounds !== null && state.round >= rounds) {
    state.finished = true;
    state.winners = highestScorers(state.players);
    return;
  }
  state.current = next;
  state.dartsThisTurn = 0;
}

/** Battleship: one dart. Every number that has a ship of anybody (the shooter's own too) is hit at once. */
function shootAt(state: PartyState, dart: PartyDart): void {
  const segment = dart.number >= 1 && dart.number <= 20 ? dart.number : 0;
  if (segment === 0) { state.lastEvent = { kind: "miss" }; return; }
  if (state.shots.includes(segment)) { state.lastEvent = { kind: "again", segment }; return; }
  const aliveBefore = state.players.map((p, i) => (p.out ? -1 : i)).filter((i) => i >= 0);
  state.shots = [...state.shots, segment];
  const covering = state.players.flatMap((p) => p.ships.filter((ship) => ship.includes(segment)));
  state.lastEvent = covering.length === 0 ? { kind: "water", segment }
    : covering.some((ship) => isShipSunk(ship, state.shots)) ? { kind: "sunk", segment }
    : { kind: "hit", segment };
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
export function applyPartyDart(previous: PartyState, baseValue: number, multiplier: number): PartyState {
  if (previous.finished) return previous;
  const state: PartyState = { ...previous, players: previous.players.map((p) => ({ ...p, turnDarts: [...p.turnDarts] })), lastTurnHalved: false, lastEvent: null };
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
  } else if (state.mode === "battleship") {
    shootAt(state, dart);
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

  if (state.dartsThisTurn >= DARTS_PER_TURN) endTurn(state);
  return state;
}

/** Ends the turn early, counting the darts not thrown as misses (the "next player" button). */
export function passPartyTurn(previous: PartyState): PartyState {
  let state = previous;
  const thrower = previous.current;
  const round = previous.round;
  for (let i = previous.dartsThisTurn; i < DARTS_PER_TURN; i++) {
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
  | { kind: "left"; value: number };

export function currentPartyTarget(state: PartyState): PartyTarget {
  const player = state.players[state.current];
  if (state.mode === "clock") {
    const target = CLOCK_TARGETS[Math.min(player.progress, CLOCK_TARGETS.length - 1)];
    return target === 25 ? { kind: "bull" } : { kind: "number", value: target };
  }
  if (state.mode === "shanghai") return { kind: "number", value: Math.min(state.round, SHANGHAI_ROUNDS - 1) + 1 };
  if (state.mode === "halveIt" || state.mode === "bermuda") {
    const targets = roundTargetsFor(state.mode);
    return targets[Math.min(state.round, targets.length - 1)];
  }
  if (state.mode === "battleship") return { kind: "ships" };
  if (state.mode === "gotcha") return { kind: "left", value: state.options.gotchaTarget - player.score };
  return player.isKiller ? { kind: "others" } : { kind: "ownNumber", value: player.number };
}
