import { useCallback, useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import { useAuth } from "@/contexts/AuthContext";
import { useClubBranding } from "@/contexts/ClubBrandingContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePlayers } from "@/hooks/usePlayers";
import { useToast } from "@/hooks/use-toast";
import { useOnlineUserIds } from "@/lib/clubPresence";
import { notifyPartyRoomInvited } from "@/lib/onlineMatchNotify";
import {
  RoomsUnavailableError, createRoom, isMyRoom, joinRoom, loadOpenRooms,
  type OnlineRoomPlayer, type OnlineRoomRow,
} from "@/lib/onlineRooms";
import type { BotLevel } from "@/types/game";
import type { PartyMode, PartyOptions } from "@/utils/partyGames";

const BOT_LEVELS: BotLevel[] = ["easy", "medium", "hard", "elite", "legendary"];
const BOT_NAME_KEYS: Record<BotLevel, string> = { easy: "game.botLv1", medium: "game.botLv2", hard: "game.botLv3", elite: "game.botLv4", legendary: "game.botLv5" };
const SEAT_CHOICES = [2, 3, 4, 5, 6, 7, 8];

interface PartyOnlineStartProps {
  mode: PartyMode;
  options: PartyOptions;
  onOpenRoom: (roomId: string) => void;
}

/**
 * Online party games, entry: open a room for the game picked above (seats, bots, invitations), or join one of the
 * rooms of the club. Everybody plays on their own device with their own input (keypad, camera, Autodarts).
 */
const PartyOnlineStart = ({ mode, options, onOpenRoom }: PartyOnlineStartProps) => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const { clubId } = useClubBranding();
  const { data: clubPlayers = [] } = usePlayers();
  const onlineNow = useOnlineUserIds();
  const [seats, setSeats] = useState(2);
  const [botCount, setBotCount] = useState(0);
  const [botLevel, setBotLevel] = useState<BotLevel>("medium");
  const [invited, setInvited] = useState<string[]>([]);
  const [rooms, setRooms] = useState<{ rooms: OnlineRoomRow[]; players: OnlineRoomPlayer[] }>({ rooms: [], players: [] });
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState(false);

  const me = clubPlayers.find((p) => p.user_id === user?.id);
  const others = clubPlayers.filter((p) => p.user_id && p.user_id !== user?.id);
  const maxBots = seats - 1;

  const load = useCallback(async () => {
    if (!clubId) return;
    try {
      setRooms(await loadOpenRooms(clubId, "party"));
      setUnavailable(false);
    } catch (e) {
      if (e instanceof RoomsUnavailableError) setUnavailable(true);
    }
  }, [clubId]);
  useEffect(() => {
    void load();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 8000);
    return () => window.clearInterval(interval);
  }, [load]);

  const fail = (e: unknown) => {
    if (e instanceof RoomsUnavailableError) { setUnavailable(true); return; }
    toast({ title: t("party.online.failed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
  };

  const open = async () => {
    if (!me) { toast({ title: t("party.online.needProfile"), variant: "destructive" }); return; }
    setBusy(true);
    try {
      const bots = Array.from({ length: Math.min(botCount, maxBots) }, () => ({ name: t(BOT_NAME_KEYS[botLevel]), level: botLevel }));
      const roomId = await createRoom(mode, { mode, options }, seats, me.name, bots);
      if (invited.length > 0) notifyPartyRoomInvited(invited, me.name, t(`party.mode.${mode}`), roomId);
      onOpenRoom(roomId);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const join = async (room: OnlineRoomRow) => {
    if (!me) { toast({ title: t("party.online.needProfile"), variant: "destructive" }); return; }
    setBusy(true);
    try {
      await joinRoom(room.id, me.name);
      onOpenRoom(room.id);
    } catch (e) { fail(e); void load(); } finally { setBusy(false); }
  };

  if (unavailable) {
    return <p className="rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground" role="status">{t("party.online.unavailable")}</p>;
  }

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
        <div className="space-y-2">
          <span className="text-sm font-medium">{t("party.online.seats")}</span>
          <div className="grid grid-cols-7 gap-1.5">
            {SEAT_CHOICES.map((n) => (
              <ChoiceChip key={n} selected={seats === n} onClick={() => { setSeats(n); setBotCount((c) => Math.min(c, n - 1)); }} className="min-h-[40px] px-0 text-sm">{n}</ChoiceChip>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{t("party.online.bots")}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" className="h-10 w-10" aria-label="−" disabled={botCount <= 0} onClick={() => setBotCount((c) => c - 1)}><Minus className="h-4 w-4" /></Button>
            <span className="w-6 text-center font-display text-xl font-bold tabular-nums">{botCount}</span>
            <Button variant="outline" size="icon" className="h-10 w-10" aria-label="+" disabled={botCount >= maxBots} onClick={() => setBotCount((c) => c + 1)}><Plus className="h-4 w-4" /></Button>
          </div>
        </div>
        {botCount > 0 && (
          <select
            value={botLevel}
            aria-label={t("party.playerType")}
            onChange={(e) => setBotLevel(e.target.value as BotLevel)}
            className="h-11 w-full rounded-xl border border-border bg-card px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {BOT_LEVELS.map((level) => <option key={level} value={level}>{t(BOT_NAME_KEYS[level])}</option>)}
          </select>
        )}
        {others.length > 0 && (
          <div className="space-y-2">
            <span className="text-sm font-medium">{t("party.online.invite")}</span>
            <div className="flex flex-wrap gap-1.5">
              {others.map((p) => {
                const on = invited.includes(p.user_id as string);
                return (
                  <ChoiceChip key={p.id} selected={on} onClick={() => setInvited((prev) => (on ? prev.filter((id) => id !== p.user_id) : [...prev, p.user_id as string]))} className="min-h-[36px] px-2.5 text-sm">
                    {onlineNow.has(p.user_id as string) && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-secondary align-middle" aria-hidden="true" />}
                    {p.name}
                  </ChoiceChip>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">{t("party.online.inviteHint")}</p>
          </div>
        )}
      </section>

      <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" disabled={busy} onClick={() => void open()}>{t("party.online.open")}</Button>

      <section className="space-y-2" aria-labelledby="party-rooms-label">
        <h2 id="party-rooms-label" className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t("party.online.rooms")}</h2>
        {rooms.rooms.length === 0 && <p className="text-sm text-muted-foreground">{t("party.online.noRooms")}</p>}
        {rooms.rooms.map((room) => {
          const seated = rooms.players.filter((p) => p.room_id === room.id);
          const mine = isMyRoom(rooms.players, room.id, user?.id);
          const hostName = seated.find((p) => p.seat === 0)?.name ?? "?";
          const joinable = room.status === "lobby" && !mine && seated.length < room.max_seats;
          return (
            <div key={room.id} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">{t(`party.mode.${room.game}`)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {hostName} · {seated.length}/{room.max_seats} · {t(room.status === "lobby" ? "party.online.status.lobby" : "party.online.status.running")}
                </p>
              </div>
              {(mine || joinable) && (
                <Button size="sm" className="h-10 shrink-0 rounded-xl" disabled={busy} onClick={() => (mine ? onOpenRoom(room.id) : void join(room))}>
                  {t(mine ? "party.online.backIn" : "party.online.join")}
                </Button>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
};

export default PartyOnlineStart;
