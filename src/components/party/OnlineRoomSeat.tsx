import { Bot, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import type { BotLevel } from "@/types/game";
import type { OnlineRoomPlayer } from "@/lib/onlineRooms";
import { BOT_LEVELS, BOT_NAME_KEYS } from "@/utils/botLevelNames";
import { INPUT_ICONS } from "@/components/party/inputIcons";

/** One seat of an online room's lobby: who sits there (with their input method) or an open place. */
const OnlineRoomSeat = ({ player, canRemove, onRemove, onBotLevelChange }: {
  player: OnlineRoomPlayer | undefined; canRemove: boolean; onRemove: () => void;
  /** Given to the host: lets them pick the strength of a bot seat (and renames the bot after it). */
  onBotLevelChange?: (level: BotLevel) => void;
}) => {
  const { t } = useLanguage();
  const Icon = player ? (player.bot_level ? Bot : INPUT_ICONS[player.input_method]) : null;
  return (
    <div className={`flex min-h-[48px] items-center gap-2 rounded-xl border px-3 ${player ? "border-border bg-card" : "border-dashed border-border text-muted-foreground"}`}>
      {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{player ? player.name : t("party.online.openSeat")}</span>
      {player?.bot_level && onBotLevelChange && (
        <select
          value={player.bot_level}
          aria-label={t("party.playerType")}
          onChange={(e) => onBotLevelChange(e.target.value as BotLevel)}
          className="h-10 shrink-0 rounded-lg border border-border bg-card px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          {BOT_LEVELS.map((level) => <option key={level} value={level}>{t(BOT_NAME_KEYS[level])}</option>)}
        </select>
      )}
      {canRemove && (
        <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" aria-label={t("party.removePlayer")} onClick={onRemove}><X className="h-4 w-4" /></Button>
      )}
    </div>
  );
};

export default OnlineRoomSeat;
