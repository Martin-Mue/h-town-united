import { describe, expect, it } from "vitest";
import { drillDrawRandom, duelSeedOf, newDuelSeed } from "@/lib/drillRandom";

const draw = (seed: number | null, index: number) => Array.from({ length: 3 }, ((rand) => () => rand())(drillDrawRandom(seed, index)));

describe("drillDrawRandom", () => {
  it("gives every device the same targets for the same seed and draw", () => {
    expect(draw(42, 0)).toEqual(draw(42, 0));
    expect(draw(42, 5)).toEqual(draw(42, 5));
  });
  it("differs between draws and between seeds", () => {
    expect(draw(42, 0)).not.toEqual(draw(42, 1));
    expect(draw(42, 0)).not.toEqual(draw(43, 0));
  });
  it("without a seed it is plain Math.random", () => {
    expect(drillDrawRandom(null, 3)).toBe(Math.random);
    expect(drillDrawRandom(undefined, 0)).toBe(Math.random);
  });
});

describe("duel seed", () => {
  it("reads the seed of a room config and ignores anything else", () => {
    expect(duelSeedOf({ seed: 7 })).toBe(7);
    expect(duelSeedOf({ seed: "x" })).toBeNull();
    expect(duelSeedOf({})).toBeNull();
    expect(duelSeedOf(undefined)).toBeNull();
  });
  it("makes whole, non-negative seeds", () => {
    const seed = newDuelSeed(() => 0.5);
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
  });
});
