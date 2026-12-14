import { supabase } from "@/integrations/supabase/client";

/**
 * Online rooms: one generic multiplayer room (see supabase/migrations/20261214100000_online_rooms.sql) that party
 * games use today and trainings or other games can use later. The room row carries the PUBLIC game state and a
 * version counter, the seats say who plays on which device and with which input method, and the secrets table
 * holds what only one seat may see (fleets, vault codes).
 */

export type OnlineRoomKind = "party" | "training";
export type OnlineRoomStatus = "lobby" | "placing" | "active" | "finished" | "canceled";
/** How a device gets its darts in: the keypad, the phone camera (LiveCamera) or an Autodarts board. */
export type InputMethod = "manual" | "camera" | "autodarts";
export const INPUT_METHODS: InputMethod[] = ["manual", "camera", "autodarts"];

export interface OnlineRoomRow {
  id: string;
  club_id: string;
  kind: OnlineRoomKind;
  game: string;
  status: OnlineRoomStatus;
  host_user_id: string;
  max_seats: number;
  config: Record<string, unknown>;
  state: unknown | null;
  version: number;
  turn_seat: number | null;
  created_at: string;
  updated_at: string;
}

export interface OnlineRoomPlayer {
  room_id: string;
  seat: number;
  /** null = a bot, thrown by the host's device. */
  user_id: string | null;
  name: string;
  bot_level: "easy" | "medium" | "hard" | "elite" | "legendary" | null;
  input_method: InputMethod;
  ready: boolean;
}

// The generated Supabase types do not know the room tables until they are regenerated, so the calls go through a
// small structural type instead of `any`.
interface LooseError { message: string; code?: string }
type LooseResult = { data: unknown; error: LooseError | null };
interface LooseQuery extends PromiseLike<LooseResult> {
  select(columns?: string): LooseQuery;
  eq(column: string, value: unknown): LooseQuery;
  in(column: string, values: unknown[]): LooseQuery;
  gte(column: string, value: unknown): LooseQuery;
  order(column: string, options?: { ascending: boolean }): LooseQuery;
  maybeSingle(): LooseQuery;
}
interface LooseClient {
  from(table: string): LooseQuery;
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<LooseResult>;
}
const db = supabase as unknown as LooseClient;

/** True when the room tables or functions do not exist yet (the migration was not applied to this database). */
export function roomsUnavailable(error: LooseError | null | undefined): boolean {
  if (!error) return false;
  const text = `${error.code ?? ""} ${error.message}`;
  return ["PGRST205", "PGRST202", "42P01", "42883"].some((c) => text.includes(c))
    || (/online_room/.test(error.message) && /(does not exist|schema cache|Could not find)/.test(error.message));
}

export class RoomsUnavailableError extends Error {
  constructor() { super("Online rooms are not set up in this database yet"); this.name = "RoomsUnavailableError"; }
}
/** The version the client calculated on is no longer current (someone else moved first). */
export class StaleRoomError extends Error {
  constructor() { super("stale"); this.name = "StaleRoomError"; }
}

function unwrap(result: LooseResult): unknown {
  if (result.error) {
    if (roomsUnavailable(result.error)) throw new RoomsUnavailableError();
    if (result.error.message.includes("stale")) throw new StaleRoomError();
    throw new Error(result.error.message);
  }
  return result.data;
}

const rpc = async (name: string, args: Record<string, unknown>): Promise<unknown> => unwrap(await db.rpc(name, args));

export async function loadRoom(roomId: string): Promise<OnlineRoomRow | null> {
  return (unwrap(await db.from("online_rooms").select("*").eq("id", roomId).maybeSingle()) as OnlineRoomRow | null) ?? null;
}

export async function loadRoomPlayers(roomId: string): Promise<OnlineRoomPlayer[]> {
  return ((unwrap(await db.from("online_room_players").select("*").eq("room_id", roomId).order("seat", { ascending: true })) as OnlineRoomPlayer[] | null) ?? []);
}

/** The secrets this device may read (its own seat, the bots when it is the host, everything once the game is over). */
export async function loadRoomSecrets(roomId: string): Promise<Record<number, unknown>> {
  const rows = (unwrap(await db.from("online_room_secrets").select("seat, data").eq("room_id", roomId)) as { seat: number; data: unknown }[] | null) ?? [];
  return Object.fromEntries(rows.map((r) => [r.seat, r.data]));
}

/** Rooms of the club that are still open or running, newest first (lobby list). */
export async function loadOpenRooms(clubId: string, kind: OnlineRoomKind, game?: string): Promise<{ rooms: OnlineRoomRow[]; players: OnlineRoomPlayer[] }> {
  const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  let query = db.from("online_rooms").select("id, club_id, kind, game, status, host_user_id, max_seats, config, version, turn_seat, created_at, updated_at")
    .eq("club_id", clubId).eq("kind", kind).in("status", ["lobby", "placing", "active"]).gte("updated_at", since).order("created_at", { ascending: false });
  if (game) query = query.eq("game", game);
  const rooms = (unwrap(await query) as OnlineRoomRow[] | null) ?? [];
  if (rooms.length === 0) return { rooms, players: [] };
  const players = (unwrap(await db.from("online_room_players").select("*").in("room_id", rooms.map((r) => r.id))) as OnlineRoomPlayer[] | null) ?? [];
  return { rooms, players };
}

export const createRoom = async (game: string, config: Record<string, unknown>, maxSeats: number, myName: string, bots: { name: string; level: string }[]): Promise<string> =>
  String(await rpc("create_online_room", { _game: game, _config: config, _max_seats: maxSeats, _my_name: myName, _bots: bots }));
