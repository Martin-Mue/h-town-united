import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayers } from "@/hooks/usePlayers";
import { usePartyInput } from "@/hooks/usePartyInput";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import type { DetectedDart } from "@/components/game/LiveCamera";
import BattleshipPlacement from "@/components/party/BattleshipPlacement";
import PartyInputPicker from "@/components/party/PartyInputPicker";
import PartyInputArea, { PartyInputSwitch } from "@/components/party/PartyInputArea";
import PartyPlayScreen from "@/components/party/PartyPlayScreen";
import PartySetupOptions from "@/components/party/PartySetupOptions";
import PartyOnlineStart from "@/components/party/PartyOnlineStart";
import type { BotLevel } from "@/types/game";
import { applyPartyDart, createPartyGame, passPartyTurn, turnLimit, DEFAULT_PARTY_OPTIONS, type PartyMode, type PartyOptions, type PartyState } from "@/utils/partyGames";
import { throwPartyBotDart } from "@/utils/partyBot";
import { clearPartyGame, loadPartyGame, savePartyGame } from "@/utils/partyGameStore";

const PartyOnlineRoom = lazy(() => import("@/components/party/PartyOnlineRoom"));

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 8;
/** Pause before a bot throws, so the table can follow what it does. */
const BOT_DART_DELAY_MS = 1100;
const BOT_LEVELS: BotLevel[] = ["easy", "medium", "hard", "elite", "legendary"];
/** Same display names as the bots of the X01 and Cricket games. */
const BOT_NAME_KEYS: Record<BotLevel, string> = { easy: "game.botLv1", medium: "game.botLv2", hard: "game.botLv3", elite: "game.botLv4", legendary: "game.botLv5" };

interface PlayerSlot { name: string; bot?: BotLevel }
/** Battleship: the human players hide their fleets one after the other before the game starts. */
interface Placement { names: string[]; botLevels: (BotLevel | undefined)[]; humans: number[]; at: number; fleets: string[][][] }
/** Undo steps kept; each one is a copy of the small game state. */
const UNDO_STEPS_KEPT = 90;

/**
 * Party games for the whole group: Battleship, Killer, Bermuda, Gotcha, Shanghai, Halve-It and Around the Clock, with bots.
 * They are played for fun and scored differently from X01 and Cricket, so nothing here is saved to the
 * statistics or the Elo ranking. The rules live in utils/partyGames; this page only shows and feeds them.
 * Played at one table (this page) or online from several devices (see PartyOnlineRoom).
 */
