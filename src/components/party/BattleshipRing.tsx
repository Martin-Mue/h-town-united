import type { ReactNode } from "react";
import { SEGMENTS_CLOCKWISE } from "@/utils/dartboardGeometry";

/** How one number of the sea looks: open water, a shot into nothing, a hit, a sunk ship, or the viewer's own ship. */
export type RingTone = "water" | "miss" | "hit" | "sunk" | "mine" | "mineHit";

const TONE_CLASS: Record<RingTone, string> = {
  water: "border-border bg-card text-foreground",
  miss: "border-border bg-muted text-muted-foreground opacity-60",
  hit: "border-destructive bg-destructive/25 text-destructive",
  sunk: "border-destructive bg-destructive text-destructive-foreground",
  mine: "border-primary bg-primary/20 text-primary",
  mineHit: "border-destructive bg-destructive/30 text-primary",
};

interface BattleshipRingProps {
  toneOf: (segment: number) => RingTone;
  onPick?: (segment: number) => void;
  /** Width limit of the ring; the play screen shares the phone with the score pad, so it uses a smaller one. */
  maxWidthClass?: string;
  /** Shown in the middle of the ring. */
  children?: ReactNode;
}

/**
 * The 20 numbers of the board as a ring in the order they sit on the board, 20 at the top and clockwise. A ship is
 * a run of neighbours on this ring, so the ring shows exactly what the real board has next to each other.
 */
const BattleshipRing = ({ toneOf, onPick, maxWidthClass = "max-w-[340px]", children }: BattleshipRingProps) => (
  <div className={`relative mx-auto aspect-square w-full ${maxWidthClass}`}>
    {SEGMENTS_CLOCKWISE.map((segment, index) => {
      const angle = (index * 18 * Math.PI) / 180;
      const left = 50 + Math.sin(angle) * 40;
      const top = 50 - Math.cos(angle) * 40;
      return (
        <button
          key={segment}
          type="button"
          disabled={!onPick}
          onClick={() => onPick?.(segment)}
          style={{ left: `${left}%`, top: `${top}%` }}
          className={`absolute flex h-[13%] w-[13%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 font-display text-[15px] font-bold tabular-nums transition-colors disabled:cursor-default ${TONE_CLASS[toneOf(segment)]}`}
        >
          {segment}
        </button>
      );
    })}
    <div className="absolute inset-[22%] flex flex-col items-center justify-center gap-1 text-center">{children}</div>
  </div>
);

export default BattleshipRing;
