import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  RoomsUnavailableError, applyRoomBroadcast, controlledSeats, isNewerRoom, loadRoom, loadRoomPlayers, loadRoomProgress, loadRoomSecrets, roomIdleSeconds, submitRoomState,
  type OnlineRoomPlayer, type OnlineRoomProgressRow, type OnlineRoomRow, type RoomBroadcast,
} from "@/lib/onlineRooms";
import type { OnlineConnectionStatus } from "@/hooks/useOnlineMatch";

/** How often the room is re-read when the realtime channel stays silent (a safety net, not the main path). */
const POLL_MS = 6000;

/**
 * One online room, kept live: the database row (postgres_changes, the durable path), a broadcast channel for the
 * low-latency path (the next player sees a dart as soon as the database accepted it), a slow poll as a safety net and
 * a re-read when the tab comes back to the foreground (mobile browsers suspend sockets in the background).
 * The version counter makes every path safe: an older copy never replaces a newer one.
 */
export function useOnlineRoom(roomId: string | undefined, userId: string | undefined) {
  const [room, setRoom] = useState<OnlineRoomRow | null>(null);
  const [players, setPlayers] = useState<OnlineRoomPlayer[]>([]);
  const [secrets, setSecrets] = useState<Record<number, unknown>>({});
  /** Training rooms: what every seat has reported so far. */
  const [progress, setProgress] = useState<OnlineRoomProgressRow[]>([]);
  const [loading, setLoading] = useState(!!roomId);
  const [unavailable, setUnavailable] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<OnlineConnectionStatus>("connected");
  const [now, setNow] = useState(() => Date.now());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const roomRef = useRef<OnlineRoomRow | null>(null);
  roomRef.current = room;
  const statusForSecrets = useRef<string>("");

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const loadSecretsNow = useCallback(async () => {
    if (!roomId) return;
    try { setSecrets(await loadRoomSecrets(roomId)); } catch (e) { if (e instanceof RoomsUnavailableError) setUnavailable(true); }
  }, [roomId]);

  const refresh = useCallback(async () => {
    if (!roomId) return;
    try {
      const [row, list] = await Promise.all([loadRoom(roomId), loadRoomPlayers(roomId)]);
      setRoom((prev) => (row && isNewerRoom(prev, row) ? row : prev ?? row));
      setPlayers(list);
      if (row?.kind === "training") setProgress(await loadRoomProgress(roomId));
      setLoading(false);
      if (row && statusForSecrets.current !== row.status) {
        statusForSecrets.current = row.status;
        void loadSecretsNow();
      }
    } catch (e) {
      if (e instanceof RoomsUnavailableError) setUnavailable(true);
      setLoading(false);
    }
  }, [roomId, loadSecretsNow]);

  useEffect(() => {
    if (!roomId) { setRoom(null); setPlayers([]); setSecrets({}); setProgress([]); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    statusForSecrets.current = "";
    void refresh();

    const channel = supabase
      .channel(`online-room-${roomId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "online_rooms", filter: `id=eq.${roomId}` }, (payload) => {
        if (cancelled || !payload.new || !("id" in payload.new)) return;
        const incoming = payload.new as unknown as OnlineRoomRow;
        setRoom((prev) => (isNewerRoom(prev, incoming) ? { ...prev, ...incoming } : prev));
        if (statusForSecrets.current !== incoming.status) { statusForSecrets.current = incoming.status; void loadSecretsNow(); }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "online_room_players", filter: `room_id=eq.${roomId}` }, () => {
        if (!cancelled) void loadRoomPlayers(roomId).then((list) => { if (!cancelled) setPlayers(list); }).catch(() => undefined);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "online_room_progress", filter: `room_id=eq.${roomId}` }, () => {
        if (!cancelled) void loadRoomProgress(roomId).then((rows) => { if (!cancelled) setProgress(rows); }).catch(() => undefined);
      })
      .on("broadcast", { event: "state" }, (payload) => {
        if (cancelled) return;
        const msg = payload.payload as RoomBroadcast | undefined;
        if (msg && typeof msg.version === "number") setRoom((prev) => applyRoomBroadcast(prev, msg));
      })
      .subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") { setConnectionStatus("connected"); void refresh(); }
        else if (status === "TIMED_OUT" || status === "CHANNEL_ERROR") setConnectionStatus("reconnecting");
        else if (status === "CLOSED") setConnectionStatus("disconnected");
      });
    channelRef.current = channel;

    const onVisible = () => {
      if (cancelled || document.visibilityState !== "visible") return;
      setConnectionStatus("reconnecting");
      void refresh().then(() => { if (!cancelled) setConnectionStatus("connected"); });
    };
    document.addEventListener("visibilitychange", onVisible);
    const poll = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, POLL_MS);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(poll);
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [roomId, refresh, loadSecretsNow]);

  /** Sends a new public state. Resolves with the new version; throws StaleRoomError when the room moved on meanwhile. */
  const submitState = useCallback(async (expectedVersion: number, state: unknown, turnSeat: number, finished: boolean) => {
    if (!roomId) throw new Error("No room");
    const version = await submitRoomState(roomId, expectedVersion, state, turnSeat, finished);
    const message: RoomBroadcast = { version, state, turn_seat: turnSeat, status: finished ? "finished" : "active" };
    setRoom((prev) => applyRoomBroadcast(prev, message));
    void channelRef.current?.send({ type: "broadcast", event: "state", payload: message });
    return version;
  }, [roomId]);

  const mySeats = room ? controlledSeats(players, room.host_user_id, userId) : [];
  const mySeat = players.find((p) => !!userId && p.user_id === userId)?.seat ?? null;
  const turnSeat = room?.turn_seat ?? null;
  const iControlTurn = room?.status === "active" && turnSeat !== null && mySeats.includes(turnSeat);
  const idleSeconds = roomIdleSeconds(room, now);

  return { room, players, secrets, progress, loading, unavailable, connectionStatus, refresh, submitState, mySeat, mySeats, iControlTurn, idleSeconds, isHost: !!room && room.host_user_id === userId };
}
