/**
 * The words for what a Battleship shot did, shared by the shot banner and the shot log. It only puts together
 * what the public shot log already holds (who fired, which field, whose ships were hit, which ones went down).
 */

import { cellLabel, type PartyPlayer, type ShotLogEntry } from "@/utils/partyGames";

type Translate = (key: string) => string;
const fill = (text: string, values: Record<string, string>): string => Object.entries(values).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), text);

/** "Anna", "Anna and Ben": the owners of the ships a shot hit, once each. */
export function hitOwners(entry: ShotLogEntry, players: PartyPlayer[], t: Translate): string {
  const names = [...new Set(entry.hits.map((h) => players[h.seat]?.name ?? ""))].filter(Boolean);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} ${t("party.log.and")} ${names[names.length - 1]}` : names[0] ?? "";
}

/** The ships a shot sank, as "Cruiser of Anna" (nothing for a hit that left the ship afloat). */
export function sunkShips(entry: ShotLogEntry, players: PartyPlayer[], t: Translate): { ship: string; owner: string; text: string }[] {
  return entry.hits.filter((h) => h.sunk && h.length > 0).map((h) => {
    const ship = t(`party.ship.type.${h.length}`);
    const owner = players[h.seat]?.name ?? "";
    return { ship, owner, text: fill(t("party.ev.sunkShip"), { ship, name: owner }) };
  });
}

/** What the result of one shot says, without the field and the shooter ("Hit on Anna", "Water", ...). */
export function shotResultText(entry: ShotLogEntry, players: PartyPlayer[], t: Translate): string {
  switch (entry.result) {
    case "water": return t("party.log.water");
    case "near": return t("party.log.near");
    case "own": return t("party.log.own");
    case "sunk": {
      const ships = sunkShips(entry, players, t);
      return ships.length > 0 ? ships.map((s) => s.text).join(" · ") : fill(t("party.log.hit"), { names: hitOwners(entry, players, t) });
    }
    default: return fill(t("party.log.hit"), { names: hitOwners(entry, players, t) });
  }
}

/** The banner line for the last dart: the field and its result. */
export const shotBannerText = (entry: ShotLogEntry, players: PartyPlayer[], t: Translate): string =>
  `${players[entry.by]?.name ?? ""} · ${cellLabel(entry.cell)}: ${entry.result === "hit" ? fill(t("party.ev.hitOn"), { names: hitOwners(entry, players, t) }) : entry.result === "sunk" ? t("party.ev.sunk") : entry.result === "water" ? t("party.ev.water") : entry.result === "near" ? t("party.ev.near") : t("party.ev.own")}`;
