import { ArrowDown, ArrowUp, Lock, LockOpen } from "lucide-react";
import type { VaultResult } from "@/utils/partyGames";

/** The numbers a lock can have: 1 to 20 shown as two rows of ten. */
const DIAL_NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);

interface VaultViewProps {
  lockCount: number;
  unlocked: number;
  /** The secret number of every lock; 0 where it is not known on this device (only opened locks show theirs). */
  code: number[];
  /** The secret number of the lock in work lies above lo and below hi. */
  lo: number;
  hi: number;
  /** What the last dart told, the number it hit, and an id that changes with every dart so the effects replay. */
  result: VaultResult | null;
  guess: number;
  effectId: string;
  labels: { lock: string; between: string };
}

/**
 * The vault of the player in turn: the locks (an opened one shows its number), a dial of 1 to 20 on which every
 * number the secret cannot be fades out, and an arrow for the last "higher" or "lower".
 */
const VaultView = ({ lockCount, unlocked, code, lo, hi, result, guess, effectId, labels }: VaultViewProps) => (
  <section className="space-y-3 rounded-2xl border border-border bg-card p-3">
    <ol className="flex items-center justify-center gap-3">
      {Array.from({ length: lockCount }, (_, i) => {
        const open = i < unlocked;
        const justOpened = open && i === unlocked - 1 && result === "open";
        const Icon = open ? LockOpen : Lock;
        return (
          <li key={i} className={`flex h-16 w-14 flex-col items-center justify-center rounded-xl border ${
            open ? "border-accent/50 bg-accent/15 text-accent" : i === unlocked ? "border-primary bg-primary/10 text-primary ring-2 ring-primary/40" : "border-dashed border-border text-muted-foreground"
          }`}>
            <span key={justOpened ? effectId : "still"} className={justOpened ? "motion-safe:animate-lock-open" : ""}>
              <Icon className="h-6 w-6" aria-hidden="true" />
            </span>
            {open && code[i] > 0 && (
              <span key={justOpened ? effectId : "digit"} className="font-display text-base font-bold leading-none tabular-nums motion-safe:animate-digit-reveal">{code[i]}</span>
            )}
            <span className="sr-only">{labels.lock} {i + 1}</span>
          </li>
        );
      })}
    </ol>

    <div className="grid grid-cols-10 gap-1" aria-hidden="true">
      {DIAL_NUMBERS.map((n) => {
        const possible = n > lo && n < hi;
        const lastGuess = n === guess && (result === "higher" || result === "lower");
        return (
          <span
            key={n}
            className={`flex h-9 items-center justify-center rounded-lg border font-display text-[13px] font-bold tabular-nums transition-[opacity,transform] duration-500 motion-reduce:transition-none ${
              possible ? "border-primary/40 bg-primary/10 text-foreground" : "scale-90 border-transparent bg-muted text-muted-foreground opacity-30"
            } ${lastGuess ? "ring-2 ring-accent" : ""}`}
          >
            {n}
          </span>
        );
      })}
    </div>

    <p className="flex items-center justify-center gap-2 text-center text-sm text-muted-foreground">
      {(result === "higher" || result === "lower") && (
        <span key={effectId} aria-hidden="true" className={`flex h-8 w-8 items-center justify-center rounded-full bg-accent/20 text-accent ${result === "higher" ? "motion-safe:animate-arrow-up" : "motion-safe:animate-arrow-down"}`}>
          {result === "higher" ? <ArrowUp className="h-5 w-5" /> : <ArrowDown className="h-5 w-5" />}
        </span>
      )}
      <span>
        {labels.lock} {Math.min(unlocked + 1, lockCount)} {labels.between}{" "}
        <span className="font-display text-lg font-bold tabular-nums text-foreground">{lo + 1}</span> – <span className="font-display text-lg font-bold tabular-nums text-foreground">{hi - 1}</span>
      </span>
    </p>
  </section>
);

export default VaultView;
