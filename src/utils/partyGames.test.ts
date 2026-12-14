import { describe, it, expect } from "vitest";
import {
  allCells, applyPartyDart, golfTotal, canPlaceShip, cellLabel, createPartyGame, currentPartyTarget, drawKillerNumbers, fleetLengths, passPartyTurn, randomFleet, seaCell, shipCells, shipsAfloat, toPartyDart, totalRounds, turnLimit, BATTLESHIP_PRESETS,
  CLOCK_TARGETS, DEFAULT_PARTY_OPTIONS, HALVE_IT_START, HALVE_IT_TARGETS, friendlyFireOn, type BattleshipOptions, type PartyState,
} from "./partyGames";

/** Throws a list of [number, multiplier] darts one after the other. */
const play = (state: PartyState, darts: [number, number][]): PartyState => darts.reduce((s, [n, m]) => applyPartyDart(s, n, m), state);
const miss: [number, number] = [0, 1];
const fixedNumbers = () => 0.999; // leaves the pool in order: player i gets number i + 1

describe("toPartyDart", () => {
  it("reads the bullseye as a double bull and keeps singles, doubles and trebles", () => {
    expect(toPartyDart(50, 1)).toEqual({ number: 25, multiplier: 2, points: 50 });
    expect(toPartyDart(25, 1)).toEqual({ number: 25, multiplier: 1, points: 25 });
    expect(toPartyDart(20, 3)).toEqual({ number: 20, multiplier: 3, points: 60 });
    expect(toPartyDart(0, 1)).toEqual({ number: 0, multiplier: 1, points: 0 });
  });
});

describe("turns", () => {
  it("passes to the next player after three darts and does not change the earlier state", () => {
    const start = createPartyGame("clock", ["A", "B"]);
    const after = play(start, [miss, miss, miss]);
    expect(after.current).toBe(1);
    expect(after.dartsThisTurn).toBe(0);
    expect(start.current).toBe(0);
    expect(start.players[0].turnDarts).toEqual([]);
  });

  it("the next-player button fills the turn with misses", () => {
    const after = passPartyTurn(applyPartyDart(createPartyGame("clock", ["A", "B"]), 1, 1));
    expect(after.current).toBe(1);
    expect(after.players[0].turnDarts.length).toBe(3);
    expect(after.players[0].progress).toBe(1);
  });
});

describe("Around the Clock", () => {
  it("only the number that is due counts, whatever the ring", () => {
    const s = play(createPartyGame("clock", ["A", "B"]), [[1, 3], [3, 1], [2, 2]]);
    expect(s.players[0].progress).toBe(2);
  });

  it("is won by the first player through 1 to 20 and the bull", () => {
    let s = createPartyGame("clock", ["A"]);
    for (const target of CLOCK_TARGETS) s = applyPartyDart(s, target, 1);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0]);
  });

  it("shows the bull as the last target", () => {
    let s = createPartyGame("clock", ["A"]);
    for (const target of CLOCK_TARGETS.slice(0, 20)) s = applyPartyDart(s, target, 1);
    expect(currentPartyTarget(s)).toEqual({ kind: "bull" });
  });
});

describe("Shanghai", () => {
  it("scores only the number of the round and moves on one number per round", () => {
    let s = play(createPartyGame("shanghai", ["A", "B"]), [[1, 3], [20, 3], miss]);
    expect(s.players[0].score).toBe(3);
    s = play(s, [miss, miss, miss]);
    expect(s.round).toBe(1);
    expect(currentPartyTarget(s)).toEqual({ kind: "number", value: 2 });
  });

  it("is won at once by single, double and treble of the number in one turn", () => {
    const s = play(createPartyGame("shanghai", ["A", "B"]), [[1, 2], [1, 1], [1, 3]]);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0]);
    expect(s.wonByShanghai).toBe(true);
  });

  it("plays 1 to 20 by default", () => {
    expect(totalRounds("shanghai")).toBe(20);
    expect(createPartyGame("shanghai", ["A", "B"]).options.shanghaiRounds).toBe(20);
  });

  it("ends after the chosen rounds (the short game has seven) with the highest score, shared when level", () => {
    let s = createPartyGame("shanghai", ["A", "B"], { ...DEFAULT_PARTY_OPTIONS, shanghaiRounds: 7 });
    for (let round = 1; round <= 7; round++) s = play(s, [[round, 1], miss, miss, [round, 1], miss, miss]);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0, 1]);
    expect(s.players[0].score).toBe(28);
  });
});

