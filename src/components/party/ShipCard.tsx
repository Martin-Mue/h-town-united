import { Check, Ship, Skull } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

/**
 * What a ship card says. Placement: still to place, the one being placed now, placed. Play: afloat or sunk (a hit
 * that has not sunk the ship is not shown: the table does not know which ship of the fleet it was).
 */
export type ShipCardState = "open" | "current" | "placed" | "afloat" | "sunk";

interface ShipCardProps {
  /** Fields the ship covers; this also names the type (patrol boat ... carrier). */
  length: number;
  state: ShipCardState;
  /** Makes the card a button (placement: pick the ship, or take a placed one back). */
  onClick?: () => void;
  /** Smaller card for the fleet strips of the play screen. */
  compact?: boolean;
  /** Spoken extra, e.g. what a tap does. */
  hint?: string;
}

const STATE_CLASS: Record<ShipCardState, string> = {
  open: "border-dashed border-border bg-card text-muted-foreground",
  current: "border-primary bg-primary/15 text-foreground",
  placed: "border-primary/60 bg-primary/10 text-foreground",
  afloat: "border-border bg-muted/40 text-foreground",
  sunk: "border-destructive/60 bg-destructive/15 text-destructive",
};
const PIP_CLASS: Record<ShipCardState, string> = {
  open: "bg-muted-foreground/40",
  current: "bg-primary",
  placed: "bg-primary",
  afloat: "bg-muted-foreground/60",
  sunk: "bg-destructive",
};

/** One ship of a fleet as a card: its name, one pip per field, and what state it is in. The same card is used while placing and while playing. */
const ShipCard = ({ length, state, onClick, compact = false, hint }: ShipCardProps) => {
  const { t } = useLanguage();
  const name = t(`party.ship.type.${length}`);
  const stateText = t(`party.ship.state.${state}`);
  const body = (
    <>
      {state === "current" && <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-xl border-2 border-primary motion-safe:animate-ship-ping" />}
      {state === "sunk" ? <Skull className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} aria-hidden="true" /> : <Ship className={compact ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"} aria-hidden="true" />}
      <span className="min-w-0 flex-1 text-left">
        <span className={`block font-semibold leading-tight ${compact ? "truncate text-xs" : "break-words text-[13px]"} ${state === "sunk" ? "line-through" : ""}`}>{name}</span>
        <span className="mt-1 flex gap-[3px]" aria-hidden="true">
          {Array.from({ length }, (_, i) => <span key={i} className={`block rounded-[2px] ${compact ? "h-1.5 w-2" : "h-2 w-3"} ${PIP_CLASS[state]}`} />)}
        </span>
      </span>
      {!compact && state === "placed" && (
        <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow motion-safe:animate-ship-snap"><Check className="h-3.5 w-3.5" /></span>
      )}
    </>
  );
  const className = `relative flex items-center gap-2 rounded-xl border ${compact ? "px-2 py-1" : "min-h-[52px] px-2.5 py-2"} transition-colors ${STATE_CLASS[state]}`;
  const label = `${name}, ${length} ${t("party.ship.fields")}, ${stateText}${hint ? `. ${hint}` : ""}`;
  if (!onClick) return <div className={className} aria-label={label} role="img">{body}</div>;
  return <button type="button" onClick={onClick} aria-label={label} aria-pressed={state === "current"} className={`${className} w-full touch-manipulation text-left active:scale-[0.98]`}>{body}</button>;
};

export default ShipCard;
