import { useMemo, useState } from "react";
import { Check, Dices, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  cellLabel, fleetLengths, friendlyFireOn, randomFleet, shipCells, RING_LAYERS,
  type BattleshipOptions, type RingLayer, type ShipDirection,
} from "@/utils/partyGames";
import BattleshipRing, { type RingEffect, type RingTone } from "./BattleshipRing";
import ShipCard, { type ShipCardState } from "./ShipCard";

const LAYER_KEY: Record<RingLayer, string> = { S: "party.ship.layerS", D: "party.ship.layerD", T: "party.ship.layerT" };

/** Why the ship in preview cannot lie there: it does not fit across the rings, or it runs into a ship that is already placed. */
type Problem = { kind: "fit" } | { kind: "overlap"; length: number };

/**
 * One human player hides their fleet for Battleship. The phone first asks to be handed over, so the others do not
 * see the ships. Then every ship of the fleet is a card: the current one is highlighted, the placed ones carry a
 * check. Tap a field to see the ship there as a preview (green when it fits, red with the reason when not), then
 * put it down. A placed ship can be picked up again by tapping its card or one of its fields. Ships of one player
 * never overlap; what other players hide cannot be known here.
 */
const BattleshipPlacement = ({ playerName, options, onDone, ownDevice = false }: { playerName: string; options: BattleshipOptions; onDone: (fleet: string[][]) => void; /** Online: the player sits at their own device, no hand-over screen. */ ownDevice?: boolean }) => {
  const { t } = useLanguage();
  const lengths = useMemo(() => [...fleetLengths(options)].sort((a, b) => b - a), [options]);
  const [covered, setCovered] = useState(!ownDevice);
  /** The fields of every ship of the fleet (same order as `lengths`), null while it is not placed. */
  const [slots, setSlots] = useState<(string[] | null)[]>(() => lengths.map(() => null));
  /** The order the ships were placed in, for "undo". */
  const [order, setOrder] = useState<number[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  /** The number tapped on the ring: where the ship in preview starts. */
  const [anchor, setAnchor] = useState<number | null>(null);
  const [layer, setLayer] = useState<RingLayer>("S");
  const [direction, setDirection] = useState<ShipDirection>("along");
  const [effect, setEffect] = useState<RingEffect | null>(null);
  const rings = options.grid === "rings";

  const placedCount = slots.filter(Boolean).length;
  const complete = placedCount === lengths.length;
  // The ship being placed: the one the player picked, otherwise the next open one (longest first).
  const current = complete ? -1 : chosen !== null && slots[chosen] === null ? chosen : slots.findIndex((s) => s === null);
  const placedCells = useMemo(() => new Set(slots.flatMap((s) => s ?? [])), [slots]);

  const ghost = useMemo((): { cells: string[]; problem: Problem | null } | null => {
    if (current < 0 || anchor === null) return null;
    const cells = shipCells(options.grid, anchor, layer, lengths[current], direction);
    if (!cells) return { cells: [], problem: { kind: "fit" } };
    const hit = slots.findIndex((s) => s?.some((c) => cells.includes(c)));
    return { cells, problem: hit >= 0 ? { kind: "overlap", length: lengths[hit] } : null };
  }, [anchor, current, direction, layer, lengths, options.grid, slots]);
  const ghostCells = new Set(ghost?.cells ?? []);

  if (covered) {
    return (
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">{t("party.ship.handOver")}</p>
        <h2 className="break-words font-display text-[28px] font-bold leading-tight">{playerName}</h2>
        <p className="text-sm text-muted-foreground">{t("party.ship.lookAway")}</p>
        <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3 text-left">
          <p className="text-xs font-semibold">{t("party.ship.coverFleet").replace("{n}", String(lengths.length))}</p>
          <ul className="grid grid-cols-2 gap-1.5" aria-hidden="true">
            {lengths.map((length, i) => <li key={i}><ShipCard length={length} state="open" compact /></li>)}
          </ul>
          <p className="text-xs text-muted-foreground">{t(friendlyFireOn(options) ? "party.ship.ffInfo.on" : "party.ship.ffInfo.off")} {t("party.ship.overlapInfo")}</p>
        </div>
        <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" onClick={() => setCovered(false)}>{t("party.ship.ready")}</Button>
      </section>
    );
  }

  const cellOf = (number: number) => (rings ? `${number}${layer}` : String(number));
  const pick = (number: number) => {
    const taken = slots.findIndex((s) => s?.includes(cellOf(number)));
    if (taken >= 0) { takeBack(taken); return; }
    if (current < 0) return;
    setAnchor(number);
  };
  const takeBack = (slot: number) => {
    setSlots((prev) => prev.map((s, i) => (i === slot ? null : s)));
    setOrder((prev) => prev.filter((i) => i !== slot));
    setChosen(slot);
    setAnchor(null);
    setEffect(null);
  };
  const putDown = () => {
    if (!ghost || ghost.problem || current < 0) return;
    setSlots((prev) => prev.map((s, i) => (i === current ? ghost.cells : s)));
    setOrder((prev) => [...prev, current]);
    setEffect({ cells: ghost.cells, kind: "place", id: `${current}-${Date.now()}` });
    setChosen(null);
    setAnchor(null);
  };
  const undoLast = () => { const last = order[order.length - 1]; if (last !== undefined) takeBack(last); };
  const reset = () => { setSlots(lengths.map(() => null)); setOrder([]); setChosen(null); setAnchor(null); setEffect(null); };
  const randomize = () => {
    const fleet = randomFleet(options);
    // randomFleet lists the ships longest first, like `lengths`.
    setSlots(lengths.map((_, i) => fleet[i] ?? null));
    setOrder(fleet.map((_, i) => i));
    setChosen(null);
    setAnchor(null);
    setEffect(null);
  };

  const toneOf = (cell: string): RingTone => {
    if (ghost && ghostCells.has(cell)) return ghost.problem ? "ghostBad" : "ghost";
    return placedCells.has(cell) ? "mine" : "water";
  };
  const nameOf = (length: number) => t(`party.ship.type.${length}`);
  const currentName = current >= 0 ? nameOf(lengths[current]) : "";
  const status = (() => {
    if (complete) return { tone: "ok" as const, text: t("party.ship.allSet") };
    if (!ghost) return { tone: "hint" as const, text: t(!rings ? "party.ship.tapStart" : direction === "along" ? "party.ship.tapStartAlong" : "party.ship.tapStartAcross") };
    if (ghost.problem?.kind === "overlap") return { tone: "bad" as const, text: t("party.ship.invalid.overlap").replace("{name}", nameOf(ghost.problem.length)) };
    if (ghost.problem) return { tone: "bad" as const, text: t("party.ship.invalid.fit") };
    return { tone: "ok" as const, text: t("party.ship.fits").replace("{cells}", ghost.cells.map(cellLabel).join(" · ")) };
  })();
  const stateOf = (i: number): ShipCardState => (slots[i] ? "placed" : i === current ? "current" : "open");

  return (
    <section className="space-y-3 pb-2">
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="min-w-0 truncate font-display text-2xl font-bold leading-tight">{playerName}</h2>
          <p className="shrink-0 text-sm font-semibold text-primary" aria-live="polite">
            {complete ? <span className="inline-flex items-center gap-1"><Check className="h-4 w-4" aria-hidden="true" />{t("party.ship.allPlaced")}</span> : t("party.ship.step").replace("{n}", String(placedCount + 1)).replace("{total}", String(lengths.length))}
          </p>
        </div>
        <div className="flex gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={lengths.length} aria-valuenow={placedCount} aria-label={t("party.ship.fleetTitle")}>
          {lengths.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${slots[i] ? "bg-primary" : i === current ? "bg-primary/40" : "bg-muted"}`} />)}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-3">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t("party.ship.fleetTitle")}</p>
        <ul className="grid grid-cols-2 gap-2">
          {lengths.map((length, i) => (
            <li key={i}>
              <ShipCard length={length} state={stateOf(i)} hint={t(slots[i] ? "party.ship.hintTake" : "party.ship.hintPick")} onClick={() => (slots[i] ? takeBack(i) : (setChosen(i), setAnchor(null)))} />
            </li>
          ))}
        </ul>
      </div>

      {rings && !complete && (
        <div className="space-y-2 rounded-2xl border border-border bg-card p-3">
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("party.ship.grid")}>
            {RING_LAYERS.map((l) => (
              <ChoiceChip key={l} selected={layer === l} onClick={() => setLayer(l)} className="min-h-[44px] text-sm">{t(LAYER_KEY[l])}</ChoiceChip>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2" role="group">
            {(["along", "across"] as const).map((d) => (
              <ChoiceChip key={d} selected={direction === d} onClick={() => setDirection(d)} className="min-h-[44px] text-sm">{t(d === "along" ? "party.ship.along" : "party.ship.across")}</ChoiceChip>
            ))}
          </div>
        </div>
      )}

      <BattleshipRing
        layers={rings ? RING_LAYERS : [""]}
        toneOf={toneOf}
        onPick={pick}
        activeLayer={rings ? layer : undefined}
        effect={effect}
        toneLabel={(tone) => t(`party.ship.legend.${tone}`)}
        layerName={(l) => t(LAYER_KEY[l as RingLayer])}
      >
        {complete ? (
          <span className="text-sm font-semibold text-primary">{t("party.ship.allPlaced")}</span>
        ) : (
          <>
            <span key={current} className="text-xs text-muted-foreground motion-safe:animate-banner-pop">{currentName}</span>
            <span className="font-display text-3xl font-bold tabular-nums">{lengths[current]}</span>
            <span className="text-xs text-muted-foreground">{t("party.ship.fields")}</span>
          </>
        )}
      </BattleshipRing>

      <details className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-medium text-foreground">{t("party.ship.ruleTitle")}</summary>
        <p className="pb-2">{t(friendlyFireOn(options) ? "party.ship.ffInfo.on" : "party.ship.ffInfo.off")}</p>
        <p className="pb-2">{t("party.ship.overlapInfo")}</p>
      </details>

      <div className="sticky bottom-0 z-10 -mx-1 space-y-2 border-t border-border bg-background/95 px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur">
        <p
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-3 py-1.5 text-[13px] font-medium leading-snug ${status.tone === "bad" ? "border-destructive/60 bg-destructive/10 text-destructive" : status.tone === "ok" ? "border-primary/50 bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground"}`}
        >
          {status.text}
        </p>

        {complete ? (
          <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold motion-safe:animate-banner-pop" onClick={() => onDone(slots.filter((s): s is string[] => s !== null))}>
            {t("party.ship.done")}
          </Button>
        ) : (
          <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" disabled={!ghost || !!ghost.problem} onClick={putDown}>
            {ghost && !ghost.problem ? t("party.ship.placeHere").replace("{name}", currentName) : t("party.ship.chooseSpot")}
          </Button>
        )}
        <div className="grid grid-cols-3 gap-2">
          <Button variant="outline" className="h-11 gap-1.5 rounded-xl px-2" disabled={order.length === 0} onClick={undoLast}><Undo2 className="h-4 w-4" aria-hidden="true" />{t("party.ship.undo")}</Button>
          <Button variant="outline" className="h-11 gap-1.5 rounded-xl px-2" disabled={placedCount === 0} onClick={reset}><RotateCcw className="h-4 w-4" aria-hidden="true" />{t("party.ship.reset")}</Button>
          <Button variant="outline" className="h-11 gap-1.5 rounded-xl px-2" onClick={randomize}><Dices className="h-4 w-4" aria-hidden="true" />{t("party.ship.random")}</Button>
        </div>
      </div>
    </section>
  );
};

export default BattleshipPlacement;
