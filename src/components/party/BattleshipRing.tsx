import type { ReactNode } from "react";
import { SEGMENTS_CLOCKWISE } from "@/utils/dartboardGeometry";

/** How one field of the sea looks: open water, a shot into nothing, a hit, a sunk ship, or the viewer's own ship. */
export type RingTone = "water" | "miss" | "hit" | "sunk" | "mine" | "mineHit" | "exposed" | "ghost" | "ghostBad";

const TONE_CLASS: Record<RingTone, string> = {
  water: "border-border bg-card text-foreground",
  miss: "border-border bg-muted text-muted-foreground opacity-60",
  hit: "border-destructive bg-destructive/25 text-destructive",
  sunk: "border-destructive bg-destructive text-destructive-foreground",
  mine: "border-primary bg-primary/20 text-primary",
  mineHit: "border-destructive bg-destructive/30 text-primary",
  // A field where a dart found a ship of the shooter (friendly fire off): everybody knows a ship lies there.
  exposed: "border-dashed border-accent bg-accent/15 text-foreground",
  // Placement: the ship that would be put here, and the same when it does not fit.
  ghost: "border-primary border-dashed bg-primary/30 text-foreground",
  ghostBad: "border-destructive border-dashed bg-destructive/25 text-destructive",
};
const DOT_CLASS: Record<RingTone, string> = {
  water: "bg-border",
  miss: "bg-muted-foreground/40",
  hit: "bg-destructive/60",
  sunk: "bg-destructive",
  mine: "bg-primary",
  mineHit: "bg-primary ring-1 ring-destructive",
  exposed: "bg-accent",
  ghost: "bg-primary/70 ring-2 ring-primary",
  ghostBad: "bg-destructive/70 ring-2 ring-destructive",
};

/** What the last dart did to which fields; the fields flare up once (the id changes with every dart so the effect replays). */
export interface RingEffect {
  cells: string[];
  kind: "hit" | "sunk" | "water" | "near" | "place";
  id: string;
}
const EFFECT_CLASS: Record<RingEffect["kind"], string> = {
  hit: "motion-safe:animate-ship-hit",
  sunk: "motion-safe:animate-ship-sunk",
  water: "motion-safe:animate-ship-splash",
  near: "motion-safe:animate-ship-near",
  place: "motion-safe:animate-ship-snap",
};

interface BattleshipRingProps {
  /** The flare of the last dart. */
  effect?: RingEffect | null;
  /** The ring suffixes of a number: [""] when a number is one field, ["S", "D", "T"] when its rings are fields of their own. */
  layers: string[];
  /** Tone of a field by its id ("20", or "20T" with rings). */
  toneOf: (cell: string) => RingTone;
  onPick?: (number: number) => void;
  /** Rings: the ring that a tap on a number is about; its dot gets an outline. */
  activeLayer?: string;
  /** Numbers announced as hot. */
  hotNumbers?: number[];
  /** Width limit of the ring; the play screen shares the phone with the score pad, so it uses a smaller one. */
  maxWidthClass?: string;
  /** Spoken name of a field state, so the colours are not the only way to tell them apart (screen readers). */
  toneLabel?: (tone: RingTone) => string;
  /** Rings: spoken name of a ring ("S", "D", "T"), for the label of a number whose rings are fields of their own. */
  layerName?: (layer: string) => string;
  /** Shown in the middle of the ring. */
  children?: ReactNode;
}

/**
 * The 20 numbers of the board as a ring in the order they sit on the board, 20 at the top and clockwise. A ship is
 * a run of neighbours on this ring, so the ring shows exactly what the real board has next to each other. With rings
 * each number carries three dots for its single, double and treble.
 */
const BattleshipRing = ({ layers, toneOf, onPick, activeLayer, hotNumbers = [], effect, maxWidthClass = "max-w-[340px]", toneLabel, layerName, children }: BattleshipRingProps) => {
  const split = layers.length > 1;
  const flare = (cell: string) => (effect?.cells.includes(cell) ? EFFECT_CLASS[effect.kind] : "");
  return (
    <div className={`relative mx-auto aspect-square w-full ${maxWidthClass}`}>
      {SEGMENTS_CLOCKWISE.map((number, index) => {
        const angle = (index * 18 * Math.PI) / 180;
        const left = 50 + Math.sin(angle) * 40;
        const top = 50 - Math.cos(angle) * 40;
        const hot = hotNumbers.includes(number);
        return (
          <div key={number} style={{ left: `${left}%`, top: `${top}%` }} className="absolute h-[13%] w-[13%] -translate-x-1/2 -translate-y-1/2">
          <button
            key={split ? number : `${number}-${effect?.id ?? ""}`}
            type="button"
            disabled={!onPick}
            aria-label={toneLabel ? (split ? `${number}: ${layers.map((l) => `${layerName ? layerName(l) : l} ${toneLabel(toneOf(`${number}${l}`))}`).join(", ")}` : `${number}: ${toneLabel(toneOf(`${number}${layers[0]}`))}`) : undefined}
            onClick={() => onPick?.(number)}
            className={`flex h-full w-full flex-col items-center justify-center rounded-full border-2 font-display text-[15px] font-bold leading-none tabular-nums transition-colors disabled:cursor-default ${
              split ? `${hot ? "border-accent bg-accent/15" : "border-border bg-card"} text-foreground` : `${TONE_CLASS[toneOf(`${number}${layers[0]}`)]} ${flare(`${number}${layers[0]}`)}`
            }`}
          >
            {number}
            {split && (
              <span className="mt-[2px] flex gap-[2px]">
                {layers.map((layer) => (
                  <span key={`${layer}-${flare(`${number}${layer}`) ? effect?.id : ""}`} className={`block h-[7px] w-[7px] rounded-full ${DOT_CLASS[toneOf(`${number}${layer}`)]} ${flare(`${number}${layer}`)} ${activeLayer === layer ? "outline outline-1 outline-offset-1 outline-primary" : ""}`} />
                ))}
              </span>
            )}
          </button>
          </div>
        );
      })}
      <div className="absolute inset-[22%] flex flex-col items-center justify-center gap-1 text-center">{children}</div>
    </div>
  );
};

export default BattleshipRing;

const LEGEND: { tone: RingTone; key: string }[] = [
  { tone: "water", key: "party.ship.legend.water" },
  { tone: "miss", key: "party.ship.legend.miss" },
  { tone: "hit", key: "party.ship.legend.hit" },
  { tone: "sunk", key: "party.ship.legend.sunk" },
];
/** What the colours of the ring mean. */
export const BattleshipLegend = ({ label, showMine, mineLabel, showExposed = false, exposedLabel = "" }: { label: (key: string) => string; showMine: boolean; mineLabel: string; showExposed?: boolean; exposedLabel?: string }) => (
  <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
    {LEGEND.map((item) => (
      <li key={item.key} className="flex items-center gap-1"><span className={`block h-2.5 w-2.5 rounded-full ${DOT_CLASS[item.tone]}`} />{label(item.key)}</li>
    ))}
    {showMine && <li className="flex items-center gap-1"><span className={`block h-2.5 w-2.5 rounded-full ${DOT_CLASS.mine}`} />{mineLabel}</li>}
    {showExposed && <li className="flex items-center gap-1"><span className={`block h-2.5 w-2.5 rounded-full ${DOT_CLASS.exposed}`} />{exposedLabel}</li>}
  </ul>
);
