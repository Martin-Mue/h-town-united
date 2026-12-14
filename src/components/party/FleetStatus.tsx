import { Bot, Trophy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cellLabel, isHiddenShip, isShipSunk, shipsAfloat, type PartyPlayer } from "@/utils/partyGames";
import ShipCard from "./ShipCard";

interface FleetStatusProps {
  player: PartyPlayer;
  shots: string[];
  active: boolean;
  won: boolean;
  /** Show where the ships lie and which fields were hit: the own fleet on request, every fleet when the game is over. */
  reveal: boolean;
}

/**
 * One player's fleet as the same ship cards as in the placement: afloat in grey, sunk in red and struck through.
 * Everybody sees which ship types are still afloat, the places stay hidden until revealed.
 */
const FleetStatus = ({ player, shots, active, won, reveal: revealRequested }: FleetStatusProps) => {
  const { t } = useLanguage();
  const ships = [...player.ships].sort((a, b) => b.length - a.length);
  // Online, a fleet is only a row of placeholders on this device until it is sunk or the game is over.
  const reveal = revealRequested && !ships.some(isHiddenShip);
  const afloat = shipsAfloat(player, shots);
  return (
    <li className={`space-y-1.5 rounded-xl border px-3 py-2 ${won ? "border-accent bg-accent/15" : active ? "border-primary bg-primary/10" : "border-border bg-card"} ${player.out ? "opacity-60" : ""}`} aria-current={active ? "true" : undefined}>
      <div className="flex items-center gap-2">
        {active && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-primary motion-safe:animate-pulse" />}
        {player.botLevel && <Bot className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{player.name}</p>
        {won && <Trophy className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />}
        <span className="shrink-0 font-display text-sm font-bold tabular-nums" aria-label={`${afloat} / ${ships.length}`}>
          {player.out ? t("party.out") : `${afloat}/${ships.length}`}
        </span>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {ships.map((ship, i) => (
          <li key={i}><ShipCard length={ship.length} state={isShipSunk(ship, shots) ? "sunk" : "afloat"} compact /></li>
        ))}
      </ul>
      {reveal && (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {ships.map((ship, i) => (
            <li key={i}>
              <span className="font-medium text-foreground">{t(`party.ship.type.${ship.length}`)}:</span>{" "}
              {ship.map((cell, k) => (
                <span key={cell} className={shots.includes(cell) ? "font-semibold text-destructive line-through" : ""}>{k > 0 ? " · " : ""}{cellLabel(cell)}</span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
};

export default FleetStatus;