const LocalPartyGame = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { data: clubPlayers = [] } = usePlayers();

  const { user } = useAuth();
  // A game that was running when the page was left (another tab of the app, a reload) is picked up again.
  const [kept] = useState(() => loadPartyGame(user?.id));
  const [mode, setMode] = useState<PartyMode>(kept?.game.mode ?? "battleship");
  const [where, setWhere] = useState<"table" | "online">("table");
  const [slots, setSlots] = useState<PlayerSlot[]>([{ name: "" }, { name: "", bot: "medium" }]);
  const [placement, setPlacement] = useState<Placement | null>(null);
  /** The score pad can be folded away, so the sea and the fleets get the whole phone. */
  const [padOpen, setPadOpen] = useState(true);
  const [options, setOptions] = useState<PartyOptions>(kept?.game.options ?? DEFAULT_PARTY_OPTIONS);
  const [game, setGame] = useState<PartyState | null>(kept?.game ?? null);
  const [history, setHistory] = useState<PartyState[]>(kept?.history ?? []);
  /** Changes with every new game, so every game gets its own Autodarts lobby. */
  const [gameKey, setGameKey] = useState(kept?.gameKey ?? "party");
  useEffect(() => {
    if (game) savePartyGame(user?.id, game, history, gameKey);
    else clearPartyGame(user?.id);
  }, [game, history, gameKey, user?.id]);

  // Camera and Autodarts only deliver the darts; the party game itself runs here.
  const input = usePartyInput(!game);
  const gameRef = useRef<PartyState | null>(null);
  gameRef.current = game;

  const finalNames = (): string[] => {
    const raw = slots.map((s, i) => s.name.trim() || (s.bot ? t(BOT_NAME_KEYS[s.bot]) : `${t("stats.player")} ${i + 1}`));
    return raw.map((name, i) => { const same = raw.slice(0, i).filter((n) => n === name).length; return same > 0 ? `${name} ${same + 1}` : name; });
  };
  const launch = (names: string[], botLevels: (BotLevel | undefined)[], fleets: string[][][]) => {
    setGame(createPartyGame(mode, names, options, Math.random, { fleets, botLevels }));
    setHistory([]);
    setGameKey(`party-${Date.now()}`);
    setPlacement(null);
  };
  const start = () => {
    const names = finalNames();
    const botLevels = slots.map((s) => s.bot);
    const humans = botLevels.map((b, i) => (b ? -1 : i)).filter((i) => i >= 0);
    if (mode === "battleship" && humans.length > 0 && !options.battleship.autoFleet) setPlacement({ names, botLevels, humans, at: 0, fleets: [] });
    else launch(names, botLevels, []);
  };
  const advance = (next: PartyState) => {
    if (!game || next === game) return;
    setHistory((prev) => [...prev.slice(-(UNDO_STEPS_KEPT - 1)), game]);
    setGame(next);
  };
  /** A visit from the board: the darts count for whoever is in turn, until the turn passes on or the game ends (darts left over are dropped). */
  const applyVisit = (darts: DetectedDart[]) => {
    const start = gameRef.current;
    if (!start || start.finished) return;
    const owner = start.current;
    let state = start;
    const steps: PartyState[] = [];
    for (const dart of darts) {
      if (state.finished || state.current !== owner || state.players[state.current].botLevel) break;
      steps.push(state);
      state = applyPartyDart(state, dart.baseValue, dart.multiplier);
    }
    if (steps.length === 0) return;
    gameRef.current = state;
    setHistory((prev) => [...prev, ...steps].slice(-UNDO_STEPS_KEPT));
    setGame(state);
  };
  /** Undo goes back to the last moment a person was at the board, a bot would only throw the same turn again. */
  const lastHumanStep = history.map((s) => !s.players[s.current].botLevel).lastIndexOf(true);
  const undo = () => {
    if (lastHumanStep < 0) return;
    setGame(history[lastHumanStep]);
    setHistory((prev) => prev.slice(0, lastHumanStep));
  };

  const botLevel = game && !game.finished ? game.players[game.current].botLevel : undefined;
  useEffect(() => {
    if (!game || game.finished || !botLevel) return;
    const timer = window.setTimeout(() => {
      const dart = throwPartyBotDart(game, botLevel);
      const next = applyPartyDart(game, dart.baseValue, dart.multiplier);
      setHistory((prev) => [...prev.slice(-(UNDO_STEPS_KEPT - 1)), game]);
      setGame(next);
    }, game.dartsThisTurn === 0 ? BOT_DART_DELAY_MS * 1.4 : BOT_DART_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [game, botLevel]);

  if (placement) {
    const human = placement.humans[placement.at];
    return (
      <div className="container mx-auto max-w-xl animate-slide-up space-y-4 py-4">
        <BattleshipPlacement
          key={human}
          playerName={placement.names[human]}
          options={options.battleship}
          onDone={(fleet) => {
            const fleets = [...placement.fleets];
            fleets[human] = fleet;
            if (placement.at + 1 < placement.humans.length) setPlacement({ ...placement, at: placement.at + 1, fleets });
            else launch(placement.names, placement.botLevels, fleets);
          }}
        />
        <Button variant="ghost" className="w-full" onClick={() => setPlacement(null)}>{t("common.cancel")}</Button>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="container mx-auto max-w-xl animate-slide-up space-y-5 py-4">
        <header>
          <h1 className="font-display text-[28px] font-bold leading-tight">{t("party.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("party.subtitle")}</p>
        </header>

        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("party.online.where")}>
          <ChoiceChip selected={where === "table"} onClick={() => setWhere("table")} className="h-12">{t("party.online.atTable")}</ChoiceChip>
          <ChoiceChip selected={where === "online"} onClick={() => setWhere("online")} className="h-12">{t("party.online.online")}</ChoiceChip>
        </div>

        <PartySetupOptions mode={mode} onModeChange={setMode} options={options} onOptionsChange={setOptions} />

        {where === "online" ? (
          <PartyOnlineStart mode={mode} options={options} onOpenRoom={(roomId) => navigate(`/party?room=${roomId}`)} />
        ) : (
          <>
            <section className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t("party.players")}</h2>
              <datalist id="party-club-players">
                {clubPlayers.map((p) => <option key={p.id} value={p.name} />)}
              </datalist>
              {slots.map((slotData, slot) => (
                <div key={slot} className="flex items-center gap-2">
                  <input
                    value={slotData.name}
                    list={slotData.bot ? undefined : "party-club-players"}
                    maxLength={30}
                    placeholder={slotData.bot ? t(BOT_NAME_KEYS[slotData.bot]) : `${t("stats.player")} ${slot + 1}`}
                    aria-label={`${t("stats.player")} ${slot + 1}`}
                    onChange={(e) => setSlots((prev) => prev.map((v, i) => (i === slot ? { ...v, name: e.target.value } : v)))}
                    className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 text-base text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <select
                    value={slotData.bot ?? ""}
                    aria-label={t("party.playerType")}
                    onChange={(e) => setSlots((prev) => prev.map((v, i) => (i === slot ? { ...v, bot: (e.target.value || undefined) as BotLevel | undefined } : v)))}
                    className="h-12 w-[7.5rem] shrink-0 rounded-xl border border-border bg-card px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="">{t("party.human")}</option>
                    {BOT_LEVELS.map((level) => <option key={level} value={level}>{t(BOT_NAME_KEYS[level])}</option>)}
                  </select>
                  {slots.length > MIN_PLAYERS && (
                    <Button variant="outline" size="icon" className="h-12 w-12 shrink-0" aria-label={t("party.removePlayer")} onClick={() => setSlots((prev) => prev.filter((_, i) => i !== slot))}>
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              {slots.length < MAX_PLAYERS && (
                <Button variant="outline" className="h-12 w-full gap-1.5 rounded-xl" onClick={() => setSlots((prev) => [...prev, { name: "" }])}>
                  <Plus className="h-4 w-4" /> {t("party.addPlayer")}
                </Button>
              )}
            </section>

            {(input.cameraAvailable || input.autodartsOffered) && (
              <PartyInputPicker
                method={input.method}
                onMethodChange={input.setMethod}
                cameraAvailable={input.cameraAvailable}
                autodartsOffered={input.autodartsOffered}
                sources={input.sources}
                source={input.source}
                onSourceChange={input.setSource}
              />
            )}

            <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" onClick={start}>{t("game.startGame")}</Button>
          </>
        )}
      </div>
    );
  }

  const player = game.players[game.current];
  const botTurn = !!player.botLevel && !game.finished;
  return (
    <PartyPlayScreen
      game={game}
      onDart={(value, multiplier) => advance(applyPartyDart(game, value, multiplier))}
      onPass={() => advance(passPartyTurn(game))}
      onUndo={undo}
      undoDisabled={lastHumanStep < 0}
      onQuit={() => setGame(null)}
      headerExtra={(input.cameraAvailable || input.autodartsOffered) && (
        <PartyInputSwitch method={input.method} onChange={input.setMethod} cameraAvailable={input.cameraAvailable} autodartsOffered={input.autodartsOffered} />
      )}
      finishedActions={(
        <>
          <div className="flex gap-2">
            <Button variant="outline" className="h-[52px] flex-1 rounded-[14px]" onClick={() => setGame(null)}>{t("party.otherGame")}</Button>
            <Button className="h-[52px] flex-1 rounded-[14px] text-base font-semibold" onClick={start}>{t("party.playAgain")}</Button>
          </div>
          <Button variant="ghost" className="w-full" onClick={() => navigate("/")}>{t("common.backToHome")}</Button>
        </>
      )}
      inputArea={(
        <PartyInputArea
          method={input.method}
          source={input.source}
          active={!game.finished}
          paused={botTurn}
          onVisit={applyVisit}
          onFallbackToManual={() => input.setMethod("manual")}
          onShowKeypad={() => setPadOpen(true)}
          playerName={player.name}
          dartsRemaining={turnLimit(game) - game.dartsThisTurn}
          gameKey={gameKey}
        />
      )}
      padOpen={padOpen}
      onPadOpenChange={setPadOpen}
    />
  );
};

/** /party plays at one table; /party?room=<id> is an online room (see PartyOnlineRoom). */
const PartyGame = () => {
  const [params] = useSearchParams();
  const roomId = params.get("room");
  if (roomId) {
    return (
      <Suspense fallback={null}>
        <PartyOnlineRoom roomId={roomId} />
      </Suspense>
    );
  }
  return <LocalPartyGame />;
};

export default PartyGame;
