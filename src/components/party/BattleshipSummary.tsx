import { Trophy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { shipsAfloat, type PartyState } from "@/utils/partyGames";

/** The result of a finished Battleship game: what every player fired, how often it hit, how many ships it sank and how many ships they have left. */
const BattleshipSummary = ({ game }: { game: PartyState }) => {
  const { t } = useLanguage();
  const showOwn = game.options.battleship.friendlyFire === false && (game.stats ?? []).some((s) => s.own > 0);
  return (
    <section className="rounded-2xl border border-border bg-card p-3" aria-label={t("party.ship.summary.title")}>
      <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t("party.ship.summary.title")}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="py-1 text-left font-medium" />
              <th className="px-1.5 py-1 text-right font-medium">{t("party.ship.summary.shots")}</th>
              <th className="px-1.5 py-1 text-right font-medium">{t("party.ship.summary.hits")}</th>
              <th className="px-1.5 py-1 text-right font-medium">{t("party.ship.summary.accuracy")}</th>
              <th className="px-1.5 py-1 text-right font-medium">{t("party.ship.summary.sunk")}</th>
              <th className="py-1 pl-1.5 text-right font-medium">{t("party.ship.summary.afloat")}</th>
            </tr>
          </thead>
          <tbody>
            {game.players.map((p, i) => {
              const s = game.stats?.[i] ?? { shots: 0, hits: 0, sunk: 0, own: 0 };
              const won = game.winners.includes(i);
              return (
                <tr key={i} className={`border-t border-border tabular-nums ${won ? "font-semibold text-accent" : ""}`}>
                  <td className="max-w-[7rem] truncate py-1.5 text-left">{won && <Trophy className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />}{p.name}</td>
                  <td className="px-1.5 text-right">{s.shots}</td>
                  <td className="px-1.5 text-right">{s.hits}</td>
                  <td className="whitespace-nowrap px-1.5 text-right">{s.shots > 0 ? `${Math.round((s.hits / s.shots) * 100)} %` : "–"}</td>
                  <td className="px-1.5 text-right">{s.sunk}</td>
                  <td className="pl-1.5 text-right">{shipsAfloat(p, game.shots)}/{p.ships.length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {showOwn && (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("party.ship.summary.own")}: {game.players.map((p, i) => `${p.name} ${game.stats?.[i]?.own ?? 0}`).join(" · ")}
        </p>
      )}
    </section>
  );
};

export default BattleshipSummary;
