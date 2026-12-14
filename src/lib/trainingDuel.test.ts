import { describe, it, expect } from "vitest";
import { allFinished, trainingStandings } from "./trainingDuel";

const players = [{ seat: 0, name: "A" }, { seat: 1, name: "B" }, { seat: 2, name: "C" }];
const row = (seat: number, finished: boolean, value: number | null, higherIsBetter: boolean, darts = 30) =>
  ({ seat, finished, data: { darts, value, higherIsBetter, label: "x" } });

describe("training duel standings", () => {
  it("ranks a drill where fewer is better (darts to finish)", () => {
    const s = trainingStandings(players, [row(0, true, 42, false), row(1, true, 30, false), row(2, true, 55, false)]);
    expect(s.map((x) => [x.name, x.rank])).toEqual([["B", 1], ["A", 2], ["C", 3]]);
    expect(allFinished(s)).toBe(true);
  });
  it("ranks a drill where more is better (points)", () => {
    const s = trainingStandings(players, [row(0, true, 100, true), row(1, true, 140, true), row(2, true, 90, true)]);
    expect(s.map((x) => x.name)).toEqual(["B", "A", "C"]);
  });
  it("equal results share a rank", () => {
    const s = trainingStandings(players, [row(0, true, 50, true), row(1, true, 50, true), row(2, true, 10, true)]);
    expect(s.map((x) => x.rank)).toEqual([1, 1, 3]);
  });
  it("players still throwing come last and have no rank yet", () => {
    const s = trainingStandings(players, [row(0, false, 20, true, 9), row(1, true, 70, true)]);
    expect(s.map((x) => [x.name, x.rank, x.finished])).toEqual([["B", 1, true], ["A", null, false], ["C", null, false]]);
    expect(allFinished(s)).toBe(false);
  });
  it("a finished run without a comparable result is listed but not ranked", () => {
    const s = trainingStandings(players, [row(0, true, null, false), row(1, true, 12, false), row(2, true, 15, false)]);
    expect(s.map((x) => [x.name, x.rank])).toEqual([["B", 1], ["C", 2], ["A", null]]);
  });
  it("copes with players that have not reported anything", () => {
    const s = trainingStandings(players, []);
    expect(s.every((x) => !x.finished && x.progress === null)).toBe(true);
  });
});
