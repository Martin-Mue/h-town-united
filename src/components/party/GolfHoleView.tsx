import { Flag } from "lucide-react";
import { cellLabel, type GolfHole } from "@/utils/partyGames";

interface GolfHoleViewProps {
  hole: GolfHole;
  /** Index of the field the ball has to reach next (the hole's length when it is in the cup). */
  ballAt: number;
  strokes: number;
  maxStrokes: number;
  labels: { tee: string; cup: string; strokes: string };
  /** The field the last dart hit, to flash it. */
  lastCell: string;
}

/** The hole in play as a path from the tee to the cup: fields passed are filled, the next one is highlighted. */
const GolfHoleView = ({ hole, ballAt, strokes, maxStrokes, labels, lastCell }: GolfHoleViewProps) => (
  <section className="space-y-2 rounded-2xl border border-border bg-card p-3">
    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-[0.1em] text-muted-foreground">
      <span>{labels.tee}</span>
      <span className="tabular-nums">{labels.strokes} {strokes}/{maxStrokes}</span>
    </div>
    <ol className="flex items-center gap-1.5">
      {hole.fields.map((field, i) => {
        const passed = i < ballAt;
        const next = i === ballAt;
        const cup = i === hole.fields.length - 1;
        return (
          <li key={field} className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              aria-current={next ? "step" : undefined}
              className={`flex h-12 min-w-0 flex-1 flex-col items-center justify-center rounded-xl border font-display text-base font-bold tabular-nums transition-colors ${
                passed ? "border-accent/50 bg-accent/20 text-accent" : next ? "border-primary bg-primary/15 text-primary ring-2 ring-primary/40" : "border-dashed border-border text-muted-foreground"
              } ${lastCell === field ? "motion-safe:animate-ship-hit" : ""}`}
            >
              {cup ? <Flag className="h-3.5 w-3.5" aria-label={labels.cup} /> : null}
              {cellLabel(field)}
            </span>
          </li>
        );
      })}
    </ol>
  </section>
);

export default GolfHoleView;
