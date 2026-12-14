import { golfScoreTone, type GolfScoreTone } from "@/utils/golfScoring";
import { golfTotal, type GolfHole, type PartyPlayer } from "@/utils/partyGames";

interface GolfScoreCardProps {
  players: PartyPlayer[];
  course: GolfHole[];
  maxStrokes: number;
  /** The hole in play (highlighted); -1 once the game is over. */
  currentHole: number;
  labels: { hole: string; par: string; total: string };
}

/** Colour and shape tell the result without the colour alone: round under par, square over par, filled for a hole in one. */
const TONE_CLASS: Record<GolfScoreTone, string> = {
  ace: "rounded-full bg-accent text-accent-foreground font-bold",
  birdie: "rounded-full border border-accent bg-accent/20 text-accent font-bold",
  par: "text-foreground",
  bogey: "rounded-sm border border-primary/60 bg-primary/10 text-primary",
  worse: "rounded-sm border border-destructive/60 bg-destructive/10 text-destructive",
  failed: "rounded-sm bg-destructive text-destructive-foreground font-bold",
};

/** The scorecard of a minigolf game: every hole with its par, every player's strokes on it, the total. */
const GolfScoreCard = ({ players, course, maxStrokes, currentHole, labels }: GolfScoreCardProps) => (
  <section className="overflow-x-auto rounded-2xl border border-border bg-card" aria-label={labels.total}>
    <table className="w-full min-w-max border-collapse text-center text-xs tabular-nums">
      <thead>
        <tr className="text-muted-foreground">
          <th scope="col" className="sticky left-0 z-10 bg-card px-2 py-1.5 text-left font-medium">{labels.hole}</th>
          {course.map((_, i) => (
            <th key={i} scope="col" className={`px-1.5 py-1.5 font-semibold ${i === currentHole ? "text-primary" : ""}`}>{i + 1}</th>
          ))}
          <th scope="col" className="px-2 py-1.5 font-semibold">{labels.total}</th>
        </tr>
        <tr className="border-b border-border text-muted-foreground">
          <th scope="row" className="sticky left-0 z-10 bg-card px-2 py-1 text-left font-medium">{labels.par}</th>
          {course.map((hole, i) => <td key={i} className="px-1.5 py-1">{hole.par}</td>)}
          <td className="px-2 py-1">{course.reduce((sum, hole) => sum + hole.par, 0)}</td>
        </tr>
      </thead>
      <tbody>
        {players.map((p, row) => (
          <tr key={row} className="border-b border-border/50 last:border-0">
            <th scope="row" className="sticky left-0 z-10 max-w-[6.5rem] truncate bg-card px-2 py-1.5 text-left text-[13px] font-semibold">{p.name}</th>
            {course.map((hole, i) => {
              const strokes = p.holeScores[i];
              return (
                <td key={i} className={`px-1 py-1 ${i === currentHole ? "bg-primary/5" : ""}`}>
                  {strokes === undefined
                    ? <span className="text-muted-foreground/50">·</span>
                    : <span className={`mx-auto flex h-6 w-6 items-center justify-center text-[13px] ${TONE_CLASS[golfScoreTone(strokes, hole.par, maxStrokes)]}`}>{strokes}</span>}
                </td>
              );
            })}
            <td className="px-2 py-1 font-display text-sm font-bold">{golfTotal(p)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </section>
);

export default GolfScoreCard;
