import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bot, ChevronDown, Eye, EyeOff, Heart, Lock, LockOpen, Minus, Plus, Skull, Trophy, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import DartScoreInput from "@/components/game/DartScoreInput";
import ChoiceChip from "@/components/game/setup/ChoiceChip";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePlayers } from "@/hooks/usePlayers";
import { useClubBranding } from "@/contexts/ClubBrandingContext";
import { clubHasFeature } from "@/lib/planFeatures";
import { loadAutodartsSources, type AutodartsSource, type AutodartsSources } from "@/lib/autodartsClient";
import PartyInputPicker from "@/components/party/PartyInputPicker";
import { connectedPartySources } from "@/lib/partyAutodarts";
import type { DetectedDart } from "@/components/game/LiveCamera";
import { useScreenWakeLock } from "@/hooks/useScreenWakeLock";
import BattleshipPlacement from "@/components/party/BattleshipPlacement";
import BattleshipRing, { BattleshipLegend, type RingEffect, type RingTone } from "@/components/party/BattleshipRing";
import FleetStatus from "@/components/party/FleetStatus";
import ShotBanner from "@/components/party/ShotBanner";
import { playShipHitSound, playShipSplashSound, playShipSunkSound } from "@/utils/sounds";
import BattleshipSettings from "@/components/party/BattleshipSettings";
import GolfHoleView from "@/components/party/GolfHoleView";
import VaultView from "@/components/party/VaultView";
import type { BotLevel } from "@/types/game";
const AutodartsLiveScore = lazy(() => import("@/components/game/AutodartsLiveScore"));
import {
  allCells, applyPartyDart, cellLabel, createPartyGame, currentPartyTarget, golfTotal, isShipSunk, passPartyTurn, seaCell, totalRounds, turnLimit,
  CLOCK_TARGETS, DARTS_PER_TURN, DEFAULT_PARTY_OPTIONS, GOTCHA_TARGETS, MINIGOLF_HOLE_CHOICES, MINIGOLF_MAX_STROKES, PARTY_MODES, RING_LAYERS, SHANGHAI_ROUND_CHOICES, VAULT_LOCK_CHOICES,
  type PartyDart, type PartyEvent, type PartyMode, type PartyOptions, type PartyPlayer, type PartyState,
} from "@/utils/partyGames";
import { throwPartyBotDart } from "@/utils/partyBot";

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
/** The plain X01 lobby that carries the darts: a start score no party game can run down, no out rule. */
const AUTODARTS_CARRIER_SCORE = 901;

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

/**
 * Party games for the whole group: Battleship, Killer, Bermuda, Gotcha, Shanghai, Halve-It and Around the Clock, with bots.
 * They are played for fun and scored differently from X01 and Cricket, so nothing here is saved to the
 * statistics or the Elo ranking. The rules live in utils/partyGames; this page only shows and feeds them.
 */
