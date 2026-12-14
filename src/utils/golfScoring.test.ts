import { describe, expect, it } from "vitest";
import { golfOverPar, golfScoreTone } from "@/utils/golfScoring";

describe("golfScoreTone", () => {
  it("rates a hole against its par", () => {
    expect(golfScoreTone(1, 4, 6)).toBe("ace");
    expect(golfScoreTone(3, 4, 6)).toBe("birdie");
    expect(golfScoreTone(4, 4, 6)).toBe("par");
    expect(golfScoreTone(5, 4, 6)).toBe("bogey");
    expect(golfScoreTone(6, 4, 6)).toBe("worse");
  });
  it("a hole that was not finished is its own tone", () => {
    expect(golfScoreTone(7, 4, 6)).toBe("failed");
  });
  it("one stroke on a one-field hole is just par", () => {
    expect(golfScoreTone(1, 1, 6)).toBe("par");
  });
});

describe("golfOverPar", () => {
  it("adds up the strokes against the pars", () => {
    expect(golfOverPar([3, 5], [4, 4])).toBe(0);
    expect(golfOverPar([2], [4])).toBe(-2);
    expect(golfOverPar([], [])).toBe(0);
  });
});
