import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bot, ChevronDown, Eye, EyeOff, Heart, Lock, LockOpen, ShieldCheck, ShieldAlert, Skull, Trophy, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import DartScoreInput from "@/components/game/DartScoreInput";
import BattleshipRing, { BattleshipLegend, type RingEffect, type RingTone } from "@/components/party/BattleshipRing";
import FleetStatus from "@/components/party/FleetStatus";
import ShotLog from "@/components/party/ShotLog";
import BattleshipSummary from "@/components/party/BattleshipSummary";
import ShotBanner from "@/components/party/ShotBanner";
import GolfHoleView from "@/components/party/GolfHoleView";
import VaultView from "@/components/party/VaultView";
import { useLanguage } from "@/contexts/LanguageContext";
import { useScreenWakeLock } from "@/hooks/useScreenWakeLock";
import ConfettiBurst from "@/components/ConfettiBurst";
import GolfScoreCard from "@/components/party/GolfScoreCard";
import {
  partySoundsEnabled, playBustSound, playGolfCupSound, playGolfPuttSound, playGolfWaterSound, playShipHitSound, playShipSplashSound,
  playShipSunkSound, playVaultOpenSound, playVaultTickSound, playVictorySound,
} from "@/utils/sounds";
import { shotBannerText, sunkShips } from "@/utils/battleshipText";
import {
  allCells, cellLabel, friendlyFireOn, currentPartyTarget, golfTotal, isHiddenShip, isShipSunk, seaCell, totalRounds, turnLimit,
  CLOCK_TARGETS, DARTS_PER_TURN, RING_LAYERS,
  type PartyDart, type PartyEvent, type PartyMode, type PartyPlayer, type PartyState,
} from "@/utils/partyGames";

const dartLabel = (dart: PartyDart, missLabel: string): string =>
  dart.number === 0 ? missLabel : dart.number === 25 ? (dart.multiplier === 2 ? "Bull" : "25") : `${dart.multiplier === 3 ? "T" : dart.multiplier === 2 ? "D" : ""}${dart.number}`;

