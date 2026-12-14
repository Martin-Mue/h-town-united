/**
 * Party games played online: every player sits at their own device, so the secrets of a game (the fleets of
 * Battleship, the codes of Vault Cracker) must never travel to the other devices. The shared state only holds
 * placeholders for them; each device keeps its own secrets (the database hands them out to the owner only) and
 * puts them back into the state just for the moment it calculates its own dart.
 *
 *   shared state --unmaskSeat(own secret)--> calculate the dart --maskPartyState--> shared state
 *
 * What a shot at a hidden fleet hit is asked from the server (online_room_probe_shot), which reveals only what the
 * shot makes public anyway. See ShotOracle / NeedShotReport in partyGames.ts.
 */

import { mulberry32 } from "@/utils/bracketSeeding";
import {
  NeedShotReport, applyPartyDart, hiddenShip, isHiddenShip, isShipSunk, randomFleet, randomVaultCode,
  type PartyMode, type PartyOptions, type PartyState, type ShotOracle, type ShotReport,
} from "@/utils/partyGames";

/** What one seat keeps to itself. */
export interface PartySecret {
  /** Battleship: the fleet. */
  ships?: string[][];
  /** Vault Cracker: the secret number of every lock. */
  code?: number[];
}

/** Games that have secrets and so need a "get ready" step before the first dart. */
export const partyNeedsSecrets = (mode: PartyMode): boolean => mode === "battleship" || mode === "vault";

/** A fresh secret for one seat (random fleet / random code), or null for games without secrets. */
export function createPartySecret(mode: PartyMode, options: PartyOptions, random: () => number = Math.random): PartySecret | null {
  if (mode === "battleship") return { ships: randomFleet(options.battleship, random) };
  if (mode === "vault") return { code: randomVaultCode(options.vault.locks, random) };
  return null;
}

/** Strips every secret from a state before it is shared: unsunk ships become placeholders, vault codes become zeros. */
export function maskPartyState(state: PartyState): PartyState {
  if (!state.fogged) return state;
  return {
    ...state,
    players: state.players.map((p) => ({
      ...p,
      ships: p.ships.map((ship) => (isHiddenShip(ship) || isShipSunk(ship, state.shots) ? ship : hiddenShip(ship.length))),
      // Opened locks are public (the number is on show); the ones still shut stay secret.
      code: p.code.map((c, i) => (i < p.unlocked ? c : 0)),
    })),
  };
}

/** Puts a seat's own secret back into the state (for calculating that seat's dart, or for showing the own fleet). */
export function unmaskSeat(state: PartyState, seat: number, secret: PartySecret | undefined): PartyState {
  if (!state.fogged || !secret) return state;
  return {
    ...state,
    players: state.players.map((p, i) => (i !== seat ? p : {
      ...p,
      ships: secret.ships ?? p.ships,
      code: secret.code ?? p.code,
    })),
  };
}

/** After the game: every seat's secret is public, show them all. */
export function revealAllSeats(state: PartyState, secrets: Record<number, PartySecret | undefined>): PartyState {
  return Object.entries(secrets).reduce((s, [seat, secret]) => unmaskSeat(s, Number(seat), secret), state);
}

export type ShotReportFetcher = (cell: string, shotsBefore: string[]) => Promise<ShotReport>;

const MAX_REPORT_ROUNDS = 8;

/**
 * Applies one dart to a fogged state, asking the server for the report of every shot the dart fires (a bull salvo
 * fires up to three). The state has to hold the thrower's own secret (see unmaskSeat). `seed` makes the random
 * choices of a bull salvo the same on every attempt.
 */
export async function applyPartyDartOnline(
  state: PartyState, baseValue: number, multiplier: number, fetchReport: ShotReportFetcher, seed: number,
): Promise<PartyState> {
  const reports = new Map<string, ShotReport>();
  const key = (cell: string, shotsBefore: string[]) => `${cell}|${shotsBefore.length}`;
  const oracle: ShotOracle = (cell, shotsBefore) => reports.get(key(cell, shotsBefore));
  for (let round = 0; round < MAX_REPORT_ROUNDS; round++) {
    try {
      return applyPartyDart(state, baseValue, multiplier, mulberry32(seed), oracle);
    } catch (e) {
      if (!(e instanceof NeedShotReport)) throw e;
      reports.set(key(e.cell, e.shotsBefore), await fetchReport(e.cell, e.shotsBefore));
    }
  }
  throw new Error("Too many shot reports needed");
}

/** One dart (or visit) this device sent: the room version it produced and the shared state from before it. */
export interface OnlineUndoEntry { version: number; before: PartyState }

/**
 * The state this device may go back to, or null. Taking a dart back is a new version that carries the earlier state
 * (versions only ever go up), so it needs: nobody has moved since, it is still the thrower's own turn, and it is no
 * bot's turn. A Battleship shot is never taken back: the shooter already heard from the server what it hit, and
 * undoing it would let them probe a field for free.
 */
export function onlineUndoTarget(stack: OnlineUndoEntry[], roomVersion: number, state: PartyState, mySeats: number[]): PartyState | null {
  const top = stack[stack.length - 1];
  if (!top || top.version !== roomVersion || state.finished) return null;
  if (!mySeats.includes(state.current) || state.players[state.current].botLevel) return null;
  if (top.before.current !== state.current || top.before.round !== state.round || top.before.finished) return null;
  if (state.mode === "battleship" && top.before.shots.length !== state.shots.length) return null;
  return top.before;
}

/** The undo stack after a dart was taken back: the undone entry goes, and the one below now ends at the new version. */
export function undoStackAfterUndo(stack: OnlineUndoEntry[], newVersion: number): OnlineUndoEntry[] {
  const rest = stack.slice(0, -1);
  const below = rest[rest.length - 1];
  return below ? [...rest.slice(0, -1), { ...below, version: newVersion }] : rest;
}
