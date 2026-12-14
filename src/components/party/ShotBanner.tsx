import { Flame, Rocket, ShieldAlert, Skull, Thermometer, Waves, type LucideIcon } from "lucide-react";
import type { PartyEvent } from "@/utils/partyGames";

const LOOK: Partial<Record<PartyEvent["kind"], { icon: LucideIcon; className: string }>> = {
  hit: { icon: Flame, className: "border-destructive bg-destructive/15 text-destructive" },
  sunk: { icon: Skull, className: "border-destructive bg-destructive text-destructive-foreground" },
  water: { icon: Waves, className: "border-primary/40 bg-primary/10 text-primary" },
  own: { icon: ShieldAlert, className: "border-accent bg-accent/15 text-accent" },
  near: { icon: Thermometer, className: "border-accent bg-accent/15 text-accent" },
  salvo: { icon: Rocket, className: "border-accent bg-accent/15 text-accent" },
};
const PLAIN = "border-border bg-card text-muted-foreground";

/** The result of the last dart as a banner that pops up (and shakes on a hit), the colour and icon telling the result at a glance. */
const ShotBanner = ({ event, text, effectId }: { event: PartyEvent; text: string; effectId: string }) => {
  const look = LOOK[event.kind];
  const Icon = look?.icon ?? Waves;
  const strong = event.kind === "hit" || event.kind === "sunk";
  return (
    <div
      key={effectId}
      aria-live="polite"
      className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 motion-safe:animate-banner-pop ${strong ? "motion-safe:[animation:banner-pop_0.35s_ease-out_both,ship-shake_0.45s_ease-in-out_0.3s_both]" : ""} ${look?.className ?? PLAIN}`}
    >
      <Icon className={`h-6 w-6 shrink-0 ${event.kind === "sunk" ? "motion-safe:animate-pulse" : ""}`} aria-hidden="true" />
      <span className="text-sm font-semibold leading-tight">{text}</span>
    </div>
  );
};

export default ShotBanner;
