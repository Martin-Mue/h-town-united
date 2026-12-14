import { Lock, LockOpen } from "lucide-react";

interface VaultViewProps {
  lockCount: number;
  unlocked: number;
  /** The secret number of the lock in work lies above lo and below hi. */
  lo: number;
  hi: number;
  labels: { lock: string; between: string };
}

/** The vault of the player in turn: the locks, and the range the current secret number is known to be in. */
const VaultView = ({ lockCount, unlocked, lo, hi, labels }: VaultViewProps) => (
  <section className="space-y-3 rounded-2xl border border-border bg-card p-3">
    <ol className="flex items-center justify-center gap-3">
      {Array.from({ length: lockCount }, (_, i) => {
        const open = i < unlocked;
        const Icon = open ? LockOpen : Lock;
        return (
          <li key={i} className={`flex h-14 w-14 flex-col items-center justify-center rounded-xl border ${
            open ? "border-accent/50 bg-accent/15 text-accent" : i === unlocked ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/40" : "border-dashed border-border text-muted-foreground"
          }`}>
            <Icon className="h-6 w-6" aria-hidden="true" />
            <span className="sr-only">{labels.lock} {i + 1}</span>
          </li>
        );
      })}
    </ol>
    <p className="text-center text-sm text-muted-foreground">
      {labels.lock} {Math.min(unlocked + 1, lockCount)} {labels.between}{" "}
      <span className="font-display text-lg font-bold tabular-nums text-foreground">{lo + 1}</span> – <span className="font-display text-lg font-bold tabular-nums text-foreground">{hi - 1}</span>
    </p>
  </section>
);

export default VaultView;
