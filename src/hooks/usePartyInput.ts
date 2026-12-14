import { useCallback, useEffect, useState } from "react";
import { useClubBranding } from "@/contexts/ClubBrandingContext";
import { clubHasFeature } from "@/lib/planFeatures";
import { loadAutodartsSources, type AutodartsSource, type AutodartsSources } from "@/lib/autodartsClient";
import { connectedPartySources } from "@/lib/partyAutodarts";
import type { InputMethod } from "@/lib/onlineRooms";

/**
 * How THIS device gets its darts into a party game: the keypad, the phone camera or an Autodarts board.
 * It is a choice of the device, never of the game: in an online room every player has their own.
 */
export function usePartyInput(loadSources: boolean) {
  const { clubId, club } = useClubBranding();
  const autodartsAvailable = clubHasFeature(club?.plan_tier, "autodarts");
  const cameraAvailable = clubHasFeature(club?.plan_tier, "camera");
  const [sources, setSources] = useState<AutodartsSources>({ account: null, clubBoards: [] });
  const [method, setMethodState] = useState<InputMethod>("manual");
  const [source, setSource] = useState<AutodartsSource | null>(null);

  useEffect(() => {
    if (!clubId || !autodartsAvailable || !loadSources) return;
    let cancelled = false;
    loadAutodartsSources()
      .then((loaded) => { if (!cancelled) setSources(loaded); })
      .catch((e) => console.warn("Autodarts sources unavailable", e));
    return () => { cancelled = true; };
  }, [clubId, autodartsAvailable, loadSources]);

  const connected = connectedPartySources(sources);
  const autodartsOffered = autodartsAvailable && connected.length > 0;

  const setMethod = useCallback((next: InputMethod) => {
    setMethodState(next);
    if (next === "autodarts") setSource((current) => current ?? connected[0] ?? null);
    // `connected` is derived from `sources`; reading it at call time is what is wanted
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources]);

  // Autodarts only counts as chosen while there is a board to take the darts from.
  const effectiveMethod: InputMethod = method === "autodarts" && !(autodartsOffered && source) ? "manual" : method;

  return { method: effectiveMethod, setMethod, source, setSource, sources, autodartsOffered, cameraAvailable };
}

export type PartyInput = ReturnType<typeof usePartyInput>;
