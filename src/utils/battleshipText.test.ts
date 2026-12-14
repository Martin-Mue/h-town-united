import { describe, it, expect } from "vitest";
import { applyPartyDart, createPartyGame, DEFAULT_PARTY_OPTIONS } from "./partyGames";
import { hitOwners, shotBannerText, shotResultText, sunkShips } from "./battleshipText";

const words: Record<string, string> = {
  "party.log.and": "and", "party.log.hit": "hit on {names}", "party.log.water": "water", "party.log.own": "own",
  "party.ev.sunkShip": "{name}'s {ship} sunk", "party.ev.hitOn": "Hit on {names}!", "party.ev.sunk": "Sunk!",
  "party.ship.type.1": "Dinghy", "party.ship.type.2": "Patrol boat",
};
const t = (key: string) => words[key] ?? key;

describe("Battleship shot texts", () => {
  const game = createPartyGame("battleship", ["Anna", "Ben", "Cleo"], DEFAULT_PARTY_OPTIONS, Math.random, { fleets: [[["6", "10"]], [["6", "15"], ["3"]], [["2"]]] });

  it("names every owner of the ships a dart hit, once", () => {
    const s = applyPartyDart(game, 6, 1); // Anna shoots 6: her own and Ben's ship lie there
    expect(hitOwners(s.shotLog![0], s.players, t)).toBe("Anna and Ben");
    expect(shotResultText(s.shotLog![0], s.players, t)).toBe("hit on Anna and Ben");
    expect(shotBannerText(s.shotLog![0], s.players, t)).toBe("Anna · 6: Hit on Anna and Ben!");
  });

  it("announces a sunk ship by its name and owner, and an unsunk hit not at all", () => {
    let s = applyPartyDart(game, 3, 1); // Anna sinks Ben's one-field ship
    expect(sunkShips(s.shotLog![0], s.players, t)).toEqual([{ ship: "Dinghy", owner: "Ben", text: "Ben's Dinghy sunk" }]);
    s = applyPartyDart(s, 6, 1);
    expect(sunkShips(s.shotLog![1], s.players, t)).toEqual([]);
    expect(shotResultText(applyPartyDart(game, 9, 1).shotLog![0], game.players, t)).toBe("water");
  });
});
