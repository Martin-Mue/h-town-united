import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import BattleshipSettings from "@/components/party/BattleshipSettings";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  GOTCHA_TARGETS, MINIGOLF_HOLE_CHOICES, MINIGOLF_MAX_STROKES, PARTY_MODES, SHANGHAI_ROUND_CHOICES, VAULT_LOCK_CHOICES,
  type PartyMode, type PartyOptions,
} from "@/utils/partyGames";

interface PartySetupOptionsProps {
  mode: PartyMode;
  onModeChange: (mode: PartyMode) => void;
  options: PartyOptions;
  onOptionsChange: (update: (options: PartyOptions) => PartyOptions) => void;
}

/** The game picker with its rules, and the settings of the chosen game: shared by the local and the online setup. */
const PartySetupOptions = ({ mode, onModeChange, options, onOptionsChange: setOptions }: PartySetupOptionsProps) => {
  const { t } = useLanguage();
  return (
    <>
      <section className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          {PARTY_MODES.map((m) => (
            <ChoiceChip key={m} selected={mode === m} onClick={() => onModeChange(m)} className="h-[56px] rounded-2xl font-display text-lg font-bold">
              {t(`party.mode.${m}`)}
            </ChoiceChip>
          ))}
        </div>
        <p className="rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">{t(`party.rules.${mode}`)}</p>
      </section>

      {mode === "battleship" && <BattleshipSettings value={options.battleship} onChange={(battleship) => setOptions((o) => ({ ...o, battleship }))} />}

      {mode === "shanghai" && (
        <section className="space-y-2 rounded-2xl border border-border bg-card px-4 py-3">
          <span className="text-sm font-medium">{t("party.shanghaiRounds")}</span>
          <div className="grid grid-cols-3 gap-2">
            {SHANGHAI_ROUND_CHOICES.map((n) => (
              <ChoiceChip key={n} selected={options.shanghaiRounds === n} onClick={() => setOptions((o) => ({ ...o, shanghaiRounds: n }))} className="min-h-[40px] text-sm">1–{n}</ChoiceChip>
            ))}
          </div>
        </section>
      )}

      {mode === "gotcha" && (
        <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="space-y-2">
            <span className="text-sm font-medium">{t("party.gotchaTarget")}</span>
            <div className="grid grid-cols-3 gap-2">
              {GOTCHA_TARGETS.map((value) => (
                <ChoiceChip key={value} selected={options.gotchaTarget === value} onClick={() => setOptions((o) => ({ ...o, gotchaTarget: value }))} className="min-h-[40px] text-sm">{value}</ChoiceChip>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t("party.gotchaOut")}</span>
            <div className="flex gap-2">
              {(["single", "double", "master"] as const).map((rule) => (
                <ChoiceChip key={rule} selected={options.gotchaOut === rule} onClick={() => setOptions((o) => ({ ...o, gotchaOut: rule }))} className="min-h-[40px] text-sm">
                  {t(rule === "double" ? "party.outDouble" : rule === "master" ? "party.outMaster" : "party.outSingle")}
                </ChoiceChip>
              ))}
            </div>
          </div>
        </section>
      )}

      {mode === "minigolf" && (
        <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="space-y-2">
            <span className="text-sm font-medium">{t("party.golf.holes")}</span>
            <div className="grid grid-cols-3 gap-2">
              {MINIGOLF_HOLE_CHOICES.map((n) => (
                <ChoiceChip key={n} selected={options.minigolf.holes === n} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, holes: n } }))} className="min-h-[40px] text-sm">{n}</ChoiceChip>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <span className="text-sm font-medium">{t("party.golf.difficulty")}</span>
            <div className="grid grid-cols-3 gap-2">
              {(["easy", "normal", "hard"] as const).map((d) => (
                <ChoiceChip key={d} selected={options.minigolf.difficulty === d} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, difficulty: d } }))} className="min-h-[40px] text-sm">{t(`party.golf.diff.${d}`)}</ChoiceChip>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t(`party.golf.diffInfo.${options.minigolf.difficulty}`)}</p>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t("party.golf.maxStrokes")}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className="h-10 w-10" disabled={options.minigolf.maxStrokes <= MINIGOLF_MAX_STROKES.min} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, maxStrokes: o.minigolf.maxStrokes - 1 } }))} aria-label="-"><Minus className="h-4 w-4" /></Button>
              <span className="w-6 text-center font-display text-lg font-bold tabular-nums">{options.minigolf.maxStrokes}</span>
              <Button variant="outline" size="icon" className="h-10 w-10" disabled={options.minigolf.maxStrokes >= MINIGOLF_MAX_STROKES.max} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, maxStrokes: o.minigolf.maxStrokes + 1 } }))} aria-label="+"><Plus className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t("party.golf.shortcuts")}</span>
            <div className="flex gap-2">
              {([true, false] as const).map((on) => (
                <ChoiceChip key={String(on)} selected={options.minigolf.shortcuts === on} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, shortcuts: on } }))} className="min-h-[40px] text-sm">{t(on ? "party.opt.on" : "party.opt.off")}</ChoiceChip>
              ))}
            </div>
          </div>
        </section>
      )}

      {mode === "vault" && (
        <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="space-y-2">
            <span className="text-sm font-medium">{t("party.vault.locks")}</span>
            <div className="grid grid-cols-3 gap-2">
              {VAULT_LOCK_CHOICES.map((n) => (
                <ChoiceChip key={n} selected={options.vault.locks === n} onClick={() => setOptions((o) => ({ ...o, vault: { ...o.vault, locks: n } }))} className="min-h-[40px] text-sm">{n}</ChoiceChip>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t("party.vault.bullHelp")}</span>
            <div className="flex gap-2">
              {([true, false] as const).map((on) => (
                <ChoiceChip key={String(on)} selected={options.vault.bullHelp === on} onClick={() => setOptions((o) => ({ ...o, vault: { ...o.vault, bullHelp: on } }))} className="min-h-[40px] text-sm">{t(on ? "party.opt.on" : "party.opt.off")}</ChoiceChip>
              ))}
            </div>
          </div>
        </section>
      )}

      {mode === "killer" && (
        <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t("party.lives")}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" className="h-10 w-10" aria-label="−" disabled={options.lives <= 1} onClick={() => setOptions((o) => ({ ...o, lives: o.lives - 1 }))}><Minus className="h-4 w-4" /></Button>
              <span className="w-6 text-center font-display text-xl font-bold tabular-nums">{options.lives}</span>
              <Button variant="outline" size="icon" className="h-10 w-10" aria-label="+" disabled={options.lives >= 9} onClick={() => setOptions((o) => ({ ...o, lives: o.lives + 1 }))}><Plus className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{t("party.killerZone")}</span>
            <div className="flex gap-2">
              {(["double", "any"] as const).map((zone) => (
                <ChoiceChip key={zone} selected={options.killerZone === zone} onClick={() => setOptions((o) => ({ ...o, killerZone: zone }))} className="min-h-[40px] text-sm">
                  {t(zone === "double" ? "party.zoneDouble" : "party.zoneAny")}
                </ChoiceChip>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
};

export default PartySetupOptions;