const PartyGame = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { data: clubPlayers = [] } = usePlayers();

  const [mode, setMode] = useState<PartyMode>("battleship");
  const [slots, setSlots] = useState<PlayerSlot[]>([{ name: "" }, { name: "", bot: "medium" }]);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [peek, setPeek] = useState(false);
  /** The score pad can be folded away, so the sea and the fleets get the whole phone. */
  const [padOpen, setPadOpen] = useState(true);
  const [options, setOptions] = useState<PartyOptions>(DEFAULT_PARTY_OPTIONS);
  const [game, setGame] = useState<PartyState | null>(null);
  const [history, setHistory] = useState<PartyState[]>([]);
  /** Changes with every new game, so every game gets its own Autodarts lobby. */
  const [gameKey, setGameKey] = useState("party");
  useScreenWakeLock(!!game && !game.finished);

  // Autodarts only delivers the darts (through a plain X01 lobby); the party game itself runs here.
  const { clubId, club } = useClubBranding();
  const autodartsAvailable = clubHasFeature(club?.plan_tier, "autodarts");
  const [autodartsSources, setAutodartsSources] = useState<AutodartsSources>({ account: null, clubBoards: [] });
  const [autodartsEnabled, setAutodartsEnabled] = useState(false);
  const [autodartsSource, setAutodartsSource] = useState<AutodartsSource | null>(null);
  const setupOpen = !game;
  useEffect(() => {
    if (!clubId || !autodartsAvailable || !setupOpen) return;
    let cancelled = false;
    loadAutodartsSources()
      .then((sources) => { if (!cancelled) setAutodartsSources(sources); })
      .catch((e) => console.warn("Autodarts sources unavailable", e));
    return () => { cancelled = true; };
  }, [clubId, autodartsAvailable, setupOpen]);
  const partySources = connectedPartySources(autodartsSources);
  const autodartsOffered = autodartsAvailable && partySources.length > 0;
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

  // Battleship: a sound for every shot that was fired (the same switch as in the other games).
  const shotsFired = useRef(0);
  useEffect(() => {
    if (!game) { shotsFired.current = 0; return; }
    const fired = game.shots.length;
    if (game.mode === "battleship" && fired > shotsFired.current && window.localStorage.getItem("dart-sound-enabled") !== "false") {
      const e = game.lastEvent;
      if (e?.kind === "sunk") playShipSunkSound();
      else if (e?.kind === "hit" || (e?.kind === "salvo" && e.hits > 0)) playShipHitSound();
      else playShipSplashSound();
    }
    shotsFired.current = fired;
  }, [game]);

  // The own fleet is only shown on request and hides again when the turn passes on.
  const turnKey = game ? `${game.current}-${game.round}` : "";
  useEffect(() => { setPeek(false); }, [turnKey]);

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

        <section className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            {PARTY_MODES.map((m) => (
              <ChoiceChip key={m} selected={mode === m} onClick={() => setMode(m)} className="h-[56px] rounded-2xl font-display text-lg font-bold">
                {t(`party.mode.${m}`)}
              </ChoiceChip>
            ))}
          </div>
          <p className="rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">{t(`party.rules.${mode}`)}</p>
        </section>

        {mode === "battleship" && <BattleshipSettings value={options.battleship} onChange={(battleship) => setOptions((o) => ({ ...o, battleship }))} />}

        {mode === "shanghai" && (
          <section className="space-y-2 rounded-2xl border border-border bg-card px-4 py-3">
            <span className="text-sm font-medium">{t("party.shanghaiRounds")}</span>
            <div className="grid grid-cols-3 gap-2">
              {SHANGHAI_ROUND_CHOICES.map((n) => (
                <ChoiceChip key={n} selected={options.shanghaiRounds === n} onClick={() => setOptions((o) => ({ ...o, shanghaiRounds: n }))} className="min-h-[40px] text-sm">1–{n}</ChoiceChip>
              ))}
            </div>
          </section>
        )}

        {mode === "gotcha" && (
          <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
            <div className="space-y-2">
              <span className="text-sm font-medium">{t("party.gotchaTarget")}</span>
              <div className="grid grid-cols-3 gap-2">
                {GOTCHA_TARGETS.map((value) => (
                  <ChoiceChip key={value} selected={options.gotchaTarget === value} onClick={() => setOptions((o) => ({ ...o, gotchaTarget: value }))} className="min-h-[40px] text-sm">{value}</ChoiceChip>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t("party.gotchaOut")}</span>
              <div className="flex gap-2">
                {(["single", "double", "master"] as const).map((rule) => (
                  <ChoiceChip key={rule} selected={options.gotchaOut === rule} onClick={() => setOptions((o) => ({ ...o, gotchaOut: rule }))} className="min-h-[40px] text-sm">
                    {t(rule === "double" ? "party.outDouble" : rule === "master" ? "party.outMaster" : "party.outSingle")}
                  </ChoiceChip>
                ))}
              </div>
            </div>
          </section>
        )}

        {mode === "minigolf" && (
          <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
            <div className="space-y-2">
              <span className="text-sm font-medium">{t("party.golf.holes")}</span>
              <div className="grid grid-cols-3 gap-2">
                {MINIGOLF_HOLE_CHOICES.map((n) => (
                  <ChoiceChip key={n} selected={options.minigolf.holes === n} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, holes: n } }))} className="min-h-[40px] text-sm">{n}</ChoiceChip>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-sm font-medium">{t("party.golf.difficulty")}</span>
              <div className="grid grid-cols-3 gap-2">
                {(["easy", "normal", "hard"] as const).map((d) => (
                  <ChoiceChip key={d} selected={options.minigolf.difficulty === d} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, difficulty: d } }))} className="min-h-[40px] text-sm">{t(`party.golf.diff.${d}`)}</ChoiceChip>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t(`party.golf.diffInfo.${options.minigolf.difficulty}`)}</p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t("party.golf.maxStrokes")}</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" className="h-10 w-10" disabled={options.minigolf.maxStrokes <= MINIGOLF_MAX_STROKES.min} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, maxStrokes: o.minigolf.maxStrokes - 1 } }))} aria-label="-"><Minus className="h-4 w-4" /></Button>
                <span className="w-6 text-center font-display text-lg font-bold tabular-nums">{options.minigolf.maxStrokes}</span>
                <Button variant="outline" size="icon" className="h-10 w-10" disabled={options.minigolf.maxStrokes >= MINIGOLF_MAX_STROKES.max} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, maxStrokes: o.minigolf.maxStrokes + 1 } }))} aria-label="+"><Plus className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t("party.golf.shortcuts")}</span>
              <div className="flex gap-2">
                {([true, false] as const).map((on) => (
                  <ChoiceChip key={String(on)} selected={options.minigolf.shortcuts === on} onClick={() => setOptions((o) => ({ ...o, minigolf: { ...o.minigolf, shortcuts: on } }))} className="min-h-[40px] text-sm">{t(on ? "party.opt.on" : "party.opt.off")}</ChoiceChip>
                ))}
              </div>
            </div>
          </section>
        )}

        {mode === "vault" && (
          <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
            <div className="space-y-2">
              <span className="text-sm font-medium">{t("party.vault.locks")}</span>
              <div className="grid grid-cols-3 gap-2">
                {VAULT_LOCK_CHOICES.map((n) => (
                  <ChoiceChip key={n} selected={options.vault.locks === n} onClick={() => setOptions((o) => ({ ...o, vault: { ...o.vault, locks: n } }))} className="min-h-[40px] text-sm">{n}</ChoiceChip>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t("party.vault.bullHelp")}</span>
              <div className="flex gap-2">
                {([true, false] as const).map((on) => (
                  <ChoiceChip key={String(on)} selected={options.vault.bullHelp === on} onClick={() => setOptions((o) => ({ ...o, vault: { ...o.vault, bullHelp: on } }))} className="min-h-[40px] text-sm">{t(on ? "party.opt.on" : "party.opt.off")}</ChoiceChip>
                ))}
              </div>
            </div>
          </section>
        )}

        {mode === "killer" && (
          <section className="space-y-3 rounded-2xl border border-border bg-card px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t("party.lives")}</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" className="h-10 w-10" aria-label="−" disabled={options.lives <= 1} onClick={() => setOptions((o) => ({ ...o, lives: o.lives - 1 }))}><Minus className="h-4 w-4" /></Button>
                <span className="w-6 text-center font-display text-xl font-bold tabular-nums">{options.lives}</span>
                <Button variant="outline" size="icon" className="h-10 w-10" aria-label="+" disabled={options.lives >= 9} onClick={() => setOptions((o) => ({ ...o, lives: o.lives + 1 }))}><Plus className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t("party.killerZone")}</span>
              <div className="flex gap-2">
                {(["double", "any"] as const).map((zone) => (
                  <ChoiceChip key={zone} selected={options.killerZone === zone} onClick={() => setOptions((o) => ({ ...o, killerZone: zone }))} className="min-h-[40px] text-sm">
                    {t(zone === "double" ? "party.zoneDouble" : "party.zoneAny")}
                  </ChoiceChip>
                ))}
              </div>
            </div>
          </section>
        )}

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

        {autodartsOffered && (
          <PartyInputPicker
            enabled={autodartsEnabled}
            onEnabledChange={(on) => { setAutodartsEnabled(on); if (on && !autodartsSource) setAutodartsSource(partySources[0] ?? null); }}
            sources={autodartsSources}
            source={autodartsSource}
            onSourceChange={setAutodartsSource}
          />
        )}

        <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" onClick={start}>{t("game.startGame")}</Button>
      </div>
    );
  }

  const player = game.players[game.current];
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
  const eventText = (e: PartyEvent): string =>
    e.kind === "miss" ? t("party.ev.miss") :
    e.kind === "water" ? `${cellLabel(e.cell)}: ${t("party.ev.water")}` :
    e.kind === "near" ? `${cellLabel(e.cell)}: ${t("party.ev.near")}` :
    e.kind === "hit" ? `${cellLabel(e.cell)}: ${t("party.ev.hit")}` :
    e.kind === "sunk" ? `${cellLabel(e.cell)}: ${t("party.ev.sunk")}` :
    e.kind === "again" ? `${cellLabel(e.cell)}: ${t("party.ev.again")}` :
    e.kind === "salvo" ? `${t("party.ev.salvo")}: ${e.shots} / ${e.hits} / ${e.sunk}` :
    e.kind === "bust" ? t("party.ev.bust") :
    e.kind === "golf" ? t(`party.ev.golf.${e.result}`) :
    e.kind === "vault" ? (e.result === "none" ? t("party.ev.vault.none") : `${e.number > 0 && e.number <= 20 ? e.number + ": " : ""}${t(`party.ev.vault.${e.result}`)}`) :
    `${t("party.ev.gotcha")} ${e.names.join(", ")}`;
  const botTurn = !!player.botLevel && !game.finished;
  const seaLayers = game.options.battleship.grid === "rings" ? RING_LAYERS : [""];
  /** What the last dart did to the sea, for the fields to flare up. */
  const effect: RingEffect | null = (() => {
    const e = game.lastEvent;
    if (game.mode !== "battleship" || !e) return null;
    const id = `${game.shots.length}-${game.dartsThisTurn}-${game.current}-${game.round}`;
    if (e.kind === "salvo") return e.shots > 0 ? { cells: game.shots.slice(-e.shots), kind: e.hits > 0 ? "hit" : "water", id } : null;
    if (e.kind === "sunk") return { cells: game.players.flatMap((p) => p.ships).filter((ship) => ship.includes(e.cell) && isShipSunk(ship, game.shots)).flat(), kind: "sunk", id };
    if (e.kind === "hit" || e.kind === "water" || e.kind === "near") return { cells: [e.cell], kind: e.kind, id };
    return null;
  })();
  const toneOf = (field: string): RingTone => {
    const cell = seaCell(game, field);
    const mine = peek && !game.finished && player.ships.some((ship) => ship.includes(field));
    if (mine) return cell === "water" ? "mine" : "mineHit";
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
        <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" disabled={lastHumanStep < 0} onClick={undo} aria-label={t("game.undo")} title={t("game.undo")}>
          <Undo2 className="h-5 w-5" />
        </Button>
        <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={() => { if (game.finished || window.confirm(t("party.quitConfirm"))) setGame(null); }} aria-label={t("party.quit")} title={t("party.quit")}>
          <X className="h-5 w-5" />
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-3">
        <div className="mx-auto max-w-xl space-y-3">
          {game.finished ? (
            <section className="rounded-2xl border border-border bg-card p-5 text-center">
              <span aria-hidden="true" className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                <Trophy className="h-8 w-8" />
              </span>
              <h2 className="break-words font-display text-[28px] font-bold leading-tight">{game.winners.map((i) => game.players[i].name).join(" & ")}</h2>
              <p className="mt-1 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                {game.winners.length > 1 ? t("party.draw") : game.wonByShanghai ? t("party.shanghaiWin") : t("game.wins")}
              </p>
            </section>
          ) : (
            <section className="rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3" aria-live="polite">
              <p className="truncate text-xs font-semibold uppercase tracking-[0.12em] text-primary">{player.name}</p>
              <p className="font-display text-2xl font-bold leading-tight">{targetText}</p>
              <div className="mt-2 flex items-center gap-2">
                {Array.from({ length: turnLimit(game) }, (_, i) => (
                  <span key={i} className={`flex h-9 min-w-[3.25rem] items-center justify-center rounded-lg border px-2 font-display text-base font-bold tabular-nums ${
                    turnDarts[i] ? "border-border bg-card text-foreground" : i >= DARTS_PER_TURN ? "border-dashed border-accent text-accent" : "border-dashed border-border text-muted-foreground"
                  }`}>
                    {turnDarts[i] ? dartLabel(turnDarts[i], t("game.miss")) : "–"}
                  </span>
                ))}
                {game.lastTurnHalved && game.dartsThisTurn === 0 && <span className="ml-auto text-sm font-semibold text-destructive">{t("party.halved")}</span>}
              </div>
            </section>
          )}

          {game.lastEvent && (game.mode === "battleship" ? (
            <ShotBanner event={game.lastEvent} text={eventText(game.lastEvent)} effectId={`${game.shots.length}-${game.dartsThisTurn}-${game.current}-${game.lastEvent.kind}`} />
          ) : (
            <p className="rounded-xl border border-border bg-card px-3 py-2 text-center text-sm font-semibold" aria-live="polite">{eventText(game.lastEvent)}</p>
          ))}

          {game.mode === "battleship" && (
            <section className="space-y-2 rounded-2xl border border-border bg-card p-3">
              <div key={effect?.id ?? "calm"} className={effect && (effect.kind === "hit" || effect.kind === "sunk") ? "motion-safe:animate-ship-shake" : ""}>
                <BattleshipRing layers={seaLayers} toneOf={toneOf} effect={effect} hotNumbers={game.hotNumbers} maxWidthClass={seaLayers.length > 1 ? "max-w-[300px]" : "max-w-[250px]"}>
                  <span className="font-display text-2xl font-bold tabular-nums">{game.shots.length}<span className="text-sm text-muted-foreground">/{allCells(game.options.battleship.grid).length}</span></span>
                  <span className="text-xs text-muted-foreground">{t("party.ship.shotsFired")}</span>
                </BattleshipRing>
              </div>
              <BattleshipLegend label={t} showMine={peek && !game.finished} mineLabel={t("party.ship.legend.mine")} />
              {!game.finished && !botTurn && (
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
            />
          )}
          {game.mode === "minigolf" && game.lastHoleScores && !game.finished && (
            <p className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-center text-sm font-semibold" aria-live="polite">
              {t("party.golf.holeDone")}: {game.players.map((p, i) => `${p.name} ${game.lastHoleScores![i]}`).join(" · ")}
            </p>
          )}
          {game.mode === "vault" && !game.finished && (
            <VaultView
              lockCount={player.code.length}
              unlocked={player.unlocked}
              lo={player.lo}
              hi={player.hi}
              labels={{ lock: t("party.vault.lock"), between: t("party.vault.between") }}
            />
          )}

          <ul className="space-y-1.5">
            {game.players.map((p, i) => game.mode === "battleship" ? (
              <FleetStatus key={i} player={p} shots={game.shots} active={!game.finished && i === game.current} won={game.finished && game.winners.includes(i)} reveal={game.finished || (peek && i === game.current)} />
            ) : (
              <PlayerRow key={i} player={p} mode={game.mode} active={!game.finished && i === game.current} won={game.finished && game.winners.includes(i)} labels={rowLabels} gotchaTarget={game.options.gotchaTarget} />
            ))}
          </ul>

          {game.finished && (
            <div className="flex gap-2">
              <Button variant="outline" className="h-[52px] flex-1 rounded-[14px]" onClick={() => setGame(null)}>{t("party.otherGame")}</Button>
              <Button className="h-[52px] flex-1 rounded-[14px] text-base font-semibold" onClick={start}>{t("party.playAgain")}</Button>
            </div>
          )}
          {game.finished && (
            <Button variant="ghost" className="w-full" onClick={() => navigate("/")}>{t("common.backToHome")}</Button>
          )}
        </div>
      </div>

      {!game.finished && (
        <div className="shrink-0 border-t border-border px-3 pb-2 pt-2">
          <div className="mx-auto max-w-xl space-y-2">
            <button type="button" aria-expanded={padOpen} onClick={() => setPadOpen((v) => !v)} className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted">
              <ChevronDown className={`h-4 w-4 transition-transform ${padOpen ? "" : "rotate-180"}`} aria-hidden="true" />
              {t(padOpen ? "party.padHide" : "party.padShow")}
            </button>
            {autodartsOffered && autodartsEnabled && autodartsSource && (
              <Suspense fallback={null}>
                <AutodartsLiveScore
                  enabled={!game.finished}
                  paused={botTurn}
                  onClose={() => setAutodartsEnabled(false)}
                  onRoundCommit={applyVisit}
                  playerName={player.name}
                  onRequestManualEntry={() => setPadOpen(true)}
                  source={autodartsSource}
                  legKey={gameKey}
                  legPlayers={[autodartsSource.kind === "account" ? { kind: "host", name: "DartSpot" } : { kind: "guest", name: "DartSpot" }]}
                  legConfig={{ baseScore: AUTODARTS_CARRIER_SCORE, doubleOut: false }}
                />
              </Suspense>
            )}
            {padOpen && <DartScoreInput isDisabled={botTurn} onThrow={(value, multiplier) => advance(applyPartyDart(game, value, multiplier))} dartsThisRound={game.dartsThisTurn} />}
            <Button variant="outline" className="h-11 w-full rounded-xl" disabled={botTurn} onClick={() => advance(passPartyTurn(game))}>{t("game.nextPlayer")}</Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PartyGame;
