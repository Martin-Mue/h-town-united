/** How a minigolf hole went compared with its par: decides the colour of a score on the scorecard. */
export type GolfScoreTone = "ace" | "birdie" | "par" | "bogey" | "worse" | "failed";

/**
 * `strokes` is the score of the hole as the rules count it: the strokes taken when the ball went in, one more than
 * the stroke limit when it did not (so anything above the limit is a hole that was not finished).
 */
export function golfScoreTone(strokes: number, par: number, maxStrokes: number): GolfScoreTone {
  if (strokes > maxStrokes) return "failed";
  if (strokes === 1 && par > 1) return "ace";
  if (strokes < par) return "birdie";
  if (strokes === par) return "par";
  if (strokes === par + 1) return "bogey";
  return "worse";
}

/** Total over par for the holes played so far (negative = under par). */
export const golfOverPar = (scores: number[], pars: number[]): number =>
  scores.reduce((sum, strokes, i) => sum + strokes - (pars[i] ?? 0), 0);
