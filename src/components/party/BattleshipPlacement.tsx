import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { BATTLESHIP_FLEET, canPlaceShip, randomFleet, shipSegments } from "@/utils/partyGames";
import BattleshipRing, { type RingTone } from "./BattleshipRing";

interface PlacedShip {
  length: number;
  segments: number[];
}

/** The ships of the fleet that are not placed yet, longest first as in BATTLESHIP_FLEET. */
const stillToPlace = (placed: PlacedShip[]): number[] => {
  const left = [...BATTLESHIP_FLEET];
  for (const ship of placed) {
    const at = left.indexOf(ship.length);
    if (at >= 0) left.splice(at, 1);
  }
  return left;
};

/**
 * One human player hides their fleet for Battleship. The phone first asks to be handed over, so the others do not
 * see the ships: tap a number to put the next ship there (it covers that number and its neighbours clockwise),
 * tap a placed ship to take it back.
 */
const BattleshipPlacement = ({ playerName, onDone }: { playerName: string; onDone: (fleet: number[][]) => void }) => {
  const { t } = useLanguage();
  const [covered, setCovered] = useState(true);
  const [placed, setPlaced] = useState<PlacedShip[]>([]);
  const left = stillToPlace(placed);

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

  const toneOf = (segment: number): RingTone => (placed.some((s) => s.segments.includes(segment)) ? "mine" : "water");
  const pick = (segment: number) => {
    const existing = placed.find((s) => s.segments.includes(segment));
    if (existing) { setPlaced((prev) => prev.filter((s) => s !== existing)); return; }
    if (left.length === 0) return;
    const segments = shipSegments(segment, left[0]);
    if (canPlaceShip(placed.map((s) => s.segments), segments)) setPlaced((prev) => [...prev, { length: left[0], segments }]);
  };
  const random = () => setPlaced(randomFleet().map((segments) => ({ length: segments.length, segments })));

  return (
    <section className="space-y-3">
      <div>
        <h2 className="break-words font-display text-2xl font-bold leading-tight">{playerName}</h2>
        <p className="text-sm text-muted-foreground">{t("party.ship.placeHint")}</p>
      </div>
      <BattleshipRing toneOf={toneOf} onPick={pick}>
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
      <div className="flex gap-2">
        <Button variant="outline" className="h-12 flex-1 rounded-xl" onClick={random}>{t("party.ship.random")}</Button>
        <Button variant="outline" className="h-12 flex-1 rounded-xl" disabled={placed.length === 0} onClick={() => setPlaced([])}>{t("party.ship.reset")}</Button>
      </div>
      <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" disabled={left.length > 0} onClick={() => onDone(placed.map((s) => s.segments))}>
        {t("party.ship.done")}
      </Button>
    </section>
  );
};

export default BattleshipPlacement;
