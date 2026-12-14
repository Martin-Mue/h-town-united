import { useState } from "react";
import { Button } from "@/components/ui/button";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  canPlaceShip, fleetLengths, randomFleet, shipCells, RING_LAYERS,
  type BattleshipOptions, type RingLayer, type ShipDirection,
} from "@/utils/partyGames";
import BattleshipRing, { type RingTone } from "./BattleshipRing";

/** The ships of the fleet that are not placed yet, longest first. */
const stillToPlace = (options: BattleshipOptions, placed: string[][]): number[] => {
  const left = [...fleetLengths(options)];
  for (const ship of placed) {
    const at = left.indexOf(ship.length);
    if (at >= 0) left.splice(at, 1);
  }
  return left;
};

const LAYER_KEY: Record<RingLayer, string> = { S: "party.ship.layerS", D: "party.ship.layerD", T: "party.ship.layerT" };

/**
 * One human player hides their fleet for Battleship. The phone first asks to be handed over, so the others do not
 * see the ships: tap a number to put the next ship there, tap a placed ship to take it back. On the rings grid the
 * ring and the direction (along the ring, or across the rings of one number) are chosen first.
 */
const BattleshipPlacement = ({ playerName, options, onDone, ownDevice = false }: { playerName: string; options: BattleshipOptions; onDone: (fleet: string[][]) => void; /** Online: the player sits at their own device, no hand-over screen. */ ownDevice?: boolean }) => {
  const { t } = useLanguage();
  const [covered, setCovered] = useState(!ownDevice);
  const [placed, setPlaced] = useState<string[][]>([]);
  const [layer, setLayer] = useState<RingLayer>("S");
  const [direction, setDirection] = useState<ShipDirection>("along");
  const [blocked, setBlocked] = useState(false);
  const rings = options.grid === "rings";
  const left = stillToPlace(options, placed);

  if (covered) {
    return (
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">{t("party.ship.handOver")}</p>
        <h2 className="break-words font-display text-[28px] font-bold leading-tight">{playerName}</h2>
        <p className="text-sm text-muted-foreground">{t("party.ship.lookAway")}</p>
        <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" onClick={() => setCovered(false)}>{t("party.ship.ready")}</Button>
      </section>
    );
  }

  const toneOf = (cell: string): RingTone => (placed.some((ship) => ship.includes(cell)) ? "mine" : "water");
  const pick = (number: number) => {
    setBlocked(false);
    const ownCell = rings ? `${number}${layer}` : String(number);
    const existing = placed.find((ship) => ship.includes(ownCell));
    if (existing) { setPlaced((prev) => prev.filter((ship) => ship !== existing)); return; }
    if (left.length === 0) return;
    const cells = shipCells(options.grid, number, layer, left[0], direction);
    if (canPlaceShip(placed, cells)) setPlaced((prev) => [...prev, cells]);
    else setBlocked(true);
  };

  return (
    <section className="space-y-3">
      <div>
        <h2 className="break-words font-display text-2xl font-bold leading-tight">{playerName}</h2>
        <p className="text-sm text-muted-foreground">{t(rings ? "party.ship.placeHintRings" : "party.ship.placeHint")}</p>
      </div>
      {rings && (
        <div className="space-y-2 rounded-2xl border border-border bg-card p-3">
          <div className="grid grid-cols-3 gap-2">
            {RING_LAYERS.map((l) => (
              <ChoiceChip key={l} selected={layer === l} onClick={() => setLayer(l)} className="min-h-[40px] text-sm">{t(LAYER_KEY[l])}</ChoiceChip>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["along", "across"] as const).map((d) => (
              <ChoiceChip key={d} selected={direction === d} onClick={() => setDirection(d)} className="min-h-[40px] text-sm">{t(d === "along" ? "party.ship.along" : "party.ship.across")}</ChoiceChip>
            ))}
          </div>
        </div>
      )}
      <BattleshipRing layers={rings ? RING_LAYERS : [""]} toneOf={toneOf} onPick={pick} activeLayer={rings ? layer : undefined}>
        {left.length > 0 ? (
          <>
            <span className="text-xs text-muted-foreground">{t("party.ship.next")}</span>
            <span className="font-display text-3xl font-bold tabular-nums">{left[0]}</span>
            <span className="text-xs text-muted-foreground">{t("party.ship.fields")}</span>
          </>
        ) : (
          <span className="text-sm font-semibold text-primary">{t("party.ship.allPlaced")}</span>
        )}
      </BattleshipRing>
      {blocked && <p className="text-center text-sm text-destructive">{t("party.ship.blocked")}</p>}
      <div className="flex gap-2">
        <Button variant="outline" className="h-12 flex-1 rounded-xl" onClick={() => { setBlocked(false); setPlaced(randomFleet(options)); }}>{t("party.ship.random")}</Button>
        <Button variant="outline" className="h-12 flex-1 rounded-xl" disabled={placed.length === 0} onClick={() => { setBlocked(false); setPlaced([]); }}>{t("party.ship.reset")}</Button>
      </div>
      <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" disabled={left.length > 0} onClick={() => onDone(placed)}>
        {t("party.ship.done")}
      </Button>
    </section>
  );
};

export default BattleshipPlacement;