describe("Halve-It", () => {
  it("adds hits on the target and halves the score (rounded up) after a turn without one", () => {
    let s = play(createPartyGame("halveIt", ["A", "B"]), [[20, 3], [5, 1], miss]);
    expect(s.players[0].score).toBe(HALVE_IT_START + 60);
    s = play(s, [miss, [19, 1], miss]);
    expect(s.players[1].score).toBe(HALVE_IT_START / 2);
    expect(s.lastTurnHalved).toBe(true);
  });

  it("counts any double in the doubles round, the bullseye included", () => {
    let s = createPartyGame("halveIt", ["A"]);
    s = play(s, [[20, 1], miss, miss]); // round 1: 20
    expect(currentPartyTarget(s)).toEqual({ kind: "double" });
    s = play(s, [[7, 2], [50, 1], [7, 1]]);
    expect(s.players[0].score).toBe(HALVE_IT_START + 20 + 14 + 50);
  });

  it("ends after the last target", () => {
    let s = createPartyGame("halveIt", ["A", "B"]);
    for (let round = 0; round < HALVE_IT_TARGETS.length; round++) s = play(s, [miss, miss, miss, miss, miss, miss]);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0, 1]);
  });
});

describe("Killer", () => {
  const start = () => createPartyGame("killer", ["A", "B", "C"], { ...DEFAULT_PARTY_OPTIONS, lives: 2, killerZone: "double" }, fixedNumbers);

  it("gives every player a different number", () => {
    const numbers = drawKillerNumbers(8);
    expect(new Set(numbers).size).toBe(8);
    expect(start().players.map((p) => p.number)).toEqual([1, 2, 3]);
  });

  it("makes a killer of whoever hits the double of their own number, and only the double counts", () => {
    let s = play(start(), [[1, 1], [1, 3], miss]);
    expect(s.players[0].isKiller).toBe(false);
    s = play(s, [[2, 2], miss, miss]);
    expect(s.players[1].isKiller).toBe(true);
  });

  it("does not let a player who is not a killer take lives", () => {
    const s = play(start(), [[2, 2], [3, 2], miss]);
    expect(s.players.map((p) => p.lives)).toEqual([2, 2, 2]);
  });

  it("a killer takes lives, knocks players out and wins as the last one standing", () => {
    let s = play(start(), [[1, 2], [2, 2], [2, 2]]);
    expect(s.players[1].out).toBe(true);
    expect(s.current).toBe(2); // B is skipped
    s = play(s, [miss, miss, miss]);
    expect(s.current).toBe(0);
    s = play(s, [[3, 2], [3, 2]]);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0]);
  });

  it("a killer who hits their own double loses a life", () => {
    const s = play(start(), [[1, 2], [1, 2], miss]);
    expect(s.players[0].lives).toBe(1);
  });

  it("with the easy rule any hit on the number counts", () => {
    const s = play(createPartyGame("killer", ["A", "B"], { ...DEFAULT_PARTY_OPTIONS, lives: 3, killerZone: "any" }, fixedNumbers), [[1, 1], [2, 3], miss]);
    expect(s.players[0].isKiller).toBe(true);
    expect(s.players[1].lives).toBe(2);
  });

  it("shows the own number first and the others once a killer", () => {
    expect(currentPartyTarget(start())).toEqual({ kind: "ownNumber", value: 1 });
    expect(currentPartyTarget(applyPartyDart(start(), 1, 2))).toEqual({ kind: "others" });
  });
});

