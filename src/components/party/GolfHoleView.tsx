import { CircleDot, Flag } from "lucide-react";
import { cellLabel, type GolfHole, type GolfResult } from "@/utils/partyGames";

interface GolfHoleViewProps {
  hole: GolfHole;
  /** Index of the field the ball has to reach next (the hole's length when it is in the cup). */
  ballAt: number;
  strokes: number;
  maxStrokes: number;
  labels: { tee: string; cup: string; strokes: string };
  /** The field the last dart hit, to flash it. */
  lastCell: string;
  /** What the last stroke did (null when the last dart was not a golf stroke), and an id that changes with every stroke so the effect replays. */
  result: GolfResult | null;
  effectId: string;
}

/** What the ball does after a stroke: hops to the next field, shakes in the rough, splashes in the water, sinks into the cup. */
const BALL_MOTION: Partial<Record<GolfResult, string>> = {
  advance: "motion-safe:animate-ball-hop",
  shortcut: "motion-safe:animate-ball-hop",
  rough: "motion-safe:animate-ship-shake",
  cup: "motion-safe:animate-ball-sink",
};

/**
 * The hole in play as a path from the tee to the cup: fields passed are filled, the next one is highlighted, and the
 * ball rolls along a track under the fields (only transform and opacity move, so it stays smooth on a phone).
 */
const GolfHoleView = ({ hole, ballAt, strokes, maxStrokes, labels, lastCell, result, effectId }: GolfHoleViewProps) => {
  const slots = hole.fields.length + 1; // the tee, then every field
  const column = Math.min(ballAt, hole.fields.length);
  return (
    <section className="space-y-1 rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-[0.1em] text-muted-foreground">
        <span>{labels.tee}</span>
        <span className="tabular-nums">{labels.strokes} {strokes}/{maxStrokes}</span>
      </div>
      <ol className="grid" style={{ gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))` }}>
        <li className="px-0.5" aria-hidden="true">
          <span className="flex h-12 items-center justify-center rounded-xl border border-dashed border-border text-muted-foreground"><CircleDot className="h-5 w-5" /></span>
        </li>
        {hole.fields.map((field, i) => {
          const passed = i < ballAt;
          const next = i === ballAt;
          const cup = i === hole.fields.length - 1;
          return (
            <li key={field} className="min-w-0 px-0.5">
              <span
                aria-current={next ? "step" : undefined}
                className={`flex h-12 min-w-0 flex-col items-center justify-center rounded-xl border font-display text-base font-bold tabular-nums transition-colors ${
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
      {/* The track: a line under the fields and the ball on it. */}
      <div className="relative h-7" aria-hidden="true">
        <div className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-border" />
        <div
          className="absolute left-0 top-0 h-7 transition-transform duration-700 ease-in-out motion-reduce:transition-none"
          style={{ width: `${100 / slots}%`, transform: `translateX(${column * 100}%)` }}
        >
          <div key={effectId} className="relative mx-auto flex h-7 w-7 items-center justify-center">
            {result === "water" && <span className="absolute h-4 w-4 rounded-full motion-safe:animate-ship-splash" />}
            <span className={`block h-4 w-4 rounded-full border border-border bg-foreground shadow ${result ? BALL_MOTION[result] ?? "" : ""}`} />
          </div>
        </div>
      </div>
    </section>
  );
};

export default GolfHoleView;