/** One player's line on the play screen: name, and what counts in this game (points, progress or lives). */
const PlayerRow = ({ player, mode, active, won, labels, gotchaTarget }: {
  player: PartyPlayer; mode: PartyMode; active: boolean; won: boolean; labels: { killer: string; out: string; holeStrokes: string }; gotchaTarget: number;
}) => (
  <li className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${
    won ? "border-accent bg-accent/15" : active ? "border-primary bg-primary/10" : "border-border bg-card"
  } ${player.out ? "opacity-50" : ""}`}>
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1.5 truncate text-[15px] font-semibold">
        {player.botLevel && <Bot className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        <span className="truncate">{player.name}</span>
      </p>
      {mode === "killer" && (
        <p className="text-xs text-muted-foreground">
          <span className="font-display text-sm font-bold tabular-nums text-foreground">{player.number}</span>
          {player.out ? ` · ${labels.out}` : player.isKiller ? ` · ${labels.killer}` : ""}
        </p>
      )}
    </div>
    {mode === "minigolf" ? (
      <span className="shrink-0 text-right font-display text-2xl font-bold tabular-nums">
        {golfTotal(player) + player.strokes}
        <span className="block text-xs font-normal text-muted-foreground">{labels.holeStrokes} {player.strokes}</span>
      </span>
    ) : mode === "vault" ? (
      <div className="flex shrink-0 items-center gap-1" aria-label={`${player.unlocked}/${player.code.length}`}>
        {player.code.map((_, i) => i < player.unlocked
          ? <LockOpen key={i} className="h-4 w-4 text-accent" aria-hidden="true" />
          : <Lock key={i} className="h-4 w-4 text-muted-foreground" aria-hidden="true" />)}
      </div>
    ) : mode === "gotcha" ? (
      <span className="shrink-0 font-display text-2xl font-bold tabular-nums">{player.score}<span className="text-sm text-muted-foreground">/{gotchaTarget}</span></span>
    ) : mode === "killer" ? (
      <div className="flex shrink-0 items-center gap-1" aria-label={`${player.lives}`}>
        {player.isKiller && !player.out && <Skull className="mr-1 h-4 w-4 text-destructive" aria-hidden="true" />}
        {Array.from({ length: player.lives }, (_, i) => <Heart key={i} className="h-4 w-4 fill-destructive text-destructive" aria-hidden="true" />)}
      </div>
    ) : mode === "clock" ? (
      <span className="shrink-0 font-display text-xl font-bold tabular-nums">{player.progress}<span className="text-sm text-muted-foreground">/{CLOCK_TARGETS.length}</span></span>
    ) : (
      <span className="shrink-0 font-display text-2xl font-bold tabular-nums">{player.score}</span>
    )}
  </li>
);

interface PartyPlayScreenProps {
  /** What to show. Online: the shared state with this device's own secrets put back in. */
  game: PartyState;
  /**
   * Online: the seat of this device. Its own fleet is what "show my fleet" shows (at any time, not only on its turn),
   * and a turn that belongs to somebody else locks the keypad. Without it (hot seat) the player in turn is meant.
   */
  ownSeat?: number;
  /** Locks the keypad and the next-player button (not this device's turn, a request is on its way, ...). */
  locked?: boolean;
  onDart: (value: number, multiplier: number) => void;
  onPass: () => void;
  /** Without it there is no undo button (online games cannot take darts back). */
  onUndo?: () => void;
  undoDisabled?: boolean;
  onQuit: () => void;
  /** Asked before leaving while the game still runs; defaults to the hot-seat quit question. */
  quitConfirmText?: string;
  /** Buttons under the final result. */
  finishedActions: ReactNode;
  /** Shown in the header, left of the undo button (the online room puts the input switch here). */
  headerExtra?: ReactNode;
  /** A line above the game (online: whose turn it is, connection). */
  banner?: ReactNode;
  /** Camera or Autodarts card, shown above the keypad. */
  inputArea?: ReactNode;
  padOpen: boolean;
  onPadOpenChange: (open: boolean) => void;
}

/**
 * The play screen of every party game: whose turn, what to aim at, the sea / hole / vault, the score lines and the
 * keypad. It only shows the state it is given; the local page and the online room feed it differently.
 */
const PartyPlayScreen = ({
  game, ownSeat, locked = false, onDart, onPass, onUndo, undoDisabled, onQuit, quitConfirmText, finishedActions, headerExtra, banner, inputArea, padOpen, onPadOpenChange,
}: PartyPlayScreenProps) => {
  const { t } = useLanguage();
  const [peek, setPeek] = useState(false);
  useScreenWakeLock(!game.finished);

  // A sound (the same switch as in the other games) and a burst of confetti for what the last dart did. It follows
  // the event of the state, so darts of the other devices in an online game are heard too.
  const [confetti, setConfetti] = useState<{ key: number; count: number } | null>(null);
  const seenEvent = useRef(game.lastEvent);
  const seenFinished = useRef(game.finished);
  useEffect(() => {
    const e = game.lastEvent;
    const eventIsNew = e !== seenEvent.current;
    seenEvent.current = e;
    const justFinished = game.finished && !seenFinished.current;
    seenFinished.current = game.finished;
    const sound = partySoundsEnabled();
    if (eventIsNew && e) {
      if (e.kind === "sunk") { if (sound) playShipSunkSound(); setConfetti({ key: Date.now(), count: 26 }); }
      else if (e.kind === "hit" || (e.kind === "salvo" && e.hits > 0)) { if (sound) playShipHitSound(); }
      else if (e.kind === "water" || e.kind === "near" || e.kind === "salvo") { if (sound && game.mode === "battleship") playShipSplashSound(); }
      else if (e.kind === "golf") {
        if (sound) {
          if (e.result === "cup") playGolfCupSound();
          else if (e.result === "water") playGolfWaterSound();
          else if (e.result === "advance" || e.result === "shortcut") playGolfPuttSound();
        }
        if (e.result === "cup") setConfetti({ key: Date.now(), count: 22 });
      } else if (e.kind === "vault") {
        if (sound) { if (e.result === "open") playVaultOpenSound(); else if (e.result !== "none") playVaultTickSound(); }
      } else if (e.kind === "bust") { if (sound) playBustSound(); }
    }
    if (justFinished) {
      if (sound) playVictorySound();
      setConfetti({ key: Date.now() + 1, count: 70 });
    }
  }, [game]);

  // At the hot-seat table the own fleet is only shown on request and hides again when the turn passes on.
  const turnKey = `${game.current}-${game.round}`;
  useEffect(() => { if (ownSeat === undefined) setPeek(false); }, [turnKey, ownSeat]);

  const player = game.players[game.current];
  const peekSeat = ownSeat ?? game.current;
  const peekPlayer = game.players[peekSeat];
  const target = currentPartyTarget(game);
  const rounds = totalRounds(game.mode, game.options);
  const targetText =
    target.kind === "number" ? `${t("party.target")} ${target.value}` :
    target.kind === "bull" ? `${t("party.target")} Bull` :
    target.kind === "outerBull" ? t("party.targetOuterBull") :
    target.kind === "innerBull" ? t("party.targetInnerBull") :
    target.kind === "ships" ? t("party.targetShips") :
    target.kind === "field" ? `${t(target.cup ? "party.targetCup" : "party.targetField")} ${cellLabel(target.cell)}` :
    target.kind === "lock" ? `${t("party.targetLock")} ${target.index}/${target.of}` :
    target.kind === "left" ? `${t("party.targetLeft")} ${target.value}` :
    target.kind === "double" ? t("party.targetDouble") :
    target.kind === "triple" ? t("party.targetTriple") :
    target.kind === "ownNumber" ? `${t(game.options.killerZone === "double" ? "party.targetOwnDouble" : "party.targetOwnNumber")} ${target.value}` :
    t("party.targetOthers");
  const turnDarts = game.dartsThisTurn > 0 ? player.turnDarts : [];
  const rowLabels = { killer: t("party.killerBadge"), out: t("party.out"), holeStrokes: t("party.golf.strokes") };
  /** The shot log entry that belongs to the last event (the same field), when there is one. */
  const lastShot = (() => {
    const e = game.lastEvent;
    const entry = game.shotLog?.[game.shotLog.length - 1];
    return game.mode === "battleship" && e && "cell" in e && entry && entry.cell === e.cell ? entry : null;
  })();
  const sunkNames = (() => {
    const e = game.lastEvent;
    if (game.mode !== "battleship" || !e || !game.shotLog) return [];
    const entries = e.kind === "salvo" ? game.shotLog.slice(-e.shots) : e.kind === "sunk" && lastShot ? [lastShot] : [];
    return entries.flatMap((entry) => sunkShips(entry, game.players, t)).map((s) => `${s.ship} · ${s.owner}`);
  })();
  const eventText = (e: PartyEvent): string =>
    lastShot && (e.kind === "hit" || e.kind === "sunk") ? shotBannerText(lastShot, game.players, t) :
    e.kind === "miss" ? t("party.ev.miss") :
    e.kind === "water" ? `${cellLabel(e.cell)}: ${t("party.ev.water")}` :
    e.kind === "near" ? `${cellLabel(e.cell)}: ${t("party.ev.near")}` :
    e.kind === "hit" ? `${cellLabel(e.cell)}: ${t("party.ev.hit")}` :
    e.kind === "sunk" ? `${cellLabel(e.cell)}: ${t("party.ev.sunk")}` :
    e.kind === "again" ? `${cellLabel(e.cell)}: ${t("party.ev.again")}` :
    e.kind === "own" ? `${cellLabel(e.cell)}: ${t("party.ev.own")}` :
    e.kind === "salvo" ? `${t("party.ev.salvo")}: ${e.shots} / ${e.hits} / ${e.sunk}` :
    e.kind === "bust" ? t("party.ev.bust") :
    e.kind === "golf" ? t(`party.ev.golf.${e.result}`) :
    e.kind === "vault" ? (e.result === "none" ? t("party.ev.vault.none") : `${e.number > 0 && e.number <= 20 ? e.number + ": " : ""}${t(`party.ev.vault.${e.result}`)}`) :
    `${t("party.ev.gotcha")} ${e.names.join(", ")}`;
  const botTurn = !!player.botLevel && !game.finished;
  const padLocked = botTurn || locked;
  const seaLayers = game.options.battleship.grid === "rings" ? RING_LAYERS : [""];
  /** What the last dart did to the sea, for the fields to flare up. */
  const effect: RingEffect | null = (() => {
    const e = game.lastEvent;
    if (game.mode !== "battleship" || !e) return null;
    const id = `${game.shots.length}-${game.dartsThisTurn}-${game.current}-${game.round}`;
    if (e.kind === "salvo") return e.shots > 0 ? { cells: game.shots.slice(-e.shots), kind: e.hits > 0 ? "hit" : "water", id } : null;
    if (e.kind === "sunk") return { cells: game.players.flatMap((p) => p.ships).filter((ship) => ship.includes(e.cell) && isShipSunk(ship, game.shots)).flat(), kind: "sunk", id };
    if (e.kind === "hit" || e.kind === "water" || e.kind === "near") return { cells: [e.cell], kind: e.kind, id };
    if (e.kind === "own") return { cells: [e.cell], kind: "near", id };
    return null;
  })();
  /** The own fleet can be shown when its places are known on this device (they never are for the fleets of others). */
  const ownFleetKnown = peekPlayer.ships.length > 0 && !peekPlayer.ships.some(isHiddenShip);
  const canPeek = !game.finished && ownFleetKnown && (ownSeat !== undefined || !botTurn);
  const toneOf = (field: string): RingTone => {
    const cell = seaCell(game, field);
    const mine = peek && canPeek && peekPlayer.ships.some((ship) => ship.includes(field));
    if (mine) return cell === "water" ? "mine" : "mineHit";
    if (cell === "water" && game.exposed?.includes(field)) return "exposed";
    return cell;
  };

  return (
    <div className="fixed inset-0 z-[60] flex select-none flex-col overflow-hidden bg-background" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", WebkitTouchCallout: "none" }}>
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold leading-tight">{t(`party.mode.${game.mode}`)}</p>
          {game.mode === "minigolf" && !game.finished && (
            <p className="text-xs text-muted-foreground">{t("party.golf.hole")} {game.hole + 1}/{game.course.length} · {t("party.golf.par")} {game.course[game.hole].par}</p>
          )}
          {rounds !== null && !game.finished && (
            <p className="text-xs text-muted-foreground">{t("party.round")} {game.round + 1}/{rounds}</p>
          )}
        </div>
        {headerExtra}
        {onUndo && (
          <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" disabled={undoDisabled} onClick={onUndo} aria-label={t("game.undo")} title={t("game.undo")}>
            <Undo2 className="h-5 w-5" />
          </Button>
        )}
        <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={() => { if (game.finished || window.confirm(quitConfirmText ?? t("party.quitConfirm"))) onQuit(); }} aria-label={t("party.quit")} title={t("party.quit")}>
          <X className="h-5 w-5" />
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-3">
        <div className="mx-auto max-w-xl space-y-3">
          {banner}
          {game.finished ? (
            <section className="rounded-2xl border border-accent/50 bg-card p-5 text-center motion-safe:animate-banner-pop">
              <span aria-hidden="true" className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                <Trophy className="h-8 w-8 motion-safe:animate-trophy-shine" />
              </span>
              <h2 className="break-words font-display text-[28px] font-bold leading-tight">{game.winners.map((i) => game.players[i].name).join(" & ")}</h2>
              <p className="mt-1 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                {game.winners.length > 1 ? t("party.draw") : game.wonByShanghai ? t("party.shanghaiWin") : t("game.wins")}
              </p>
            </section>
          ) : (
            <section key={turnKey} className="rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 motion-safe:animate-banner-pop" aria-live="polite">
              {game.mode === "battleship" ? (
                <>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">{t("party.ship.turnOf")}</p>
                    <span className="ml-auto flex items-center gap-1 rounded-full border border-border bg-card/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {friendlyFireOn(game.options.battleship) ? <ShieldAlert className="h-3 w-3" aria-hidden="true" /> : <ShieldCheck className="h-3 w-3" aria-hidden="true" />}
                      {t(friendlyFireOn(game.options.battleship) ? "party.ship.ffOn" : "party.ship.ffOff")}
                    </span>
                  </div>
                  <p className="flex items-center gap-2 truncate font-display text-[28px] font-bold leading-tight">
                    {player.botLevel && <Bot className="h-6 w-6 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    <span className="truncate">{player.name}</span>
                  </p>
                  <p className="text-sm font-medium text-foreground/80">{targetText}</p>
                </>
              ) : (
                <>
                  <p className="truncate text-xs font-semibold uppercase tracking-[0.12em] text-primary">{player.name}</p>
                  <p className="font-display text-2xl font-bold leading-tight">{targetText}</p>
                </>
              )}
              <div className="mt-2 flex items-center gap-2">
                {Array.from({ length: turnLimit(game) }, (_, i) => (
                  <span key={i} className={`flex h-9 min-w-[3.25rem] items-center justify-center rounded-lg border px-2 font-display text-base font-bold tabular-nums ${
                    turnDarts[i] ? "border-border bg-card text-foreground" : i >= DARTS_PER_TURN ? "border-dashed border-accent text-accent" : "border-dashed border-border text-muted-foreground"
                  }`}>
                    {turnDarts[i] ? dartLabel(turnDarts[i], t("game.miss")) : "–"}
                  </span>
                ))}
                {game.mode === "battleship" && (
                  <span className="ml-auto text-right text-xs font-semibold leading-tight text-foreground">
                    {turnLimit(game) - game.dartsThisTurn === 1 ? t("party.ship.dartLeft") : t("party.ship.dartsLeft").replace("{n}", String(turnLimit(game) - game.dartsThisTurn))}
                    {game.bonusDarts > 0 && <span className="block text-accent">{t("party.ship.bonusDarts").replace("{n}", String(game.bonusDarts))}</span>}
                  </span>
                )}
                {game.lastTurnHalved && game.dartsThisTurn === 0 && <span className="ml-auto text-sm font-semibold text-destructive">{t("party.halved")}</span>}
              </div>
            </section>
          )}

          {game.lastEvent && (game.mode === "battleship" ? (
            <ShotBanner event={game.lastEvent} text={eventText(game.lastEvent)} sunk={sunkNames} effectId={`${game.shots.length}-${game.dartsThisTurn}-${game.current}-${game.lastEvent.kind}`} />
          ) : (
            <p className="rounded-xl border border-border bg-card px-3 py-2 text-center text-sm font-semibold" aria-live="polite">{eventText(game.lastEvent)}</p>
          ))}

          {game.mode === "battleship" && (
            <section className="space-y-2 rounded-2xl border border-border bg-card p-3">
              <div key={effect?.id ?? "calm"} className={effect && (effect.kind === "hit" || effect.kind === "sunk") ? "motion-safe:animate-ship-shake" : ""}>
                <BattleshipRing layers={seaLayers} toneOf={toneOf} toneLabel={(tone) => t(`party.ship.legend.${tone === "mineHit" ? "hit" : tone}`)} effect={effect} hotNumbers={game.hotNumbers} maxWidthClass={seaLayers.length > 1 ? "max-w-[300px]" : "max-w-[250px]"}>
                  <span className="font-display text-2xl font-bold tabular-nums">{game.shots.length}<span className="text-sm text-muted-foreground">/{allCells(game.options.battleship.grid).length}</span></span>
                  <span className="text-xs text-muted-foreground">{t("party.ship.shotsFired")}</span>
                </BattleshipRing>
              </div>
              <BattleshipLegend label={t} showMine={peek && canPeek} mineLabel={t("party.ship.legend.mine")} showExposed={(game.exposed ?? []).some((c) => !game.shots.includes(c))} exposedLabel={t("party.ship.legend.exposed")} />
              {canPeek && (
                <Button variant="outline" className="h-11 w-full gap-2 rounded-xl" onClick={() => setPeek((v) => !v)}>
                  {peek ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {t(peek ? "party.ship.hideFleet" : "party.ship.showFleet")}
                </Button>
              )}
            </section>
          )}

          {game.mode === "minigolf" && !game.finished && (
            <GolfHoleView
              hole={game.course[game.hole]}
              ballAt={player.ballAt}
              strokes={player.strokes}
              maxStrokes={game.options.minigolf.maxStrokes}
              labels={{ tee: t("party.golf.tee"), cup: t("party.golf.cup"), strokes: t("party.golf.strokes") }}
              lastCell={game.lastEvent?.kind === "golf" ? game.lastEvent.cell : ""}
              result={game.lastEvent?.kind === "golf" && game.dartsThisTurn > 0 ? game.lastEvent.result : null}
              effectId={`${game.hole}-${player.strokes}-${game.current}-${game.dartsThisTurn}`}
            />
          )}
          {game.mode === "minigolf" && game.lastHoleScores && !game.finished && (
            <p className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-center text-sm font-semibold motion-safe:animate-banner-pop" aria-live="polite">
              {t("party.golf.holeDone")}: {game.players.map((p, i) => `${p.name} ${game.lastHoleScores![i]}`).join(" · ")}
            </p>
          )}
          {game.mode === "minigolf" && (game.hole > 0 || game.finished) && (
            <GolfScoreCard
              players={game.players}
              course={game.course}
              maxStrokes={game.options.minigolf.maxStrokes}
              currentHole={game.finished ? -1 : game.hole}
              labels={{ hole: t("party.golf.hole"), par: t("party.golf.par"), total: t("party.golf.total") }}
            />
          )}
          {game.mode === "vault" && !game.finished && (
            <VaultView
              lockCount={player.code.length}
              unlocked={player.unlocked}
              code={player.code}
              lo={player.lo}
              hi={player.hi}
              result={game.lastEvent?.kind === "vault" && game.dartsThisTurn > 0 ? game.lastEvent.result : null}
              guess={game.lastEvent?.kind === "vault" && game.dartsThisTurn > 0 ? game.lastEvent.number : 0}
              effectId={`${game.current}-${player.unlocked}-${game.dartsThisTurn}-${game.round}-${player.lo}-${player.hi}`}
              labels={{ lock: t("party.vault.lock"), between: t("party.vault.between") }}
            />
          )}

          {game.mode === "battleship" && <ShotLog entries={game.shotLog ?? []} players={game.players} />}

          <ul className="space-y-1.5">
            {game.players.map((p, i) => game.mode === "battleship" ? (
              <FleetStatus key={i} player={p} shots={game.shots} active={!game.finished && i === game.current} won={game.finished && game.winners.includes(i)} reveal={game.finished || (peek && i === peekSeat)} />
            ) : (
              <PlayerRow key={i} player={p} mode={game.mode} active={!game.finished && i === game.current} won={game.finished && game.winners.includes(i)} labels={rowLabels} gotchaTarget={game.options.gotchaTarget} />
            ))}
          </ul>

          {game.finished && game.mode === "battleship" && <BattleshipSummary game={game} />}
          {game.finished && finishedActions}
        </div>
      </div>

      {confetti && <ConfettiBurst triggerKey={confetti.key} count={confetti.count} />}

      {!game.finished && (
        <div className="shrink-0 border-t border-border px-3 pb-2 pt-2">
          <div className="mx-auto max-w-xl space-y-2">
            <button type="button" aria-expanded={padOpen} onClick={() => onPadOpenChange(!padOpen)} className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted">
              <ChevronDown className={`h-4 w-4 transition-transform ${padOpen ? "" : "rotate-180"}`} aria-hidden="true" />
              {t(padOpen ? "party.padHide" : "party.padShow")}
            </button>
            {inputArea}
            {padOpen && <DartScoreInput isDisabled={padLocked} onThrow={onDart} dartsThisRound={game.dartsThisTurn} />}
            <Button variant="outline" className="h-11 w-full rounded-xl" disabled={padLocked} onClick={onPass}>{t("game.nextPlayer")}</Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PartyPlayScreen;
