import type { AutodartsSource, AutodartsSources } from "@/lib/autodartsClient";

/** The connected Autodarts boards a party game can take its darts from (own account first, then club boards). */
export const connectedPartySources = (sources: AutodartsSources): AutodartsSource[] => [
  ...(sources.account?.status === "connected" ? [{ kind: "account" } as AutodartsSource] : []),
  ...sources.clubBoards.filter((b) => b.status === "connected").map((b) => ({ kind: "board", boardNumber: b.boardNumber }) as AutodartsSource),
];
