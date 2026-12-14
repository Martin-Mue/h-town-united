import { useCallback, useEffect, useState } from "react";
import { Crown, Medal } from "lucide-react";
import { DartLoaderIcon as Loader2 } from "@/components/icons/DartIcons";
import TrainingActionButton from "@/components/training/TrainingActionButton";
import TrainingSectionLabel from "@/components/training/TrainingSectionLabel";
import OnlineRoomSeat from "@/components/party/OnlineRoomSeat";
import { useAuth } from "@/contexts/AuthContext";
import { useClubBranding } from "@/contexts/ClubBrandingContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePlayers } from "@/hooks/usePlayers";
import { useToast } from "@/hooks/use-toast";
import type { useOnlineRoom } from "@/hooks/useOnlineRoom";
import { notifyTrainingDuelInvited } from "@/lib/onlineMatchNotify";
import {
  RoomsUnavailableError, beginRoom, createTrainingRoom, isMyRoom, joinRoom, leaveRoom, loadOpenRooms, removeRoomSeat, startRoom,
  type OnlineRoomPlayer, type OnlineRoomRow,
} from "@/lib/onlineRooms";
import { newDuelSeed } from "@/lib/drillRandom";
import { allFinished, trainingStandings } from "@/lib/trainingDuel";
import { TRAINING_DRILLS } from "@/lib/trainingRecords";
import { useOnlineUserIds } from "@/lib/clubPresence";

const SEAT_CHOICES = [2, 3, 4, 5, 6];
const drillName = (id: string) => TRAINING_DRILLS.find((d) => d.id === id)?.name ?? id;

