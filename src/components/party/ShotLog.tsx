import { Flame, Rocket, ShieldAlert, Skull, Thermometer, Waves, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { shotResultText } from "@/utils/battleshipText";
import { cellLabel, type PartyPlayer, type ShotLogEntry } from "@/utils/partyGames";

const ICON: Record<ShotLogEntry["result"], { icon: LucideIcon; className: string }> = {
  water: { icon: Waves, className: "text-primary" },
  near: { icon: Thermometer, className: "text-accent" },
  hit: { icon: Flame, className: "text-destructive" },
  sunk: { icon: Skull, className: "text-destructive" },
  own: { icon: ShieldAlert, className: "text-accent" },
};

/** The last few shots of a Battleship game, newest on top: who fired at which field and what came of it. */
const ShotLog = ({ entries, players, limit = 5 }: { entries: ShotLogEntry[]; players: PartyPlayer[]; limit?: number }) => {
  const { t } = useLanguage();
  const latest = entries.slice(-limit).reverse();
  return (
    <section className="rounded-2xl border border-border bg-card px-3 py-2" aria-label={t("party.log.title")}>
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t("party.log.title")}</p>
      {latest.length === 0 ? (
        <p className="py-1 text-xs text-muted-foreground">{t("party.log.empty")}</p>
      ) : (
        <ol className="space-y-0.5">
          {latest.map((entry, i) => {
            const { icon: Icon, className } = ICON[entry.result];
            return (
              <li key={`${entry.by}-${entry.cell}-${entries.length - i}`} className={`flex items-center gap-2 text-[13px] leading-tight ${i === 0 ? "font-semibold motion-safe:animate-ship-reveal" : "text-muted-foreground"}`}>
                <Icon className={`h-4 w-4 shrink-0 ${className}`} aria-hidden="true" />
                <span className="w-16 shrink-0 truncate">{players[entry.by]?.name}</span>
                <span className="w-9 shrink-0 font-display font-bold tabular-nums text-foreground">{cellLabel(entry.cell)}</span>
                <span className="min-w-0 flex-1 truncate">{entry.salvo ? <Rocket className="mr-1 inline h-3 w-3" aria-label={t("party.log.salvo")} /> : null}{shotResultText(entry, players, t)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};

export default ShotLog;
