import { Bot, Ship, Trophy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cellLabel, isHiddenShip, isShipSunk, shipsAfloat, type PartyPlayer } from "@/utils/partyGames";

interface FleetStatusProps {
  player: PartyPlayer;
  shots: string[];
  active: boolean;
  won: boolean;
  /** Show where the ships lie and which fields were hit: the own fleet on request, every fleet when the game is over. */
  reveal: boolean;
}

/**
 * One player's fleet: every ship by its type (patrol boat to carrier), grey while it floats and red and struck
 * through once it is sunk. Everybody sees which types are still afloat, the places stay hidden until revealed.
 */
const FleetStatus = ({ player, shots, active, won, reveal: revealRequested }: FleetStatusProps) => {
  const { t } = useLanguage();
  const ships = [...player.ships].sort((a, b) => b.length - a.length);
  // Online, a fleet is only a row of placeholders on this device until it is sunk or the game is over.
  const reveal = revealRequested && !ships.some(isHiddenShip);
  const afloat = shipsAfloat(player, shots);
  return (
    <li className={`space-y-2 rounded-xl border px-3 py-2.5 ${won ? "border-accent bg-accent/15" : active ? "border-primary bg-primary/10" : "border-border bg-card"} ${player.out ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2">
        {player.botLevel && <Bot className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{player.name}</p>
        {won && <Trophy className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />}
        <span className="shrink-0 font-display text-sm font-bold tabular-nums">
          {player.out ? t("party.out") : `${afloat}/${ships.length}`}
        </span>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {ships.map((ship, i) => {
          const sunk = isShipSunk(ship, shots);
          return (
            <li key={i} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium ${sunk ? "border-destructive/60 bg-destructive/15 text-destructive" : "border-border bg-muted/40 text-foreground"}`}>
              <Ship className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className={sunk ? "line-through" : ""}>{t(`party.ship.type.${ship.length}`)}</span>
              <span className="flex gap-[2px]" aria-hidden="true">
                {ship.map((cell) => (
                  <span key={cell} className={`block h-2 w-2 rounded-[2px] ${sunk || (reveal && shots.includes(cell)) ? "bg-destructive" : reveal ? "bg-primary" : "bg-muted-foreground/40"}`} />
                ))}
              </span>
            </li>
          );
        })}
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
