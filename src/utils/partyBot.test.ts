import { describe, it, expect } from "vitest";
import { applyPartyDart, createPartyGame, passPartyTurn, BATTLESHIP_PRESETS, DEFAULT_PARTY_OPTIONS, PARTY_MODES, type PartyState } from "./partyGames";
import { partyBotAim, throwPartyBotDart } from "./partyBot";
import { BOT_LEVEL_RANGES } from "./botPlayer";

describe("party bots", () => {
  it("every mode plays through to the end with bots only, whatever the level", () => {
    for (const mode of PARTY_MODES) {
      for (const level of ["easy", "legendary"] as const) {
        let state: PartyState = createPartyGame(mode, ["A", "B", "C"], { ...DEFAULT_PARTY_OPTIONS, gotchaTarget: 101, shanghaiRounds: 7 }, Math.random, { botLevels: [level, level, level] });
        let darts = 0;
        while (!state.finished && darts < 4000) {
          const dart = throwPartyBotDart(state, level);
          state = applyPartyDart(state, dart.baseValue, dart.multiplier);
          darts++;
        }
        expect(state.finished, `${mode} ${level}`).toBe(true);
        expect(state.winners.length, `${mode} ${level}`).toBeGreaterThan(0);
      }
    }
  });

  it("a battleship bot finishes every variant", () => {
    for (const preset of Object.values(BATTLESHIP_PRESETS)) {
      let state: PartyState = createPartyGame("battleship", ["A", "B", "C"], { ...DEFAULT_PARTY_OPTIONS, battleship: preset }, Math.random, { botLevels: ["hard", "hard", "hard"] });
      let darts = 0;
      while (!state.finished && darts < 20000) {
        const dart = throwPartyBotDart(state, "hard");
        state = applyPartyDart(state, dart.baseValue, dart.multiplier);
        darts++;
      }
      expect(state.finished, preset.grid + preset.fleet).toBe(true);
    }
  });

  it("a battleship bot does not shoot at its own ships and goes after a ship that is hit but not sunk", () => {
    const fleets = [[["20", "1", "18"]], [["6", "10", "15"]]];
    let state = createPartyGame("battleship", ["Bot", "B"], DEFAULT_PARTY_OPTIONS, Math.random, { fleets, botLevels: ["legendary", undefined] });
    for (let i = 0; i < 40; i++) expect([20, 1, 18]).not.toContain(partyBotAim(state, "legendary").base);
    state = applyPartyDart(state, 6, 1); // the bot's first dart hits 6
    state = applyPartyDart(state, 0, 1);
    // 13 and 10 sit next to the hit 6 on the board
    for (let i = 0; i < 40; i++) expect([13, 10]).toContain(partyBotAim(state, "legendary").base);
  });

  it("a battleship bot shoots a field where another player's dart found their own ship (friendly fire off)", () => {
    const fleets = [[["20"]], [["6", "10"]], [["15"]]];
    let state = createPartyGame("battleship", ["Bot", "B", "C"], DEFAULT_PARTY_OPTIONS, Math.random, { fleets, botLevels: ["legendary", undefined, undefined] });
    state = passPartyTurn(state);
    state = applyPartyDart(state, 10, 1); // B shoots own 10: exposed
    expect(state.exposed).toEqual(["10"]);
    state = applyPartyDart(state, 0, 1);
    state = applyPartyDart(state, 0, 1);
    state = passPartyTurn(state); // C passes, back to the bot
    expect(state.current).toBe(0);
    for (let i = 0; i < 20; i++) expect(partyBotAim(state, "legendary").base).toBe(10);
  });

  it("a ring-grid battleship bot aims at the ring it fires at and follows a hit across the rings", () => {
    const options = { ...DEFAULT_PARTY_OPTIONS, battleship: BATTLESHIP_PRESETS.pro };
    let state = createPartyGame("battleship", ["Bot", "B"], options, Math.random, { fleets: [[["20T"]], [["6T", "6S"]]], botLevels: ["legendary", undefined] });
    for (let i = 0; i < 60; i++) {
      const aim = partyBotAim(state, "legendary", () => 0.9);
      expect(aim.base === 25 || (aim.base === 20 && aim.multiplier === 3)).toBe(false); // never its own ship
    }
    state = applyPartyDart(state, 6, 3); // hits 6T
    state = applyPartyDart(state, 0, 1);
    state = applyPartyDart(state, 0, 1);
    const aim = partyBotAim(state, "legendary", () => 0.99);
    expect(aim.base === 6 || aim.base === 13 || aim.base === 10).toBe(true);
  });

  it("a gotcha bot aims at the double it needs to finish", () => {
    const state = createPartyGame("gotcha", ["Bot", "B"], { ...DEFAULT_PARTY_OPTIONS, gotchaTarget: 101 }, Math.random, { botLevels: ["hard", undefined] });
    state.players[0].score = 61; // 40 left
    expect(partyBotAim(state, "hard")).toEqual({ base: 20, multiplier: 2 });
  });

  it("Robin Hood (medium) plays in the lower band, below the old 44-55", () => {
    expect(BOT_LEVEL_RANGES.medium).toEqual([36, 46]);
    expect(BOT_LEVEL_RANGES.easy[1]).toBeLessThanOrEqual(BOT_LEVEL_RANGES.medium[1]);
  });
});