export const joinRoom = async (roomId: string, myName: string): Promise<number> => Number(await rpc("join_online_room", { _room_id: roomId, _my_name: myName }));
export const leaveRoom = async (roomId: string): Promise<void> => { await rpc("leave_online_room", { _room_id: roomId }); };
export const addRoomBot = async (roomId: string, name: string, level: string): Promise<void> => { await rpc("add_online_room_bot", { _room_id: roomId, _name: name, _level: level }); };
export const setRoomBotLevel = async (roomId: string, seat: number, level: string, name: string): Promise<void> => { await rpc("set_online_room_bot_level", { _room_id: roomId, _seat: seat, _level: level, _name: name }); };
export const removeRoomSeat = async (roomId: string, seat: number): Promise<void> => { await rpc("remove_online_room_seat", { _room_id: roomId, _seat: seat }); };
export const setRoomInput = async (roomId: string, method: InputMethod): Promise<void> => { await rpc("set_online_room_input", { _room_id: roomId, _method: method }); };
export const setRoomSecret = async (roomId: string, seat: number, data: unknown): Promise<void> => { await rpc("set_online_room_secret", { _room_id: roomId, _seat: seat, _data: data }); };
export const beginRoom = async (roomId: string, needsSecrets: boolean): Promise<number> => Number(await rpc("begin_online_room", { _room_id: roomId, _needs_secrets: needsSecrets }));
export const startRoom = async (roomId: string, state: unknown, turnSeat: number): Promise<void> => { await rpc("start_online_room", { _room_id: roomId, _state: state, _turn_seat: turnSeat }); };
export const abortIdleRoom = async (roomId: string): Promise<boolean> => Boolean(await rpc("abort_idle_online_room", { _room_id: roomId }));
/** Returns the new version. Throws StaleRoomError when the room moved on in the meantime. */
export const submitRoomState = async (roomId: string, expectedVersion: number, state: unknown, turnSeat: number, finished: boolean): Promise<number> =>
  Number(await rpc("submit_online_room_state", { _room_id: roomId, _expected_version: expectedVersion, _state: state, _turn_seat: turnSeat, _finished: finished }));
export const probeRoomShot = async (roomId: string, cell: string, shotsBefore: string[]): Promise<unknown> =>
  rpc("online_room_probe_shot", { _room_id: roomId, _cell: cell, _shots_before: shotsBefore });

export const createTrainingRoom = async (drill: string, config: Record<string, unknown>, maxSeats: number, myName: string): Promise<string> =>
  String(await rpc("create_online_training_room", { _drill: drill, _config: config, _max_seats: maxSeats, _my_name: myName }));
/** Training rooms: everybody reports their own progress; the room ends when all are finished. */
export const submitRoomProgress = async (roomId: string, data: Record<string, unknown>, finished: boolean): Promise<void> => { await rpc("submit_online_room_progress", { _room_id: roomId, _data: data, _finished: finished }); };
export interface OnlineRoomProgressRow { room_id: string; seat: number; data: Record<string, unknown>; finished: boolean; updated_at: string }
export async function loadRoomProgress(roomId: string): Promise<OnlineRoomProgressRow[]> {
  return (unwrap(await db.from("online_room_progress").select("*").eq("room_id", roomId)) as OnlineRoomProgressRow[] | null) ?? [];
}

// ---------------------------------------------------------------------------------------------
// Pure rules shared by the hook and the screens (unit-tested).

/** Which account throws for a seat: the seat's own, or the host for a bot. */
export const seatController = (player: Pick<OnlineRoomPlayer, "user_id">, hostUserId: string): string => player.user_id ?? hostUserId;

/** The seats this account throws for: its own seat, and every bot when it is the host. */
export function controlledSeats(players: OnlineRoomPlayer[], hostUserId: string, userId: string | undefined): number[] {
  if (!userId) return [];
  return players.filter((p) => seatController(p, hostUserId) === userId).map((p) => p.seat);
}

/** Whether an incoming copy of a room is newer than what this device holds. */
export function isNewerRoom(current: Pick<OnlineRoomRow, "version" | "updated_at"> | null, incoming: Pick<OnlineRoomRow, "version" | "updated_at">): boolean {
  if (!current) return true;
  if (incoming.version !== current.version) return incoming.version > current.version;
  return new Date(incoming.updated_at).getTime() > new Date(current.updated_at).getTime();
}

/** A state pushed over the broadcast channel right after the database accepted it. */
export interface RoomBroadcast { version: number; state: unknown; turn_seat: number | null; status: OnlineRoomStatus }

/**
 * Applies a broadcast to the room. Only the very next version is taken: anybody in the club can send on the channel,
 * so a message that skips ahead must not be able to push a made-up state (the database row catches up through the
 * poll and the change feed instead).
 */
export function applyRoomBroadcast(room: OnlineRoomRow | null, msg: RoomBroadcast, now: Date = new Date()): OnlineRoomRow | null {
  if (!room || msg.version !== room.version + 1) return room;
  return { ...room, state: msg.state, version: msg.version, turn_seat: msg.turn_seat, status: msg.status, updated_at: now.toISOString() };
}

/** Seconds since the room last changed (0 when unknown). */
export const roomIdleSeconds = (room: Pick<OnlineRoomRow, "updated_at"> | null, now: number): number =>
  room ? Math.max(0, Math.floor((now - new Date(room.updated_at).getTime()) / 1000)) : 0;

/** After this long without a move another player may end a running room. */
export const ROOM_IDLE_ABORT_SECONDS = 300;

/** Whether a player counts as seated for the "back into my game" lists. */
export const isMyRoom = (players: OnlineRoomPlayer[], roomId: string, userId: string | undefined): boolean =>
  !!userId && players.some((p) => p.room_id === roomId && p.user_id === userId);
