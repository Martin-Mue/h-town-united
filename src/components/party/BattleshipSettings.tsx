import { useState } from "react";
import { ChevronDown } from "lucide-react";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import { useLanguage } from "@/contexts/LanguageContext";
import { BATTLESHIP_PRESETS, fleetLengths, friendlyFireOn, type BattleshipOptions } from "@/utils/partyGames";

const PRESETS = ["classic", "rings", "pro"] as const;
const sameOptions = (a: BattleshipOptions, b: BattleshipOptions): boolean => JSON.stringify(a) === JSON.stringify(b);

/** One row of the detail settings: a label and a few choices. */
const Row = <V extends string | boolean>({ label, value, choices, onChange }: {
  label: string; value: V; choices: { value: V; label: string }[]; onChange: (value: V) => void;
}) => (
  <div className="space-y-1.5">
    <span className="text-sm font-medium">{label}</span>
    <div className="flex flex-wrap gap-2">
      {choices.map((c) => (
        <ChoiceChip key={String(c.value)} selected={value === c.value} onClick={() => onChange(c.value)} className="min-h-[40px] flex-1 text-sm">{c.label}</ChoiceChip>
      ))}
    </div>
  </div>
);

/**
 * The settings of Battleship in steps: three ready-made variants (plain numbers, with the rings, the full game)
 * and, folded away until asked for, every single setting behind them.
 */
const BattleshipSettings = ({ value, onChange }: { value: BattleshipOptions; onChange: (value: BattleshipOptions) => void }) => {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<BattleshipOptions>) => onChange({ ...value, ...patch });
  const rings = value.grid === "rings";
  const friendly = friendlyFireOn(value);

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
      <div className="space-y-1.5">
        <span className="text-sm font-medium">{t("party.ship.variant")}</span>
        <div className="grid grid-cols-3 gap-2">
          {PRESETS.map((preset) => (
            <ChoiceChip key={preset} selected={sameOptions(value, { ...BATTLESHIP_PRESETS[preset], autoFleet: value.autoFleet })} onClick={() => onChange({ ...BATTLESHIP_PRESETS[preset], autoFleet: value.autoFleet })} className="min-h-[44px] text-sm">
              {t(`party.ship.preset.${preset}`)}
            </ChoiceChip>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t(`party.ship.presetInfo.${rings ? (value.fleet === "large" && value.bullSalvo ? "pro" : "rings") : "classic"}`)}</p>
      </div>

      <div className="space-y-1.5">
        <Row label={t("party.ship.friendlyFire")} value={friendly} onChange={(friendlyFire) => set({ friendlyFire })}
          choices={[{ value: false, label: t("party.ship.ffOff") }, { value: true, label: t("party.ship.ffOn") }]} />
        <p className="text-xs text-muted-foreground">{t(friendly ? "party.ship.ffInfo.on" : "party.ship.ffInfo.off")}</p>
        <p className="text-xs text-muted-foreground">{t("party.ship.overlapInfo")}</p>
      </div>

      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between rounded-xl border border-border px-3 py-2.5 text-sm font-medium hover:bg-muted">
        {t("party.ship.moreSettings")}
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="space-y-3">
          <Row label={t("party.ship.grid")} value={value.grid} onChange={(grid) => set({ grid, hints: grid === "rings" ? value.hints : false })}
            choices={[{ value: "numbers", label: t("party.ship.gridNumbers") }, { value: "rings", label: t("party.ship.gridRings") }]} />
          <Row label={t("party.ship.fleetSize")} value={value.fleet} onChange={(fleet) => set({ fleet })}
            choices={[{ value: "small", label: t("party.ship.fleetSmall") }, { value: "normal", label: t("party.ship.fleetNormal") }, { value: "large", label: t("party.ship.fleetLarge") }]} />
          <Row label={t("party.ship.extraDarts")} value={value.extraDarts} onChange={(extraDarts) => set({ extraDarts })}
            choices={[{ value: "off", label: t("party.ship.extraOff") }, { value: "hit", label: t("party.ship.extraHit") }, { value: "hitSunk", label: t("party.ship.extraHitSunk") }]} />
          <Row label={t("party.ship.bullSalvo")} value={value.bullSalvo} onChange={(bullSalvo) => set({ bullSalvo })}
            choices={[{ value: false, label: t("party.ship.off") }, { value: true, label: t("party.ship.salvo") }]} />
          {rings && (
            <Row label={t("party.ship.hints")} value={value.hints} onChange={(hints) => set({ hints })}
              choices={[{ value: false, label: t("party.ship.off") }, { value: true, label: t("party.ship.on") }]} />
          )}
          <Row label={t("party.ship.fleetSetup")} value={value.autoFleet} onChange={(autoFleet) => set({ autoFleet })}
            choices={[{ value: false, label: t("party.ship.setupHide") }, { value: true, label: t("party.ship.setupRandom") }]} />
        </div>
      )}

      <p className="text-xs text-muted-foreground">{t("party.ship.fleetInfo")} {fleetLengths(value).join(" · ")}</p>
    </section>
  );
};

export default BattleshipSettings;
