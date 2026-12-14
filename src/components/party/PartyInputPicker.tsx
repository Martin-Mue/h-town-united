import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import SetupSectionLabel from "@/components/game/setup/SetupSectionLabel";
import { useLanguage } from "@/contexts/LanguageContext";
import type { AutodartsSource, AutodartsSources } from "@/lib/autodartsClient";

interface PartyInputPickerProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  sources: AutodartsSources;
  source: AutodartsSource | null;
  onSourceChange: (source: AutodartsSource) => void;
}

const sourceValue = (s: AutodartsSource) => (s.kind === "board" ? `board:${s.boardNumber}` : "account");
const parseSource = (v: string): AutodartsSource => (v.startsWith("board:") ? { kind: "board", boardNumber: parseInt(v.slice(6), 10) } : { kind: "account" });

/**
 * How the darts of a party game get in: by hand (keypad) or from an Autodarts board. The party game itself always runs
 * in DartSpot; Autodarts only delivers the darts through a plain X01 lobby, no Autodarts party game is started.
 */
const PartyInputPicker = ({ enabled, onEnabledChange, sources, source, onSourceChange }: PartyInputPickerProps) => {
  const { t } = useLanguage();
  const options = [
    ...(sources.account?.status === "connected" ? [{ value: "account", label: `${t("autodarts.sourceMine")}${sources.account.boardName ? ` · ${sources.account.boardName}` : ""}` }] : []),
    ...sources.clubBoards.filter((b) => b.status === "connected").map((b) => ({ value: `board:${b.boardNumber}`, label: b.label || `Board ${b.boardNumber}` })),
  ];
  const tileClass = "flex h-[68px] flex-col items-start justify-center gap-0.5 rounded-2xl px-3 text-left";
  return (
    <section className="space-y-2" aria-labelledby="party-input-label">
      <SetupSectionLabel id="party-input-label">{t("game.setupInput")}</SetupSectionLabel>
      <div className="grid grid-cols-2 gap-2">
        <ChoiceChip selected={!enabled} onClick={() => onEnabledChange(false)} className={tileClass}>
          <span className="text-[15px] font-semibold">{t("game.inputManual")}</span>
          <span className="text-xs font-normal text-muted-foreground">{t("game.inputManualSub")}</span>
        </ChoiceChip>
        <ChoiceChip selected={enabled} onClick={() => onEnabledChange(true)} className={tileClass}>
          <span className="text-[15px] font-semibold">Autodarts</span>
          <span className="w-full truncate text-xs font-normal text-muted-foreground">{options.find((o) => source && o.value === sourceValue(source))?.label ?? ""}</span>
        </ChoiceChip>
      </div>
      {enabled && options.length > 1 && (
        <Select value={source ? sourceValue(source) : undefined} onValueChange={(v) => onSourceChange(parseSource(v))}>
          <SelectTrigger className="h-12 rounded-xl border-border bg-card" aria-label={t("game.autodartsChooseBoard")}>
            <SelectValue placeholder={t("game.autodartsChooseBoard")} />
          </SelectTrigger>
          <SelectContent className="border-border bg-card">
            {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {enabled && <p className="text-xs text-muted-foreground">{t("party.autodartsInfo")}</p>}
    </section>
  );
};

export default PartyInputPicker;