/** The table of a training duel: who is how far, and once somebody is done, the ranking. */
export const TrainingDuelStandings = ({ room, myUserId }: { room: ReturnType<typeof useOnlineRoom>; myUserId?: string }) => {
  const { t } = useLanguage();
  const standings = trainingStandings(room.players, room.progress);
  const done = allFinished(standings);
  const myName = room.players.find((p) => p.user_id === myUserId)?.name;
  return (
    <section className="space-y-1.5 rounded-2xl border border-primary/30 bg-primary/5 p-3" aria-label={t("training.duel.standings")}>
      <TrainingSectionLabel trailing={done ? t("training.duel.allDone") : t("training.duel.running")}>{t("training.duel.standings")}</TrainingSectionLabel>
      <ul className="space-y-1">
        {standings.map((s) => (
          <li key={s.seat} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${s.name === myName ? "bg-primary/10" : ""}`}>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center font-display font-bold tabular-nums" aria-hidden="true">
              {s.rank === 1 && done ? <Crown className="h-4 w-4 text-accent" /> : s.rank !== null ? s.rank : <Medal className="h-4 w-4 text-muted-foreground opacity-40" />}
            </span>
            <span className="min-w-0 flex-1 truncate font-semibold">{s.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {s.progress ? `${s.progress.darts} ${t("training.dartsSuffix")}${s.progress.hits !== null && !s.finished ? ` · ${s.progress.hits} ${t("training.hitsLabel")}` : ""}` : "–"}
            </span>
            {s.finished && s.progress?.value != null && (
              <span className="shrink-0 font-display font-bold tabular-nums">{s.progress.value}</span>
            )}
            {!s.finished && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-label={t("training.duel.running")} />}
          </li>
        ))}
      </ul>
    </section>
  );
};

/** On the start screen of a drill: open a duel room for it. */
export const TrainingDuelStart = ({ drillId, drillConfig, onOpened }: { drillId: string; drillConfig: Record<string, unknown>; onOpened: (roomId: string) => void }) => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const { data: clubPlayers = [] } = usePlayers();
  const onlineNow = useOnlineUserIds();
  const [seats, setSeats] = useState(2);
  const [invited, setInvited] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const me = clubPlayers.find((p) => p.user_id === user?.id);
  const others = clubPlayers.filter((p) => p.user_id && p.user_id !== user?.id);

  const open = async () => {
    if (!me) { toast({ title: t("party.online.needProfile"), variant: "destructive" }); return; }
    setBusy(true);
    try {
      const roomId = await createTrainingRoom(drillId, { drillConfig, seed: newDuelSeed() }, seats, me.name);
      if (invited.length > 0) notifyTrainingDuelInvited(invited, me.name, drillName(drillId), roomId);
      onOpened(roomId);
    } catch (e) {
      if (e instanceof RoomsUnavailableError) setUnavailable(true);
      else toast({ title: t("party.online.failed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally { setBusy(false); }
  };

  if (unavailable) return <p className="rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground" role="status">{t("party.online.unavailable")}</p>;
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <TrainingSectionLabel>{t("training.duel.title")}</TrainingSectionLabel>
      <p className="text-sm text-muted-foreground">{t("training.duel.info")}</p>
      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={t("party.online.seats")}>
        {SEAT_CHOICES.map((n) => (
          <button key={n} type="button" aria-pressed={seats === n} onClick={() => setSeats(n)}
            className={`h-10 rounded-xl border text-sm font-semibold transition-colors ${seats === n ? "border-primary bg-primary/15 text-primary" : "border-border bg-card"}`}>{n}</button>
        ))}
      </div>
      {others.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {others.map((p) => {
            const on = invited.includes(p.user_id as string);
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => setInvited((prev) => (on ? prev.filter((id) => id !== p.user_id) : [...prev, p.user_id as string]))}
                className={`min-h-[36px] rounded-xl border px-2.5 text-sm font-semibold transition-colors ${on ? "border-primary bg-primary/15 text-primary" : "border-border bg-card"}`}>
                {onlineNow.has(p.user_id as string) && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-secondary align-middle" aria-hidden="true" />}
                {p.name}
              </button>
            );
          })}
        </div>
      )}
      <TrainingActionButton variant="outline" size="md" className="w-full" disabled={busy} onClick={() => void open()}>{t("training.duel.open")}</TrainingActionButton>
    </section>
  );
};

/** On the drill list: open duel rooms of the club to join. Renders nothing while there are none. */
export const TrainingDuelOpenRooms = ({ onOpen }: { onOpen: (roomId: string) => void }) => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const { clubId } = useClubBranding();
  const { data: clubPlayers = [] } = usePlayers();
  const [data, setData] = useState<{ rooms: OnlineRoomRow[]; players: OnlineRoomPlayer[] }>({ rooms: [], players: [] });
  const me = clubPlayers.find((p) => p.user_id === user?.id);

  const load = useCallback(async () => {
    if (!clubId) return;
    try { setData(await loadOpenRooms(clubId, "training")); } catch { setData({ rooms: [], players: [] }); }
  }, [clubId]);
  useEffect(() => {
    void load();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 10000);
    return () => window.clearInterval(interval);
  }, [load]);

  if (data.rooms.length === 0) return null;
  const join = async (room: OnlineRoomRow) => {
    try {
      if (!me) throw new Error(t("party.online.needProfile"));
      await joinRoom(room.id, me.name);
      onOpen(room.id);
    } catch (e) { toast({ title: t("party.online.failed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" }); void load(); }
  };
  return (
    <section className="flex flex-col gap-2" aria-label={t("training.duel.rooms")}>
      <TrainingSectionLabel trailing={data.rooms.length}>{t("training.duel.rooms")}</TrainingSectionLabel>
      {data.rooms.map((room) => {
        const seated = data.players.filter((p) => p.room_id === room.id);
        const mine = isMyRoom(data.players, room.id, user?.id);
        const joinable = room.status === "lobby" && !mine && seated.length < room.max_seats;
        if (!mine && !joinable) return null;
        return (
          <div key={room.id} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold">{drillName(room.game)}</p>
              <p className="truncate text-xs text-muted-foreground">{seated.find((p) => p.seat === 0)?.name ?? "?"} · {seated.length}/{room.max_seats}</p>
            </div>
            <TrainingActionButton size="sm" variant="primary" onClick={() => (mine ? onOpen(room.id) : void join(room))}>{t(mine ? "party.online.backIn" : "party.online.join")}</TrainingActionButton>
          </div>
        );
      })}
    </section>
  );
};

/** What is shown while no drill is running in a duel room: loading, the lobby, a closed room, the final table. */
export const TrainingDuelRoomScreen = ({ room, userId, onLeave }: { room: ReturnType<typeof useOnlineRoom>; userId?: string; onLeave: () => void }) => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown) => toast({ title: t("party.online.failed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
  const centered = (children: React.ReactNode) => <div className="container mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">{children}</div>;
  const row = room.room;

  if (room.unavailable) return centered(<><p className="text-sm text-muted-foreground" role="status">{t("party.online.unavailable")}</p><TrainingActionButton onClick={onLeave}>{t("common.back")}</TrainingActionButton></>);
  if (room.loading) return centered(<Loader2 className="h-8 w-8 animate-spin text-primary" />);
  if (!row) return centered(<><p className="text-sm text-muted-foreground">{t("party.online.notFound")}</p><TrainingActionButton onClick={onLeave}>{t("common.back")}</TrainingActionButton></>);
  if (row.status === "canceled") return centered(<><p className="text-sm text-muted-foreground">{t("party.online.canceled")}</p><TrainingActionButton onClick={onLeave}>{t("common.back")}</TrainingActionButton></>);
  if (row.status === "finished") {
    return (
      <div className="container mx-auto max-w-lg space-y-4 py-4">
        <h1 className="font-display text-[28px] font-bold leading-tight">{drillName(row.game)}</h1>
        <TrainingDuelStandings room={room} myUserId={userId} />
        <TrainingActionButton variant="primary" size="lg" className="w-full" onClick={onLeave}>{t("common.back")}</TrainingActionButton>
      </div>
    );
  }
  if (row.status === "active") return centered(<><Loader2 className="h-8 w-8 animate-spin text-primary" /><p className="text-sm text-muted-foreground">{t("training.duel.starting")}</p></>);

  const start = async () => {
    setBusy(true);
    try {
      await beginRoom(row.id, false);
      await startRoom(row.id, {}, 0);
      await room.refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  return (
    <div className="container mx-auto max-w-lg space-y-4 py-4">
      <header>
        <h1 className="font-display text-[28px] font-bold leading-tight">{drillName(row.game)}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("training.duel.lobbyHint")}</p>
      </header>
      <section className="space-y-2" aria-label={t("party.players")}>
        {Array.from({ length: row.max_seats }, (_, seat) => {
          const p = room.players.find((x) => x.seat === seat);
          return <OnlineRoomSeat key={seat} player={p} canRemove={room.isHost && !!p && seat !== 0} onRemove={() => void removeRoomSeat(row.id, seat).then(room.refresh).catch(fail)} />;
        })}
      </section>
      {room.isHost ? (
        <TrainingActionButton variant="primary" size="lg" className="w-full" disabled={busy || room.players.length < 2} onClick={() => void start()}>
          {room.players.length < 2 ? t("party.online.needTwo") : t("training.startTraining")}
        </TrainingActionButton>
      ) : (
        <p className="text-center text-sm text-muted-foreground" role="status">{t("party.online.waitForHost")}</p>
      )}
      <TrainingActionButton className="w-full" onClick={() => void leaveRoom(row.id).finally(onLeave)}>{t(room.isHost ? "party.online.closeRoom" : "party.online.leave")}</TrainingActionButton>
    </div>
  );
};
