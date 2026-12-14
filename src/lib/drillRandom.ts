import { mulberry32 } from "@/utils/bracketSeeding";

/**
 * Random targets of a training drill (Random Finish, Random Score). In a duel room the host's room carries a seed and
 * every device derives the targets from it, so everybody gets the same ones. Target number `drawIndex` of a run always
 * comes from the same stream, whatever the player did in between (a failed attempt and a hit both draw the next one),
 * which keeps the devices in step without sending anything.
 */
export function drillDrawRandom(seed: number | null | undefined, drawIndex: number): () => number {
  if (seed === null || seed === undefined) return Math.random;
  return mulberry32((seed ^ Math.imul(drawIndex + 1, 0x9e3779b1)) >>> 0);
}

/** A seed for a new duel room. */
export const newDuelSeed = (random: () => number = Math.random): number => Math.floor(random() * 2 ** 31);

/** The seed a duel room carries in its config (null for rooms without one: every device then rolls its own). */
export function duelSeedOf(config: unknown): number | null {
  const seed = (config as { seed?: unknown } | null | undefined)?.seed;
  return typeof seed === "number" && Number.isFinite(seed) ? seed : null;
}