describe("Battleship", () => {
  const classic = DEFAULT_PARTY_OPTIONS;
  const rings = { ...DEFAULT_PARTY_OPTIONS, battleship: BATTLESHIP_PRESETS.rings };
  // A has the ship 20-1-18 and 4-13, B has 6-10-15.
  const fleets = [[["20", "1", "18"], ["4", "13"]], [["6", "10", "15"]]];
  const start = (options = classic, f: string[][][] = fleets) => createPartyGame("battleship", ["A", "B"], options, Math.random, { fleets: f });

  it("a ship covers neighbouring numbers of the board, clockwise, in the chosen ring or across the rings", () => {
    expect(shipCells("numbers", 20, "S", 3)).toEqual(["20", "1", "18"]);
    expect(shipCells("numbers", 5, "S", 3)).toEqual(["5", "20", "1"]);
    expect(shipCells("rings", 20, "T", 3)).toEqual(["20T", "1T", "18T"]);
    expect(shipCells("rings", 20, "T", 3, "across")).toEqual(["20T", "20S", "20D"]);
    expect(shipCells("rings", 20, "S", 2, "across")).toEqual(["20S", "20D"]);
    expect(shipCells("rings", 20, "D", 2, "across")).toBeNull();
    expect(canPlaceShip([["20", "1"]], shipCells("numbers", 18, "S", 2))).toBe(true);
    expect(canPlaceShip([["20", "1"]], shipCells("numbers", 5, "S", 3))).toBe(false);
  });

  it("names fields like the board does", () => {
    expect([cellLabel("20"), cellLabel("20S"), cellLabel("20T"), cellLabel("7D")]).toEqual(["20", "20", "T20", "D7"]);
    expect(allCells("numbers")).toHaveLength(20);
    expect(allCells("rings")).toHaveLength(60);
  });

  it("a random fleet has every ship of the fleet on free fields, whatever the variant", () => {
    for (const preset of Object.values(BATTLESHIP_PRESETS)) {
      for (let i = 0; i < 40; i++) {
        const fleet = randomFleet(preset);
        expect(fleet.map((ship) => ship.length)).toEqual(fleetLengths(preset));
        expect(new Set(fleet.flat()).size).toBe(fleetLengths(preset).reduce((x, y) => x + y, 0));
      }
    }
  });

  it("reports water, a hit and a sunk ship, and a number can be shot at only once", () => {
    let s = applyPartyDart(start({ ...classic, battleship: { ...BATTLESHIP_PRESETS.classic, friendlyFire: true } }), 3, 1);
    expect(s.lastEvent).toEqual({ kind: "water", cell: "3" });
    s = applyPartyDart(s, 6, 3); // on the numbers grid the ring does not matter
    expect(s.lastEvent).toEqual({ kind: "hit", cell: "6" });
    expect(seaCell(s, "6")).toBe("hit");
    s = applyPartyDart(s, 6, 1);
    expect(s.lastEvent).toEqual({ kind: "again", cell: "6" });
    expect(s.shots).toEqual(["3", "6"]);
    s = play(s, [[10, 1]]);
    expect(s.players[1].out).toBe(false);
    s = play(s, [[15, 2]]);
    expect(s.players[1].out).toBe(true);
  });

  it("a ship goes down when all its fields were hit, and the last player with a ship wins", () => {
    const s = play(start(), [[6, 1], [10, 1], [15, 1]]);
    expect(s.lastEvent).toEqual({ kind: "sunk", cell: "15" });
    expect(seaCell(s, "10")).toBe("sunk");
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0]);
  });

  it("with friendly fire on, hits on the own ship count against the shooter", () => {
    const hot = { ...classic, battleship: { ...BATTLESHIP_PRESETS.classic, friendlyFire: true } };
    let s = play(start(hot), [[4, 1], [13, 1], miss]);
    expect(shipsAfloat(s.players[0], s.shots)).toBe(1);
    expect(s.current).toBe(1);
    s = play(s, [[20, 1], [1, 1], [18, 1]]);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([1]);
  });

  it("when the last ships of everybody sink with one dart nobody wins alone", () => {
    const s = applyPartyDart(start(classic, [[["20"]], [["20"]]]), 20, 1);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0, 1]);
  });

  it("with rings only the exact ring hits, and a hint says a ship hides in another ring of that number", () => {
    const ringFleets = [[["20T", "1T"]], [["5D", "12S"]]];
    const hot = { ...rings, battleship: { ...BATTLESHIP_PRESETS.rings, friendlyFire: true } };
    let s = applyPartyDart(start(hot, ringFleets), 20, 1); // single 20: the ship lies in the treble (own ship, friendly fire on)
    expect(s.lastEvent).toEqual({ kind: "near", cell: "20S" });
    expect(s.hotNumbers).toEqual([20]);
    expect(seaCell(s, "20S")).toBe("miss");
    s = applyPartyDart(s, 20, 3);
    expect(s.lastEvent).toEqual({ kind: "hit", cell: "20T" });
    s = applyPartyDart(s, 5, 2);
    expect(s.lastEvent).toEqual({ kind: "hit", cell: "5D" });
    const quiet = start({ ...rings, battleship: { ...BATTLESHIP_PRESETS.rings, hints: false } }, ringFleets);
    expect(applyPartyDart(quiet, 20, 1).lastEvent).toEqual({ kind: "water", cell: "20S" });
  });

  it("a hit wins extra darts up to the limit, a sunk ship more when set so", () => {
    const set = (extraDarts: "off" | "hit" | "hitSunk") => start({ ...classic, battleship: { ...BATTLESHIP_PRESETS.classic, extraDarts } });
    expect(turnLimit(applyPartyDart(set("off"), 6, 1))).toBe(3);
    let s = applyPartyDart(set("hit"), 6, 1);
    expect(turnLimit(s)).toBe(4);
    s = play(s, [miss, miss]);
    expect(s.current).toBe(0); // still A's turn: the fourth dart is to come
    s = applyPartyDart(s, 0, 1);
    expect(s.current).toBe(1);
    expect(turnLimit(s)).toBe(3);
    s = play(set("hitSunk"), [[6, 1], [10, 1], [15, 1]]);
    expect(s.finished).toBe(true);
    let t = start({ ...classic, battleship: { ...BATTLESHIP_PRESETS.classic, extraDarts: "hitSunk" } }, [[["4", "13"]], [["6"], ["10"], ["15"]]]);
    t = applyPartyDart(t, 6, 1); // sunk at once: two extra darts
    expect(turnLimit(t)).toBe(5);
  });

  it("the variants: classic and rings keep own ships safe, pro hits them; an old game without the setting counts as on", () => {
    expect([BATTLESHIP_PRESETS.classic, BATTLESHIP_PRESETS.rings, BATTLESHIP_PRESETS.pro].map(friendlyFireOn)).toEqual([false, false, true]);
    const { friendlyFire: _legacy, ...old } = BATTLESHIP_PRESETS.classic;
    expect(friendlyFireOn(old as BattleshipOptions)).toBe(true);
  });

  describe("friendly fire off: a field with only the own ship in it", () => {
    it("is not a shot: nothing is hit, the field stays open and everybody learns that a ship of the shooter lies there", () => {
      let s = applyPartyDart(start(), 4, 1); // A's own patrol boat 4-13
      expect(s.lastEvent).toEqual({ kind: "own", cell: "4" });
      expect(s.shots).toEqual([]);
      expect(seaCell(s, "4")).toBe("water");
      expect(s.exposed).toEqual(["4"]);
      expect(shipsAfloat(s.players[0], s.shots)).toBe(2);
      expect(s.dartsThisTurn).toBe(1);
      expect(s.shotLog).toEqual([{ by: 0, cell: "4", result: "own", hits: [{ seat: 0, sunk: false, length: 0 }] }]);
      expect(s.stats?.[0]).toEqual({ shots: 0, hits: 0, sunk: 0, own: 1 });
      expect(turnLimit(s)).toBe(3);
      // The opponent can now shoot it, and it is a normal hit for A's ship.
      s = play(s, [miss, miss]);
      expect(s.current).toBe(1);
      s = applyPartyDart(s, 4, 1);
      expect(s.lastEvent).toEqual({ kind: "hit", cell: "4" });
      expect(s.shotLog?.[1]).toMatchObject({ by: 1, result: "hit", hits: [{ seat: 0, sunk: false, length: 0 }] });
    });

    it("the shooter can never sink their own ship, only the others can", () => {
      let s = play(start(), [[4, 1], [13, 1], [13, 3]]);
      expect(s.shots).toEqual([]);
      expect(shipsAfloat(s.players[0], s.shots)).toBe(2);
      s = play(s, [[4, 1], [13, 1], miss]);
      expect(s.players[0].out).toBe(false);
      expect(s.shots).toEqual(["4", "13"]);
      expect(s.shotLog?.at(-2)).toMatchObject({ by: 1, cell: "4", result: "hit" });
      expect(s.shotLog?.at(-1)).toMatchObject({ by: 1, cell: "13", result: "sunk", hits: [{ seat: 0, sunk: true, length: 2 }] });
      expect(s.stats?.[1]).toEqual({ shots: 2, hits: 2, sunk: 1, own: 0 });
    });

    it("gives no extra dart and no hot hint for the own ship", () => {
      const o = { ...rings, battleship: { ...BATTLESHIP_PRESETS.rings, friendlyFire: false } };
      const s = applyPartyDart(start(o, [[["20T", "1T"]], [["5D", "12S"]]]), 20, 1); // A shoots 20S, only A's own ship is in 20T
      expect(s.lastEvent).toEqual({ kind: "water", cell: "20S" });
      expect(s.hotNumbers).toEqual([]);
      expect(turnLimit(applyPartyDart(s, 20, 3))).toBe(3); // 20T is own: no shot, no bonus
    });
  });

  describe("ships of different players on the same field", () => {
    // A and B both hide a ship on 6 (A: 6-10, B: 6-15); C has 2.
    const overlap = [[["6", "10"]], [["6", "15"]], [["2"]]];
    const three = (battleship: BattleshipOptions) => createPartyGame("battleship", ["A", "B", "C"], { ...classic, battleship }, Math.random, { fleets: overlap });

    it("one dart hits all of them, and says whose they are", () => {
      for (const friendlyFire of [true, false]) {
        const s = applyPartyDart(three({ ...BATTLESHIP_PRESETS.classic, friendlyFire }), 6, 1);
        expect(s.lastEvent).toEqual({ kind: "hit", cell: "6" });
        expect(s.shotLog?.[0].hits).toEqual([{ seat: 0, sunk: false, length: 0 }, { seat: 1, sunk: false, length: 0 }]);
        expect(s.exposed).toEqual([]);
        expect(s.stats?.[0]).toMatchObject({ shots: 1, hits: 1, sunk: 0 });
      }
    });

    it("with friendly fire off the shooter's own ship still goes down with the foreign one, but is never the only target", () => {
      let s = play(three(BATTLESHIP_PRESETS.classic), [[6, 1], [10, 1], miss]); // A: 6 hits A and B; 10 is A's only
      expect(s.shots).toEqual(["6"]); // 10 was own-only: no shot
      expect(s.exposed).toEqual(["10"]);
      s = play(s, [[15, 1], miss, miss]); // B sinks nothing of its own... 15 is B's only: own
      expect(s.exposed).toEqual(["10", "15"]);
      s = play(s, [[10, 1], [15, 1], miss]); // C sinks A's 6-10 and B's 6-15
      expect(s.players[0].out).toBe(true);
      expect(s.players[1].out).toBe(true);
      expect(s.finished).toBe(true);
      expect(s.winners).toEqual([2]);
      expect(s.shotLog?.filter((e) => e.result === "sunk").map((e) => e.hits.length)).toEqual([1, 1]);
    });

    it("a dart that sinks ships of two players at once sinks both and credits the shooter with both", () => {
      const s = applyPartyDart(createPartyGame("battleship", ["A", "B", "C"], classic, Math.random, { fleets: [[["3"]], [["3"]], [["9"]]] }), 3, 1);
      // A shot at 3 where A's and B's ships lie: B's goes down, A's own does not count on its own but shares the field.
      expect(s.lastEvent).toEqual({ kind: "sunk", cell: "3" });
      expect(s.shotLog?.[0].hits).toEqual([{ seat: 0, sunk: true, length: 1 }, { seat: 1, sunk: true, length: 1 }]);
      expect(s.stats?.[0].sunk).toBe(1);
      expect(s.players.map((p) => p.out)).toEqual([true, true, false]);
      expect(s.winners).toEqual([2]);
    });
  });

  it("the shot log keeps the latest shots only, newest last", () => {
    let s = start();
    for (let i = 0; i < 20; i++) s = applyPartyDart(s, 0, 1);
    expect(s.shotLog).toEqual([]);
    const cells = allCells("numbers").filter((c) => !["20", "1", "18", "4", "13", "6", "10", "15"].includes(c));
    for (const c of cells) s = applyPartyDart(s, Number(c), 1);
    expect(s.shotLog?.length).toBe(cells.length);
    expect(s.shotLog?.at(-1)?.cell).toBe(cells.at(-1));
  });

  it("the bull fires a salvo at random fields when switched on, never at the shooter's own", () => {
    const salvo = { ...classic, battleship: { ...BATTLESHIP_PRESETS.classic, bullSalvo: true } };
    const s = applyPartyDart(start(salvo), 50, 1, () => 0);
    expect(s.shots).toHaveLength(3);
    for (const own of ["20", "1", "18", "4", "13"]) expect(s.shots).not.toContain(own);
    expect(s.lastEvent).toMatchObject({ kind: "salvo", shots: 3 });
    expect(applyPartyDart(start(), 50, 1).lastEvent).toEqual({ kind: "miss" });
  });
});

