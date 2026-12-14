import { describe, it, expect } from "vitest";
import {
  applyRoomBroadcast, controlledSeats, isMyRoom, isNewerRoom, roomIdleSeconds, roomsUnavailable,
  type OnlineRoomPlayer, type OnlineRoomRow,
} from "./onlineRooms";

const room = (patch: Partial<OnlineRoomRow> = {}): OnlineRoomRow => ({
  id: "r1", club_id: "c1", kind: "party", game: "battleship", status: "active", host_user_id: "host", max_seats: 4,
  config: {}, state: { n: 1 }, version: 3, turn_seat: 0, created_at: "2026-12-14T10:00:00Z", updated_at: "2026-12-14T10:05:00Z", ...patch,
});
const player = (seat: number, user_id: string | null): OnlineRoomPlayer => ({
  room_id: "r1", seat, user_id, name: `P${seat}`, bot_level: user_id ? null : "medium", input_method: "manual", ready: true,
});
const players = [player(0, "host"), player(1, "guest"), player(2, null), player(3, "third")];

describe("who throws for a seat", () => {
  it("a member throws for their own seat only", () => {
    expect(controlledSeats(players, "host", "guest")).toEqual([1]);
    expect(controlledSeats(players, "host", "third")).toEqual([3]);
  });
  it("the host also throws for the bots", () => {
    expect(controlledSeats(players, "host", "host")).toEqual([0, 2]);
  });
  it("a stranger controls nothing", () => {
    expect(controlledSeats(players, "host", "nobody")).toEqual([]);
    expect(controlledSeats(players, "host", undefined)).toEqual([]);
  });
});

describe("keeping the newest copy of a room", () => {
  it("a higher version wins, an older one never replaces a newer one", () => {
    expect(isNewerRoom(room({ version: 3 }), room({ version: 4 }))).toBe(true);
    expect(isNewerRoom(room({ version: 4 }), room({ version: 3 }))).toBe(false);
  });
  it("with the same version the later change wins (lobby to placing)", () => {
    expect(isNewerRoom(room({ version: 0, updated_at: "2026-12-14T10:00:00Z" }), room({ version: 0, updated_at: "2026-12-14T10:01:00Z" }))).toBe(true);
    expect(isNewerRoom(room({ version: 0, updated_at: "2026-12-14T10:01:00Z" }), room({ version: 0, updated_at: "2026-12-14T10:01:00Z" }))).toBe(false);
  });
  it("anything is newer than nothing", () => {
    expect(isNewerRoom(null, room())).toBe(true);
  });
  it("applies a newer broadcast and ignores an older or equal one", () => {
    const now = new Date("2026-12-14T11:00:00Z");
    const next = applyRoomBroadcast(room({ version: 3 }), { version: 4, state: { n: 2 }, turn_seat: 1, status: "active" }, now);
    expect(next).toMatchObject({ version: 4, state: { n: 2 }, turn_seat: 1, updated_at: now.toISOString() });
    const same = room({ version: 4 });
    expect(applyRoomBroadcast(same, { version: 4, state: { n: 9 }, turn_seat: 2, status: "active" })).toBe(same);
    expect(applyRoomBroadcast(same, { version: 2, state: { n: 9 }, turn_seat: 2, status: "active" })).toBe(same);
    expect(applyRoomBroadcast(null, { version: 5, state: {}, turn_seat: 0, status: "active" })).toBeNull();
  });
  it("ignores a broadcast that skips ahead (nobody can push a made-up state)", () => {
    const current = room({ version: 3 });
    expect(applyRoomBroadcast(current, { version: 9999, state: { fake: true }, turn_seat: 0, status: "active" })).toBe(current);
  });
  it("a finishing broadcast closes the room", () => {
    const current = room();
    expect(applyRoomBroadcast(current, { version: current.version + 1, state: {}, turn_seat: 0, status: "finished" })?.status).toBe("finished");
  });
});

describe("helpers", () => {
  it("counts idle seconds", () => {
    expect(roomIdleSeconds(room({ updated_at: "2026-12-14T10:00:00Z" }), new Date("2026-12-14T10:02:30Z").getTime())).toBe(150);
    expect(roomIdleSeconds(null, Date.now())).toBe(0);
  });
  it("knows its own rooms", () => {
    expect(isMyRoom(players, "r1", "guest")).toBe(true);
    expect(isMyRoom(players, "r2", "guest")).toBe(false);
    expect(isMyRoom(players, "r1", undefined)).toBe(false);
  });
  it("recognises a database without the room tables", () => {
    expect(roomsUnavailable({ message: "Could not find the table 'public.online_rooms' in the schema cache", code: "PGRST205" })).toBe(true);
    expect(roomsUnavailable({ message: "function public.create_online_room does not exist", code: "42883" })).toBe(true);
    expect(roomsUnavailable({ message: "Not your turn", code: "P0001" })).toBe(false);
    expect(roomsUnavailable(null)).toBe(false);
  });
});
