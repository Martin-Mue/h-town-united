import { describe, it, expect } from "vitest";
import { mulberry32 } from "@/utils/bracketSeeding";
import {
  allCells, applyPartyDart, cellMultiplier, cellNumber, createPartyGame, passPartyTurn, isHiddenShip, isShipSunk, randomFleet, seaCell,
  BATTLESHIP_PRESETS, DEFAULT_PARTY_OPTIONS, type PartyOptions, type PartyState, type ShotReport,
} from "./partyGames";
import { applyPartyDartOnline, createPartySecret, onlineUndoTarget, undoStackAfterUndo, maskPartyState, partyNeedsSecrets, revealAllSeats, unmaskSeat, type PartySecret } from "./partyOnline";

/** What online_room_probe_shot answers, worked out from the fleets (mirrors the SQL function). */
const serverProbe = (fleets: string[][][]) => async (cell: string, shotsBefore: string[]): Promise<ShotReport> => {
  const shots = [...shotsBefore, cell];
  const number = cellNumber(cell);
  const covering: ShotReport["covering"] = [];
  let near = false;
  const nearSeats: number[] = [];
  fleets.forEach((fleet, seat) => {
    for (const ship of fleet) {
      if (ship.includes(cell)) {
        const sunk = ship.every((c) => shots.includes(c));
        covering.push({ seat, sunk, cells: sunk ? ship : null });
      }
      if (ship.some((c) => cellNumber(c) === number && !shots.includes(c))) { near = true; if (!nearSeats.includes(seat)) nearSeats.push(seat); }
    }
  });
  return { cell, covering, near, nearSeats };
};

const names = ["A", "B", "C"];
const battleshipOptions = (preset: keyof typeof BATTLESHIP_PRESETS): PartyOptions => ({ ...DEFAULT_PARTY_OPTIONS, battleship: BATTLESHIP_PRESETS[preset] });