describe("Bermuda", () => {
  it("has 13 rounds from the 12 to the bullseye and starts on 0", () => {
    const s = createPartyGame("bermuda", ["A", "B"]);
    expect(totalRounds("bermuda")).toBe(13);
    expect(s.players[0].score).toBe(0);
    expect(currentPartyTarget(s)).toEqual({ kind: "number", value: 12 });
  });

  it("adds hits, halves a round without a hit and tells outer bull from bullseye", () => {
    let s = play(createPartyGame("bermuda", ["A", "B"]), [[12, 3], [12, 1], miss]); // 36 + 12
    expect(s.players[0].score).toBe(48);
    s = play(s, [miss, miss, miss]); // B hits nothing: 0 stays 0
    s = play(s, [[13, 1], miss, miss]);
    expect(s.players[0].score).toBe(61);
    s = play(s, [miss, miss, miss]);
    s = play(s, [miss, miss, miss]); // A in round 3 (14): halved
    expect(s.players[0].score).toBe(31);
    const outer = createPartyGame("bermuda", ["A"]);
    outer.round = 11;
    expect(applyPartyDart(outer, 25, 1).players[0].score).toBe(25);
    expect(applyPartyDart(outer, 50, 1).players[0].score).toBe(0);
    outer.round = 12;
    expect(applyPartyDart(outer, 50, 1).players[0].score).toBe(50);
    expect(applyPartyDart(outer, 25, 1).players[0].score).toBe(0);
  });
});

