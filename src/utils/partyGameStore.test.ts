import { beforeEach, describe, expect, it } from "vitest";
import { applyPartyDart, createPartyGame } from "./partyGames";
import { STORED_GAME_MAX_AGE_MS, clearPartyGame, loadPartyGame, savePartyGame } from "./partyGameStore";

describe("kept party game", () => {
  beforeEach(() => window.localStorage.clear());
  const game = applyPartyDart(createPartyGame("killer", ["A", "B"]), 5, 1);

  it("comes back as it was saved, per user", () => {
    savePartyGame("u1", game, [createPartyGame("killer", ["A", "B"])], "k1", 1000);
    expect(loadPartyGame("u1", 2000)?.game).toEqual(game);
    expect(loadPartyGame("u1", 2000)?.history).toHaveLength(1);
    expect(loadPartyGame("u2", 2000)).toBeNull();
  });
  it("is dropped when old, broken or cleared", () => {
    savePartyGame("u1", game, [], "k1", 1000);
    expect(loadPartyGame("u1", 1000 + STORED_GAME_MAX_AGE_MS + 1)).toBeNull();
    window.localStorage.setItem("party-local-game:u1", "{nope");
    expect(loadPartyGame("u1")).toBeNull();
    savePartyGame("u1", game, [], "k1");
    clearPartyGame("u1");
    expect(loadPartyGame("u1")).toBeNull();
  });
});
