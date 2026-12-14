import { Clock, Crosshair, Flag, Hash, Lock, Scissors, Ship, Skull, Triangle, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { PARTY_MODES, type PartyMode } from "@/utils/partyGames";

const MODE_ICONS: Record<PartyMode, LucideIcon> = {
  battleship: Ship, minigolf: Flag, vault: Lock, killer: Skull, bermuda: Triangle, gotcha: Crosshair, shanghai: Hash, halveIt: Scissors, clock: Clock,
};

/** The game picker: one card per party game with an icon and a one-line idea of how it plays (the full rules show below). */
const PartyModeCards = ({ mode, onModeChange }: { mode: PartyMode; onModeChange: (mode: PartyMode) => void }) => {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("party.title")}>
      {PARTY_MODES.map((m, index) => {
        const Icon = MODE_ICONS[m];
        const selected = mode === m;
        return (
          <button
            key={m}
            type="button"
            aria-pressed={selected}
            onClick={() => onModeChange(m)}
            className={`${index === PARTY_MODES.length - 1 && PARTY_MODES.length % 2 === 1 ? "col-span-2 " : ""}flex min-h-[96px] flex-col items-start gap-1.5 rounded-2xl border p-3 text-left transition-colors ${
              selected ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-muted"
            }`}
          >
            <span className="flex items-center gap-2">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${selected ? "bg-primary text-primary-foreground motion-safe:animate-dart-pop" : "bg-muted text-muted-foreground"}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={`font-display text-[17px] font-bold leading-tight ${selected ? "text-primary" : ""}`}>{t(`party.mode.${m}`)}</span>
            </span>
            <span className="text-xs leading-snug text-muted-foreground">{t(`party.blurb.${m}`)}</span>
          </button>
        );
      })}
    </div>
  );
};

export default PartyModeCards;