describe("masking secrets", () => {
  it("a fogged Battleship state has only hidden ships and no vault codes", () => {
    const state = createPartyGame("battleship", names, battleshipOptions("rings"), Math.random, { fogged: true });
    expect(state.fogged).toBe(true);
    for (const p of state.players) {
      expect(p.ships.length).toBeGreaterThan(0);
      expect(p.ships.every(isHiddenShip)).toBe(true);
    }
    expect(JSON.stringify(state)).not.toMatch(/\d+[SDT]"/);
  });

  it("masking removes the own fleet again and keeps sunk ships", () => {
    const fleet = randomFleet(BATTLESHIP_PRESETS.classic, mulberry32(1));
    const state = createPartyGame("battleship", ["A", "B"], battleshipOptions("classic"), Math.random, { fogged: true });
    const withOwn = unmaskSeat(state, 0, { ships: fleet });
    expect(withOwn.players[0].ships).toEqual(fleet);
    expect(maskPartyState(withOwn).players[0].ships.every(isHiddenShip)).toBe(true);
    const sunk = { ...withOwn, shots: fleet[0] };
    const masked = maskPartyState(sunk).players[0].ships;
    expect(masked[0]).toEqual(fleet[0]);
    expect(masked.slice(1).every(isHiddenShip)).toBe(true);
  });

  it("vault codes are zeros in the shared state and come back only for the own seat", () => {
    const state = createPartyGame("vault", ["A", "B"], DEFAULT_PARTY_OPTIONS, Math.random, { fogged: true });
    expect(state.players.every((p) => p.code.every((n) => n === 0))).toBe(true);
    const secret = createPartySecret("vault", DEFAULT_PARTY_OPTIONS, mulberry32(7)) as PartySecret;
    const own = unmaskSeat(state, 1, secret);
    expect(own.players[1].code).toEqual(secret.code);
    expect(own.players[0].code.every((n) => n === 0)).toBe(true);
    expect(maskPartyState(own).players[1].code.every((n) => n === 0)).toBe(true);
  });

  it("a lock that is open shows its number to everybody, the shut ones stay secret", () => {
    const state = createPartyGame("vault", ["A", "B"], DEFAULT_PARTY_OPTIONS, Math.random, { fogged: true });
    const secret: PartySecret = { code: [7, 12, 3] };
    const own = unmaskSeat(state, 0, secret);
    const opened = { ...own, players: own.players.map((p, i) => (i === 0 ? { ...p, unlocked: 1 } : p)) };
    expect(maskPartyState(opened).players[0].code).toEqual([7, 0, 0]);
  });

  it("only Battleship and Vault Cracker need secrets", () => {
    expect(partyNeedsSecrets("battleship")).toBe(true);
    expect(partyNeedsSecrets("vault")).toBe(true);
    expect(partyNeedsSecrets("killer")).toBe(false);
    expect(createPartySecret("clock", DEFAULT_PARTY_OPTIONS)).toBeNull();
  });

  it("everything shows once the game is over", () => {
    const state = createPartyGame("vault", ["A", "B"], DEFAULT_PARTY_OPTIONS, Math.random, { fogged: true });
    const secrets = { 0: { code: [1, 2, 3] }, 1: { code: [4, 5, 6] } };
    const shown = revealAllSeats(state, secrets);
    expect(shown.players.map((p) => p.code)).toEqual([[1, 2, 3], [4, 5, 6]]);
  });
});

describe("online Battleship plays exactly like the local game", () => {
  for (const [preset, friendlyFire] of [["classic", false], ["classic", true], ["rings", false], ["rings", true], ["pro", false], ["pro", true]] as const) {
    it(`${preset}, friendly fire ${friendlyFire ? "on" : "off"}: same shots, hits, sunk ships, bonus darts, log and winner`, async () => {
      const base = battleshipOptions(preset);
      const options = { ...base, battleship: { ...base.battleship, friendlyFire } };
      const random = mulberry32(42);
      const fleets = names.map(() => randomFleet(options.battleship, random));
      let local: PartyState = createPartyGame("battleship", names, options, Math.random, { fleets });
      let online: PartyState = createPartyGame("battleship", names, options, Math.random, { fogged: true });
      const fetchReport = serverProbe(fleets);
      const aim = mulberry32(99);
      const cells = allCells(options.battleship.grid);
      for (let dart = 0; dart < 600 && !local.finished; dart++) {
        // Mostly aimed at fields, sometimes the bull or a miss.
        const roll = aim();
        const cell = cells[Math.floor(aim() * cells.length)];
        const [base, multiplier] = roll < 0.06 ? [25, aim() < 0.5 ? 1 : 2] : roll < 0.1 ? [0, 1] : [cellNumber(cell), cellMultiplier(cell)];
        // Same random choices for the bull salvo in both games.
        local = applyPartyDart(local, base, multiplier, mulberry32(dart));
        const seat = online.current;
        const view = unmaskSeat(online, seat, { ships: fleets[seat] });
        online = maskPartyState(await applyPartyDartOnline(view, base, multiplier, fetchReport, dart));

        expect(online.shots).toEqual(local.shots);
        expect(online.current).toBe(local.current);
        expect(online.dartsThisTurn).toBe(local.dartsThisTurn);
        expect(online.bonusDarts).toBe(local.bonusDarts);
        expect(online.finished).toBe(local.finished);
        expect(online.winners).toEqual(local.winners);
        expect(online.hotNumbers).toEqual(local.hotNumbers);
        expect(online.shotLog).toEqual(local.shotLog);
        expect(online.stats).toEqual(local.stats);
        expect(online.exposed).toEqual(local.exposed);
        expect(online.lastEvent?.kind).toBe(local.lastEvent?.kind);
        expect(online.players.map((p) => p.out)).toEqual(local.players.map((p) => p.out));
      }
      expect(local.finished).toBe(true);
      // The sea looks the same on both sides, and no unsunk fleet ever left the device.
      const shown = revealAllSeats(online, Object.fromEntries(fleets.map((ships, seat) => [seat, { ships }])));
      for (const cell of cells) expect(seaCell(online, cell)).toBe(seaCell(local, cell));
      expect(shown.players.map((p) => p.ships)).toEqual(local.players.map((p) => p.ships));
      for (const p of online.players) for (const ship of p.ships) expect(isHiddenShip(ship) || isShipSunk(ship, online.shots)).toBe(true);
    });
  }
});

describe("online Vault Cracker", () => {
  it("opens a lock only with the real code, which only the thrower's device knows", async () => {
    const options = DEFAULT_PARTY_OPTIONS;
    const secrets = [createPartySecret("vault", options, mulberry32(3)), createPartySecret("vault", options, mulberry32(4))] as PartySecret[];
    let state: PartyState = createPartyGame("vault", ["A", "B"], options, Math.random, { fogged: true });
    const never = async () => { throw new Error("no shot report in Vault Cracker"); };
    const target = secrets[0].code![0];
    const view = unmaskSeat(state, 0, secrets[0]);
    state = maskPartyState(await applyPartyDartOnline(view, target, 1, never, 1));
    expect(state.players[0].unlocked).toBe(1);
    expect(state.lastEvent).toEqual({ kind: "vault", result: "open", number: target });
    // The opened lock shows its number, the shut ones and everything of the other seat stay secret.
    expect(state.players[0].code).toEqual([target, 0, 0]);
    expect(state.players[1].code.every((n) => n === 0)).toBe(true);
  });
});

describe("taking a dart back online", () => {
  const start = () => createPartyGame("clock", ["A", "B"], DEFAULT_PARTY_OPTIONS);
  it("goes back to the state before the dart, only while nobody moved on", () => {
    const before = start();
    const after = applyPartyDart(before, 1, 1);
    expect(onlineUndoTarget([{ version: 3, before }], 3, after, [0])).toBe(before);
    expect(onlineUndoTarget([{ version: 3, before }], 4, after, [0])).toBeNull();
    expect(onlineUndoTarget([], 3, after, [0])).toBeNull();
  });
  it("never for somebody else's seat, a bot, a finished game or after the turn passed on", () => {
    const before = start();
    const after = applyPartyDart(before, 1, 1);
    expect(onlineUndoTarget([{ version: 3, before }], 3, after, [1])).toBeNull();
    const botBefore = createPartyGame("clock", ["A", "B"], DEFAULT_PARTY_OPTIONS, Math.random, { botLevels: ["medium", undefined] });
    expect(onlineUndoTarget([{ version: 3, before: botBefore }], 3, applyPartyDart(botBefore, 1, 1), [0])).toBeNull();
    expect(onlineUndoTarget([{ version: 3, before }], 3, { ...after, finished: true }, [0])).toBeNull();
    const passed = passPartyTurn(after);
    expect(onlineUndoTarget([{ version: 3, before }], 3, passed, [1])).toBeNull();
  });
  it("a Battleship shot is not taken back, a dart that missed the sea is", () => {
    const before = createPartyGame("battleship", ["A", "B"], battleshipOptions("classic"), Math.random, { fogged: true });
    const missed = applyPartyDart(before, 0, 1);
    expect(onlineUndoTarget([{ version: 2, before }], 2, missed, [0])).toBe(before);
    const shot = { ...missed, shots: ["20"] };
    expect(onlineUndoTarget([{ version: 2, before }], 2, shot, [0])).toBeNull();
  });
  it("stacked undos walk back one dart at a time with rising versions", () => {
    const s0 = start(); const s1 = applyPartyDart(s0, 1, 1); const s2 = applyPartyDart(s1, 2, 1);
    const stack = [{ version: 2, before: s0 }, { version: 3, before: s1 }];
    expect(onlineUndoTarget(stack, 3, s2, [0])).toBe(s1);
    const next = undoStackAfterUndo(stack, 4);
    expect(next).toEqual([{ version: 4, before: s0 }]);
    expect(onlineUndoTarget(next, 4, s1, [0])).toBe(s0);
  });
});
