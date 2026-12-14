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
const ShotBanner = ({ event, text, effectId, sunk = [] }: { event: PartyEvent; text: string; effectId: string; /** Ships this dart sank: their names pop up one after the other. */ sunk?: string[] }) => {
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
      <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">{text}</span>
      {sunk.length > 0 && (
        <ul className="flex shrink-0 flex-col items-end gap-1">
          {sunk.map((name, i) => (
            <li key={name} style={{ animationDelay: `${0.35 + i * 0.25}s` }} className="rounded-md bg-background/25 px-2 py-0.5 text-xs font-bold uppercase tracking-wide motion-safe:animate-ship-reveal">{name}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default ShotBanner;