describe("Gotcha", () => {
  const options = { ...DEFAULT_PARTY_OPTIONS, gotchaTarget: 101, gotchaOut: "double" as const };
  const start = () => createPartyGame("gotcha", ["A", "B"], options);

  it("counts up and sends a player back to 0 who is hit exactly", () => {
    let s = play(start(), [[20, 1], miss, miss]); // A: 20
    s = play(s, [[10, 2], [5, 1], miss]); // B: 20 then 25
    expect(s.players[0].score).toBe(0); // A sent back at the moment B landed on 20
    expect(s.players[1].score).toBe(25);
    expect(s.players[1].turnDarts.length).toBe(3);
  });

  it("shows the sent-back players", () => {
    let s = play(start(), [[20, 1]]);
    s = play(passPartyTurn(s), [[20, 1]]);
    expect(s.lastEvent).toEqual({ kind: "gotcha", names: ["A"] });
  });

  it("a bust throws the whole turn away and ends it", () => {
    const s = play(start(), [[20, 3], [20, 3]]); // 120 > 101 after the second dart
    expect(s.players[0].score).toBe(0);
    expect(s.lastEvent).toEqual({ kind: "bust" });
    expect(s.current).toBe(1);
  });

  it("needs a double to reach the target with double out and any dart with single out", () => {
    const near = (rule: "double" | "single") => {
      const s = createPartyGame("gotcha", ["A", "B"], { ...options, gotchaOut: rule });
      s.players[0].score = 81;
      return s;
    };
    expect(applyPartyDart(near("double"), 20, 1).players[0].score).toBe(81); // 101 as a single: bust
    const won = applyPartyDart(near("double"), 10, 2);
    expect(won.finished).toBe(true);
    expect(won.winners).toEqual([0]);
    expect(applyPartyDart(near("single"), 20, 1).finished).toBe(true);
  });
});

