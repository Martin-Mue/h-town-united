import type { OnlineRoomPlayer, OnlineRoomProgressRow } from "@/lib/onlineRooms";

/** What a player's device reports to a training room (see submit_online_room_progress). */
export interface TrainingProgress {
  darts: number;
  /** Hits so far (what counts as a hit depends on the drill); null when not reported. */
  hits: number | null;
  /** The comparable result of the drill so far (null while the drill has none, or when the run gives none). */
  value: number | null;
  higherIsBetter: boolean;
  label: string;
}

export interface TrainingStanding {
  seat: number;
  name: string;
  finished: boolean;
  progress: TrainingProgress | null;
  /** 1 = best; players with equal results share a rank. Null until the player has a finished, comparable result. */
  rank: number | null;
}

const toProgress = (data: Record<string, unknown> | undefined): TrainingProgress | null => {
  if (!data || typeof data.darts !== "number") return null;
  return {
    darts: data.darts,
    hits: typeof data.hits === "number" ? data.hits : null,
    value: typeof data.value === "number" ? data.value : null,
    higherIsBetter: data.higherIsBetter === true,
    label: typeof data.label === "string" ? data.label : "",
  };
};

/**
 * The table of a training room: finished runs with a result first, ranked best to worst (ties share a rank), then
 * finished runs without a comparable result, then the players still throwing (by seat).
 */
export function trainingStandings(players: Pick<OnlineRoomPlayer, "seat" | "name">[], rows: Pick<OnlineRoomProgressRow, "seat" | "data" | "finished">[]): TrainingStanding[] {
  const bySeat = new Map(rows.map((r) => [r.seat, r]));
  const all: TrainingStanding[] = players.map((p) => {
    const row = bySeat.get(p.seat);
    return { seat: p.seat, name: p.name, finished: !!row?.finished, progress: toProgress(row?.data), rank: null };
  });
  const higherIsBetter = all.find((s) => s.progress)?.progress?.higherIsBetter ?? false;
  const ranked = all.filter((s) => s.finished && s.progress?.value != null)
    .sort((a, b) => (higherIsBetter ? (b.progress!.value as number) - (a.progress!.value as number) : (a.progress!.value as number) - (b.progress!.value as number)) || a.seat - b.seat);
  ranked.forEach((s, i) => {
    const before = ranked[i - 1];
    s.rank = before && before.progress!.value === s.progress!.value ? (before.rank as number) : i + 1;
  });
  const finishedWithout = all.filter((s) => s.finished && s.progress?.value == null).sort((a, b) => a.seat - b.seat);
  const running = all.filter((s) => !s.finished).sort((a, b) => a.seat - b.seat);
  return [...ranked, ...finishedWithout, ...running];
}

/** True once every seated player has finished. */
export const allFinished = (standings: TrainingStanding[]): boolean => standings.length > 0 && standings.every((s) => s.finished);
