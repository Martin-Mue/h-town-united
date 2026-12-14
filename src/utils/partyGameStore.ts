/**
 * A party game played at one table lives in the page's memory, so leaving the page (another tab of the app, a
 * reload, the phone dropping the browser tab in the background) would lose it. The running game is therefore
 * kept in localStorage, per user, and picked up again when the page opens. Secret fleets stay on this device only.
 */

import type { PartyState } from "@/utils/partyGames";

export interface StoredPartyGame { game: PartyState; history: PartyState[]; gameKey: string; savedAt: number }

const KEY_PREFIX = "party-local-game:";
/** A game older than this is not offered again. */
export const STORED_GAME_MAX_AGE_MS = 12 * 60 * 60 * 1000;
/** Undo steps kept in the store (each is a copy of the state). */
export const STORED_HISTORY_STEPS = 40;

const keyFor = (userId: string | undefined): string => `${KEY_PREFIX}${userId ?? "anon"}`;

export function savePartyGame(userId: string | undefined, game: PartyState, history: PartyState[], gameKey: string, now: number = Date.now()): void {
  try {
    const value: StoredPartyGame = { game, history: history.slice(-STORED_HISTORY_STEPS), gameKey, savedAt: now };
    window.localStorage.setItem(keyFor(userId), JSON.stringify(value));
  } catch { /* storage full or blocked: the game just is not kept */ }
}

export function loadPartyGame(userId: string | undefined, now: number = Date.now()): StoredPartyGame | null {
  try {
    const raw = window.localStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredPartyGame>;
    if (!value.game || !Array.isArray(value.game.players) || typeof value.savedAt !== "number" || now - value.savedAt > STORED_GAME_MAX_AGE_MS) return null;
    return { game: value.game, history: Array.isArray(value.history) ? value.history : [], gameKey: value.gameKey ?? "party", savedAt: value.savedAt };
  } catch { return null; }
}

export function clearPartyGame(userId: string | undefined): void {
  try { window.localStorage.removeItem(keyFor(userId)); } catch { /* nothing to clear */ }
}