describe("Minigolf", () => {
  const options = { ...DEFAULT_PARTY_OPTIONS, minigolf: { holes: 2, difficulty: "normal" as const, maxStrokes: 5, shortcuts: true } };
  const start = (opts = options) => {
    const s = createPartyGame("minigolf", ["A", "B"], opts);
    s.course = [{ fields: ["20S", "5T", "12D"], par: 3 }, { fields: ["1S", "18D"], par: 2 }];
    return s;
  };

  it("makes holes with distinct numbers, hard ones ending on a double or the bullseye", () => {
    for (const difficulty of ["easy", "normal", "hard"] as const) {
      const course = createPartyGame("minigolf", ["A", "B"], { ...DEFAULT_PARTY_OPTIONS, minigolf: { ...options.minigolf, holes: 9, difficulty } }).course;
      expect(course).toHaveLength(9);
      for (const hole of course) {
        expect(hole.par).toBe(hole.fields.length);
        const numbers = hole.fields.filter((f) => f !== "25D").map((f) => parseInt(f, 10));
        expect(new Set(numbers).size).toBe(numbers.length);
        if (difficulty === "easy") expect(hole.fields.every((f) => f.endsWith("S"))).toBe(true);
        if (difficulty === "hard") expect(/D$/.test(hole.fields[hole.fields.length - 1])).toBe(true);
      }
    }
  });

  it("the ball rolls from field to field and goes in at the cup; every dart is a stroke", () => {
    let s = applyPartyDart(start(), 20, 1);
    expect(s.lastEvent).toEqual({ kind: "golf", result: "advance", cell: "20S" });
    expect(s.players[0].ballAt).toBe(1);
    s = applyPartyDart(s, 5, 3);
    s = applyPartyDart(s, 12, 2);
    expect(s.lastEvent).toEqual({ kind: "golf", result: "cup", cell: "12D" });
    expect(s.current).toBe(1); // A is done with the hole, B tees off
    expect(s.players[0].out).toBe(true);
  });

  it("the right number in the wrong ring is rough, the ball stays; off the board is water and costs a stroke", () => {
    let s = applyPartyDart(start(), 20, 3);
    expect(s.lastEvent).toMatchObject({ result: "rough" });
    expect(s.players[0]).toMatchObject({ ballAt: 0, strokes: 1 });
    s = applyPartyDart(s, 0, 1);
    expect(s.lastEvent).toMatchObject({ result: "water" });
    expect(s.players[0].strokes).toBe(3);
    s = applyPartyDart(s, 7, 1);
    expect(s.lastEvent).toMatchObject({ result: "swing" });
  });

  it("a later field of the hole is a shortcut, unless shortcuts are off", () => {
    const s = applyPartyDart(start(), 5, 3);
    expect(s.lastEvent).toMatchObject({ result: "shortcut" });
    expect(s.players[0].ballAt).toBe(2);
    const off = applyPartyDart(start({ ...options, minigolf: { ...options.minigolf, shortcuts: false } }), 5, 3);
    expect(off.players[0].ballAt).toBe(0);
    expect(applyPartyDart(start(), 12, 2).lastEvent).toMatchObject({ result: "cup" });
  });

  it("handing over the turn early costs no strokes", () => {
    let s = applyPartyDart(start(), 20, 1);
    s = passPartyTurn(s);
    expect(s.current).toBe(1);
    expect(s.players[0].strokes).toBe(1);
    expect(s.dartsThisTurn).toBe(0);
  });

  it("a player who has not holed after the stroke limit scores one more than the limit, and the game ends after the last hole", () => {
    let s = start();
    s = play(s, [[7, 1], [7, 1], [7, 1]]); // A: 3 strokes
    s = play(s, [[20, 1], [5, 3], [12, 2]]); // B holes in 3
    s = play(s, [[7, 1], [7, 1]]); // A: 5 strokes, out of strokes: hole over
    expect(s.hole).toBe(1);
    expect(s.lastHoleScores).toEqual([6, 3]);
    expect(s.current).toBe(1); // tee-off rotates
    s = play(s, [[1, 1], [18, 2]]); // B holes in 2
    s = play(s, [[1, 1], [18, 2]]); // A holes in 2
    expect(s.finished).toBe(true);
    expect(s.players.map(golfTotal)).toEqual([8, 5]);
    expect(s.winners).toEqual([1]);
  });
});

describe("Vault Cracker", () => {
  const options = { ...DEFAULT_PARTY_OPTIONS, vault: { locks: 3, bullHelp: true } };
  const start = () => {
    const s = createPartyGame("vault", ["A", "B"], options);
    s.players[0].code = [10, 4, 17];
    s.players[1].code = [3, 3, 3];
    return s;
  };

  it("gives every player their own vault of different secret numbers", () => {
    const s = createPartyGame("vault", ["A", "B"], { ...options, vault: { locks: 5, bullHelp: false } });
    for (const p of s.players) {
      expect(p.code).toHaveLength(5);
      expect(new Set(p.code).size).toBe(5);
      expect(p.code.every((n) => n >= 1 && n <= 20)).toBe(true);
    }
  });

  it("says whether the secret number is higher or lower and narrows the range down", () => {
    let s = applyPartyDart(start(), 5, 1);
    expect(s.lastEvent).toEqual({ kind: "vault", result: "higher", number: 5 });
    s = applyPartyDart(s, 15, 3);
    expect(s.lastEvent).toEqual({ kind: "vault", result: "lower", number: 15 });
    expect([s.players[0].lo, s.players[0].hi]).toEqual([5, 15]);
    s = applyPartyDart(s, 10, 1);
    expect(s.lastEvent).toMatchObject({ result: "open" });
    expect(s.players[0]).toMatchObject({ unlocked: 1, lo: 0, hi: 21 });
  });

  it("the first to open every lock wins", () => {
    const s = play(start(), [[10, 1], [4, 1], [17, 2]]);
    expect(s.finished).toBe(true);
    expect(s.winners).toEqual([0]);
  });

  it("the bull helps only when switched on: outer bull tells odd or even, bullseye opens the lock", () => {
    expect(applyPartyDart(start(), 25, 1).lastEvent).toEqual({ kind: "vault", result: "even", number: 25 });
    expect(applyPartyDart(start(), 50, 1).players[0].unlocked).toBe(1);
    const off = createPartyGame("vault", ["A"], DEFAULT_PARTY_OPTIONS);
    expect(applyPartyDart(off, 50, 1).lastEvent).toMatchObject({ result: "none" });
    expect(applyPartyDart(start(), 0, 1).lastEvent).toMatchObject({ result: "none" });
  });
});
