import { useState, useCallback, useEffect, useRef, lazy, Suspense } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Trophy, Play, RotateCcw, CheckCircle, Camera, PartyPopper, Undo2, Flame, Heart, PiggyBank, Clock, Flag, Medal, Target, Radio } from "lucide-react";
import { DartLoaderIcon as Loader2 } from "@/components/icons/DartIcons";
import DartScoreInput from "@/components/game/DartScoreInput";
import CheckoutSuggestion from "@/components/game/CheckoutSuggestion";
import CoachingPlan from "@/components/training/CoachingPlan";
import DrillListCard from "@/components/training/DrillListCard";
import DrillDifficultyBadge from "@/components/training/DrillDifficultyBadge";
import DrillStatTile from "@/components/training/DrillStatTile";
import TrainingActionButton from "@/components/training/TrainingActionButton";
import TrainingOptionChip from "@/components/training/TrainingOptionChip";
import TrainingScreenHeader from "@/components/training/TrainingScreenHeader";
import TrainingSectionLabel from "@/components/training/TrainingSectionLabel";
import VisitDartDots from "@/components/training/VisitDartDots";
// Loaded lazily, same as Game.tsx's own identical import — LiveCamera pulls in onnxruntime-web +
// vision utilities (~112KB) that cameraEnabled (default false, see below) has no use for on a
// manual/quick-round drill. Type-only imports are erased at compile time, so they don't defeat
// the code-split the way a value import of the same module would.
const LiveCamera = lazy(() => import("@/components/game/LiveCamera"));
import type { DetectedDart } from "@/components/game/LiveCamera";
import { CHECKOUT_ROUTES } from "@/utils/checkoutTable";
import { isAchievableVisitTotal } from "@/utils/dartStats";
import { trackUsage } from "@/lib/analytics";
import { useLanguage } from "@/contexts/LanguageContext";
import { Sparkline } from "@/components/stats/StatPrimitives";
import { useToast } from "@/hooks/use-toast";
import { useClubBranding } from "@/contexts/ClubBrandingContext";
import { clubHasFeature } from "@/lib/planFeatures";
import { useAuth } from "@/contexts/AuthContext";
import { useOnlineRoom } from "@/hooks/useOnlineRoom";
import { submitRoomProgress } from "@/lib/onlineRooms";
import PartyInputArea from "@/components/party/PartyInputArea";
import { usePartyInput } from "@/hooks/usePartyInput";
import { drillDrawRandom, duelSeedOf } from "@/lib/drillRandom";
import { TrainingDuelOpenRooms, TrainingDuelRoomScreen, TrainingDuelStandings, TrainingDuelStart } from "@/components/training/TrainingDuel";
import {
  type TrainingDrill,
  TRAINING_DRILLS,
  type RecordEntry,
  recordVariant,
  loadRecord,
  saveRecord,
  type HistoryEntry,
  loadHistory,
  pushHistoryEntry,
  type StreakState,
  loadStreak,
  recordPracticeDay,
} from "@/lib/trainingRecords";

/** Drills with an X01-style countdown checkout target — the only ones a visit-TOTAL (quick-round
 *  presets, typed total, or voice) can apply to, since the other drills need to know WHICH segment
 *  was hit, not just a sum. */
const CHECKOUT_DRILL_IDS = ["121-challenge", "pressure-training", "random-finish", "legendary-finishes"];

// TrainingDrill, TRAINING_DRILLS, DIFFICULTY_COLORS, DIFFICULTY_LABEL_KEY, and the personal-
// records/history/streak storage below all now live in @/lib/trainingRecords (2026-09-10) — see
// that file's own doc comment for why: importing any named export straight from this page module
// used to drag Statistics.tsx (which needs the drill catalog for its "Mein Training" tab) into
// this page's heavy LiveCamera/ONNX dependency chain, crashing /statistics in production.

interface HalveItRound {
  labelKey: string;
  kind: "number" | "anyDouble" | "anyTriple" | "bull";
  number?: number;
}
/** 10-round Halve It sequence — mixes fixed numbers with "any double/triple/bull" rounds,
 *  the way it's traditionally chalked up on a pub blackboard. */
const HALVE_IT_ROUNDS: HalveItRound[] = [
  { labelKey: "20", kind: "number", number: 20 },
  { labelKey: "training.anyDouble", kind: "anyDouble" },
  { labelKey: "19", kind: "number", number: 19 },
  { labelKey: "18", kind: "number", number: 18 },
  { labelKey: "game.bull", kind: "bull" },
  { labelKey: "17", kind: "number", number: 17 },
  { labelKey: "training.anyTriple", kind: "anyTriple" },
  { labelKey: "16", kind: "number", number: 16 },
  { labelKey: "15", kind: "number", number: 15 },
  { labelKey: "training.anyDouble", kind: "anyDouble" },
];
const HALVE_IT_START = 40;
const BOBS_27_ROUNDS = 20;

/** Double fields for doubles-only drill */
const DOUBLE_TARGETS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25];

/** Single targets for Big Single Lock (ascending 1 → 20) */
const BIG_SINGLE_TARGETS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

/** Pressure checkout values */
const PRESSURE_CHECKOUTS = [32, 40, 16, 36, 24, 8, 20, 50, 64, 80];

/** Legendary Finishes: an ascending-difficulty ladder of real, achievable-in-3-darts checkouts
 *  (all present in CHECKOUT_ROUTES) instead of one fixed or fully random target. Tier badges
 *  (Bronze < 100, Silver 100-140, Gold ≥ 141 — see the live-view block below) are derived straight
 *  from the value itself, so no separate tier data is needed here. */
const LEGENDARY_FINISHES = [40, 60, 81, 100, 121, 141, 160, 170];

const BULL_CONTROL_MAX_PLAYERS = 8;
const BULL_CONTROL_START_POINTS = [101, 201, 301, 501];
const BOARD_NUMBERS_ASCENDING = Array.from({ length: 20 }, (_, i) => i + 1);
const BOARD_NUMBERS_DESCENDING = [...BOARD_NUMBERS_ASCENDING].reverse();
/** Target Grind / Sudden Death / Combo Risk field picker: 20 → 1, then Bull. */
const TARGET_FIELD_NUMBERS = [...BOARD_NUMBERS_DESCENDING, 25];

/** Setup and play screens fill the space between the app header (~3.6rem) and the bottom nav
 *  (5rem + safe area on phones, gone from md up) so their main action / score entry can sit at the
 *  bottom of the screen instead of floating mid-page. */
const TRAINING_SCREEN_MIN_HEIGHT =
  "min-h-[calc(100dvh-3.75rem-5rem-env(safe-area-inset-bottom))] md:min-h-[calc(100dvh-3.75rem-1.5rem)]";
/** Play screen: small uppercase label above the big target number. */
const DRILL_TARGET_LABEL_CLASS = "mb-1 text-xs uppercase tracking-[0.12em] text-muted-foreground";
/** Play screen: the big target / remaining number. */
const DRILL_TARGET_VALUE_CLASS = "font-display text-[56px] font-bold leading-none tabular-nums text-primary";
/** Play screen: S / D / T progress pills (Shanghai, Shanghai Round the Clock). */
const DRILL_PROGRESS_PILL_CLASS = "rounded-full border px-3 py-1 font-display text-sm font-bold transition-colors";

/** Every remaining score actually achievable in 3 darts ending on a double — a uniform 2-170
 *  random pick (the previous implementation) hands out 162/163/165/166/168/169 as often as any
 *  real target, but none of those are checkoutable at all under double-out, so a "random finish"
 *  drill could assign an unwinnable practice target. */
const VALID_CHECKOUTS = Object.keys(CHECKOUT_ROUTES).map(Number);

/** Generates a random checkout that's actually achievable in 3 darts. */
function randomCheckout(random: () => number = Math.random): number {
  return VALID_CHECKOUTS[Math.floor(random() * VALID_CHECKOUTS.length)];
}

/** Given a FINISHED drill state, returns the comparable result for this run, or null if this
 *  particular run doesn't produce one (e.g. a round-cappable drill cut short before actually
 *  reaching the end — see `completedFully` — isn't a fair "how fast can you finish" data point). */
function computeRecordCandidate(drillId: string, state: DrillState, t: (key: string) => string): Omit<RecordEntry, "achievedAt"> | null {
  switch (drillId) {
    case "around-the-clock":
    case "doubles-only":
    case "big-single-lock":
    case "ghost-race":
      return state.completedFully ? { value: state.dartsThrown, higherIsBetter: false, label: t("training.recordDartsToComplete") } : null;
    case "121-challenge":
      return state.remaining === 0 ? { value: state.dartsThrown, higherIsBetter: false, label: t("training.recordDartsToCheckout") } : null;
    case "pressure-training":
    case "random-finish":
    case "legendary-finishes":
      return { value: state.dartsThrown, higherIsBetter: false, label: t("training.recordDartsForAllCheckouts") };
    case "combo-risk":
      // The record is total BANKED points, not the highest streak reached — banking too late (or
      // not at all) loses everything unbanked, by design, so the comparable number has to be what
      // actually survived to the end of the run.
      return { value: state.bankedPoints ?? 0, higherIsBetter: true, label: t("training.finalBankedLabel") };
    case "target-grind":
    case "random-score":
      return state.dartsThrown > 0
        ? { value: Math.round((state.hits / state.dartsThrown) * 100), higherIsBetter: true, label: t("training.recordHitRatePercent") }
        : null;
    case "free-scoring":
      return state.dartsThrown > 0
        ? { value: Math.round(((state.totalPoints ?? 0) / state.dartsThrown) * 3 * 10) / 10, higherIsBetter: true, label: t("training.avg3Dart") }
        : null;
    case "shanghai":
      return { value: state.shanghaiScore ?? 0, higherIsBetter: true, label: t("training.recordShanghaiScore") };
    case "shanghai-rtc":
      return { value: state.rtcScore ?? 0, higherIsBetter: true, label: t("training.recordScore") };
    case "halve-it":
      return { value: state.remaining, higherIsBetter: true, label: t("training.recordFinalScore") };
    case "bobs-27":
      return { value: Math.max(0, state.remaining), higherIsBetter: true, label: t("training.recordFinalScore") };
    case "sudden-death":
      // Every run of Sudden Death ends in a loss by design (three misses and you're out) — there's
      // no "completedFully" gate to fail here, unlike the checkout drills above. The comparable
      // number is simply how many consecutive hits you racked up before that happened.
      return { value: state.hits, higherIsBetter: true, label: t("training.recordMostHits") };
    default:
      return null;
  }
}

/** Generates a random random-score target: {base, mul, label} */
function randomTarget(t: (key: string) => string, random: () => number = Math.random): { base: number; mul: number; label: string } {
  const roll = random();
  if (roll < 0.15) {
    // Bull / Bullseye
    return random() < 0.5
      ? { base: 25, mul: 1, label: `${t("game.bull")} (25)` }
      : { base: 25, mul: 2, label: `${t("game.bullseye")} (50)` };
  }
  const base = Math.floor(random() * 20) + 1;
  const mulRoll = random();
  if (mulRoll < 0.55) return { base, mul: 1, label: `S${base}` };
  if (mulRoll < 0.85) return { base, mul: 2, label: `D${base}` };
  return { base, mul: 3, label: `T${base}` };
}

/** Active drill state */
interface DrillState {
  drillId: string;
  /** Duel rooms: the seed every device draws its random targets from, and how many were drawn so far (see lib/drillRandom). */
  seed?: number | null;
  targetsDrawn?: number;
  dartsThrown: number;
  dartsThisRound: number;
  hits: number;
  hitsThisRound: number;
  currentTarget: number;
  targetList: number[];
  targetIndex: number;
  remaining: number; // for checkout drills
  finished: boolean;
  roundScores: number[]; // per-round scores for summary
  /** Big Single Lock: index of the last locked segment (or -1) */
  lockedIndex?: number;
  /** Configurable round cap for endless drills */
  maxRounds?: number;
  roundsPlayed?: number;
  /** Target Grind: chosen target multiplier & base */
  targetBase?: number;
  targetMul?: number;
  /** Random Score: current random target label + spec */
  randomBase?: number;
  randomMul?: number;
  randomLabel?: string;
  /** Bull Control: players, whose turn it is and who currently owns the scoring licence */
  bcPlayers?: { name: string; remaining: number }[];
  bcTurn?: number;
  bcScorer?: number;
  bcNumber?: number;
  bcWinner?: string;
  /** Shanghai: multipliers (1/2/3) hit on the current number so far this round, and running score */
  shanghaiMultsHit?: number[];
  shanghaiScore?: number;
  shanghaiWin?: boolean;
  /** Shanghai Round the Clock: which of Single(1)/Triple(3) were hit THIS TURN — resets whenever
   *  a turn ends without hitting the finishing double (see rtcMissedAt below), so completing the
   *  double always requires Single+Triple within the same 3-dart visit. Drives the UI pills and
   *  the finishing-double gate check ONLY — never gates scoring, see rtcScoredMults. */
  rtcMultsHit?: number[];
  /** Which of Single(1)/Triple(3) have ever been SCORED for the CURRENT number, persisting
   *  across turns until the number is actually completed (only cleared on advance). Separate
   *  from rtcMultsHit specifically so a reset-for-missing-the-finish turn can't let the same
   *  Single/Triple pay out again next turn — that was scoring the same hit twice. */
  rtcScoredMults?: number[];
  rtcScore?: number;
  rtcWin?: boolean;
  /** Increments every time progress on the current number becomes newly unrecoverable — a
   *  counter (not a boolean) so the UI can key an animation off it and re-flash even if it fires
   *  on back-to-back turns. */
  rtcMissedAt?: number;
  /** Halve It: points accumulated so far this round (reset each round; `remaining` is the running score) */
  hiRoundPoints?: number;
  /** True only when a round-cappable drill (around-the-clock, doubles-only, big-single-lock)
   *  actually reached the end of its target list — as opposed to `finished` becoming true because
   *  the optional round limit ran out first. Personal-record tracking only counts the former;
   *  a session cut short by the round cap isn't a comparable "how fast can you finish" result. */
  completedFully?: boolean;
  /** Sudden Death: lives remaining (drops on each miss of the current target; drill ends at 0)
   *  and the starting count it began with (kept alongside so the finished-overlay/record variant
   *  can still reference "out of how many" after livesRemaining has hit 0). */
  livesRemaining?: number;
  startingLives?: number;
  /** Combo Risk: current consecutive-hit streak, points accumulated on the current streak that
   *  haven't been banked yet (wiped to 0 by the next miss), and points already safely banked
   *  (survives a miss — only pendingPoints is ever at risk). */
  comboStreak?: number;
  pendingPoints?: number;
  bankedPoints?: number;
  /** Warm-up Scoring: every point scored, points of the visit in progress, best finished visit, 180s. */
  totalPoints?: number;
  freeRoundPoints?: number;
  bestRound?: number;
  count180?: number;
}

/** Pre-start configuration for a drill */
interface DrillConfig {
  maxRounds?: number;
  targetBase?: number;
  targetMul?: number;
  bcPlayerNames?: string[];
  bcNumber?: number;
  bcStart?: number;
  /** Shanghai Round the Clock: which number (1-20) to start the sequence at. */
  rtcStart?: number;
  /** Sudden Death: how many misses of the target are allowed before the drill ends. */
  startingLives?: number;
}

const TrainingPage = () => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { club } = useClubBranding();
  const [selectedDrill, setSelectedDrill] = useState<TrainingDrill | null>(null);
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [drillState, setDrillState] = useState<DrillState | null>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  // The darts can also come from an Autodarts board (a plain X01 carrier lobby, see PartyInputArea); camera and board exclude each other.
  const dartInput = usePartyInput(drillState !== null);
  const autodartsOn = dartInput.method === "autodarts";
  const [runKey, setRunKey] = useState("run");
  const [drillConfig, setDrillConfig] = useState<DrillConfig>({});
  const [currentRecord, setCurrentRecord] = useState<RecordEntry | null>(null);
  const [brokeRecord, setBrokeRecord] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [rtcFlash, setRtcFlash] = useState(false);
  const [undoStack, setUndoStack] = useState<DrillState[]>([]);
  // Practice streak (see recordPracticeDay's own doc comment) — loaded once up front so it's
  // already there to show even before the player finishes their first drill of this session.
  const [streak, setStreak] = useState<StreakState | null>(() => loadStreak());

  // Online duel: /training?room=<id> is a room in which everybody plays the same drill on their own device
  // (keypad or camera) and the room shows the standings live (see components/training/TrainingDuel).
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const duelId = searchParams.get("room");
  const duel = useOnlineRoom(duelId ?? undefined, user?.id);
  const duelActive = duel.room?.kind === "training" && duel.room.status === "active";
  const duelStartedFor = useRef<string | null>(null);

  // Shanghai Round the Clock: brief visible feedback the instant progress becomes unrecoverable,
  // instead of only a silent state reset the player might not notice until the next dart.
  useEffect(() => {
    if (!drillState?.rtcMissedAt) return;
    setRtcFlash(true);
    const t = window.setTimeout(() => setRtcFlash(false), 700);
    return () => window.clearTimeout(t);
  }, [drillState?.rtcMissedAt]);

  // Load whatever's on record for this drill as soon as it's picked (needed on both the
  // pre-start screen and the finished-summary screen). Also reacts to the round-cap picker for
  // Target Grind, so the shown record tracks whichever variant is currently selected.
  useEffect(() => {
    const variant = selectedDrill ? recordVariant(selectedDrill.id, { maxRounds: drillConfig.maxRounds, rtcStart: drillConfig.rtcStart, targetBase: drillConfig.targetBase, targetMul: drillConfig.targetMul, lives: drillConfig.startingLives }) : undefined;
    setCurrentRecord(selectedDrill ? loadRecord(selectedDrill.id, variant) : null);
    setHistory(selectedDrill ? loadHistory(selectedDrill.id, variant) : []);
  }, [selectedDrill, drillConfig.maxRounds, drillConfig.rtcStart, drillConfig.targetBase, drillConfig.targetMul, drillConfig.startingLives]);

  // Compare + persist the instant a run finishes.
  useEffect(() => {
    if (!selectedDrill || !drillState?.finished) return;
    const candidate = computeRecordCandidate(selectedDrill.id, drillState, t);
    if (!candidate) {
      setBrokeRecord(false);
      return;
    }
    const variant = recordVariant(selectedDrill.id, { maxRounds: drillState.maxRounds, rtcStart: drillState.targetList?.[0], targetBase: drillState.targetBase, targetMul: drillState.targetMul, lives: drillState.startingLives });
    const achievedAt = new Date().toISOString();
    setHistory(pushHistoryEntry(selectedDrill.id, { value: candidate.value, achievedAt }, variant));
    setStreak(recordPracticeDay());
    const existing = loadRecord(selectedDrill.id, variant);
    const isNew = !existing || (candidate.higherIsBetter ? candidate.value > existing.value : candidate.value < existing.value);
    if (isNew) {
      const entry: RecordEntry = { ...candidate, achievedAt };
      saveRecord(selectedDrill.id, entry, variant);
      setCurrentRecord(entry);
      setBrokeRecord(true);
    } else {
      setBrokeRecord(false);
    }
  }, [drillState, selectedDrill, t]);

  const categories = [
    { key: "all", label: t("training.categoryAll") },
    { key: "doubles", label: t("training.categoryDoubles") },
    { key: "finishing", label: t("training.categoryFinishing") },
    { key: "accuracy", label: t("training.categoryAccuracy") },
    { key: "pressure", label: t("training.categoryPressure") },
  ];

  const filteredDrills = filterCategory === "all"
    ? TRAINING_DRILLS
    : TRAINING_DRILLS.filter((d) => d.category === filterCategory);

  /** Start an active drill session */
  const startDrill = (drill: TrainingDrill, config: DrillConfig = drillConfig, seed: number | null = null) => {
    setRunKey(`run-${Date.now()}`);
    trackUsage("training_start");
    setBrokeRecord(false);
    setRtcFlash(false);
    setUndoStack([]);
    const state: DrillState = {
      drillId: drill.id,
      seed,
      targetsDrawn: 0,
      dartsThrown: 0,
      dartsThisRound: 0,
      hits: 0,
      hitsThisRound: 0,
      currentTarget: 0,
      targetList: [],
      targetIndex: 0,
      remaining: 0,
      finished: false,
      roundScores: [],
      roundsPlayed: 0,
      maxRounds: config.maxRounds,
    };

    switch (drill.id) {
      case "around-the-clock":
      case "ghost-race":
        // Ghost Race is mechanically identical to Around the Clock (see processDart's matching
        // combined case) — the only difference is the live pace-vs-record indicator added in the
        // live-view JSX, computed on the fly from currentRecord, not stored on DrillState.
        state.targetList = Array.from({ length: 20 }, (_, i) => i + 1);
        state.currentTarget = 1;
        break;
      case "doubles-only":
        state.targetList = [...DOUBLE_TARGETS];
        state.currentTarget = DOUBLE_TARGETS[0];
        break;
      case "121-challenge":
        state.remaining = 121;
        state.currentTarget = 121;
        break;
      case "pressure-training":
        state.targetList = [...PRESSURE_CHECKOUTS];
        state.currentTarget = PRESSURE_CHECKOUTS[0];
        state.remaining = PRESSURE_CHECKOUTS[0];
        break;
      case "random-finish": {
        const val = randomCheckout(drillDrawRandom(seed, 0));
        state.targetsDrawn = 1;
        state.remaining = val;
        state.currentTarget = val;
        break;
      }
      case "target-grind": {
        const base = config.targetBase ?? 20;
        const mul = config.targetMul ?? 3;
        state.targetBase = base;
        state.targetMul = mul;
        state.currentTarget = base * mul;
        state.maxRounds = config.maxRounds ?? 10;
        break;
      }
      case "sudden-death": {
        const base = config.targetBase ?? 20;
        const mul = config.targetMul ?? 3;
        const lives = Math.max(1, config.startingLives ?? 3);
        state.targetBase = base;
        state.targetMul = mul;
        state.currentTarget = base * mul;
        state.startingLives = lives;
        state.livesRemaining = lives;
        break;
      }
      case "big-single-lock":
        state.targetList = [...BIG_SINGLE_TARGETS];
        state.currentTarget = BIG_SINGLE_TARGETS[0];
        state.lockedIndex = -1;
        break;
      case "legendary-finishes":
        state.targetList = [...LEGENDARY_FINISHES];
        state.currentTarget = LEGENDARY_FINISHES[0];
        state.remaining = LEGENDARY_FINISHES[0];
        break;
      case "combo-risk": {
        const base = config.targetBase ?? 20;
        const mul = config.targetMul ?? 3;
        state.targetBase = base;
        state.targetMul = mul;
        state.currentTarget = base * mul;
        state.maxRounds = config.maxRounds ?? 5;
        state.comboStreak = 0;
        state.pendingPoints = 0;
        state.bankedPoints = 0;
        break;
      }
      case "free-scoring":
        // Nothing to aim at — every dart just scores. undefined maxRounds = endless (ended by the player).
        state.maxRounds = config.maxRounds;
        state.totalPoints = 0;
        state.freeRoundPoints = 0;
        state.bestRound = 0;
        state.count180 = 0;
        break;
      case "random-score": {
        const randTarget = randomTarget(t, drillDrawRandom(seed, 0));
        state.targetsDrawn = 1;
        state.randomBase = randTarget.base;
        state.randomMul = randTarget.mul;
        state.randomLabel = randTarget.label;
        state.maxRounds = 10;
        break;
      }
      case "shanghai":
        state.targetList = Array.from({ length: 20 }, (_, i) => i + 1);
        state.currentTarget = 1;
        state.shanghaiScore = 0;
        state.shanghaiMultsHit = [];
        break;
      case "shanghai-rtc": {
        const start = Math.min(20, Math.max(1, config.rtcStart ?? 1));
        state.targetList = Array.from({ length: 20 - start + 1 }, (_, i) => start + i);
        state.currentTarget = start;
        state.rtcScore = 0;
        state.rtcMultsHit = [];
        state.rtcScoredMults = [];
        state.maxRounds = config.maxRounds;
        break;
      }
      case "halve-it":
        state.remaining = HALVE_IT_START;
        state.hiRoundPoints = 0;
        state.targetIndex = 0;
        break;
      case "bobs-27":
        state.remaining = 27;
        state.targetIndex = 0; // round number = targetIndex + 1
        break;
      case "bull-control": {
        const names = (config.bcPlayerNames && config.bcPlayerNames.length >= 2
          ? config.bcPlayerNames
          : [`${t("stats.player")} 1`, `${t("stats.player")} 2`]).map((n, i) => n.trim() || `${t("stats.player")} ${i + 1}`);
        const start = config.bcStart ?? 301;
        state.bcPlayers = names.map((name) => ({ name, remaining: start }));
        state.bcTurn = 0;
        state.bcScorer = -1;
        state.bcNumber = config.bcNumber ?? 20;
        break;
      }
    }

    setDrillState(state);
  };

  /** Process a single dart (from manual input or camera) in the active drill */
  const processDart = useCallback((scoreValue: number, mul: number) => {
    if (!selectedDrill) return;
    const points = scoreValue === 25 && mul === 3 ? 0 : scoreValue * mul;
    const baseValue = scoreValue === 50 ? 25 : scoreValue;

    setDrillState((prev) => {
      if (!prev || prev.finished) return prev;
      const newDartsThisRound = prev.dartsThisRound + 1;
      const updated = { ...prev, dartsThrown: prev.dartsThrown + 1, dartsThisRound: newDartsThisRound };

      switch (selectedDrill.id) {
        case "around-the-clock":
        case "ghost-race": {
          // Hit the current target number (any multiplier) — see startDrill's matching combined
          // case for why Ghost Race shares this exact mechanic with Around the Clock.
          if (baseValue === prev.currentTarget) {
            updated.hits++;
            const nextIdx = prev.targetIndex + 1;
            if (nextIdx >= prev.targetList.length) {
              updated.finished = true;
              updated.completedFully = true;
            } else {
              updated.targetIndex = nextIdx;
              updated.currentTarget = prev.targetList[nextIdx];
            }
          }
          break;
        }

        case "doubles-only": {
          // Must hit the double of the current target
          if (baseValue === prev.currentTarget && mul === 2) {
            updated.hits++;
            const nextIdx = prev.targetIndex + 1;
            if (nextIdx >= prev.targetList.length) {
              updated.finished = true;
              updated.completedFully = true;
            } else {
              updated.targetIndex = nextIdx;
              updated.currentTarget = prev.targetList[nextIdx];
            }
          }
          break;
        }

        case "121-challenge": {
          const newRemaining = prev.remaining - points;
          if (newRemaining < 0 || newRemaining === 1) {
            // Bust — already certain this visit can't check out, reset right away instead of
            // making the player throw out the rest of a visit that no longer matters.
            updated.dartsThisRound = 0;
            updated.remaining = prev.remaining;
          } else if (newRemaining === 0) {
            updated.remaining = 0;
            updated.finished = true;
            updated.hits++;
          } else {
            updated.remaining = newRemaining;
            updated.currentTarget = newRemaining;
            // Unlike a bust, surviving a visit without checking out isn't an error — this is a
            // continuous countdown, so `remaining` keeps counting down for real. But the per-visit
            // dart counter still needs to reset at the 3-dart boundary like every other drill's,
            // or it grows unbounded across visits (breaks the 3-dot counter display and the
            // camera's dartsRemaining tracking, which derives from it).
            if (newDartsThisRound >= 3) updated.dartsThisRound = 0;
          }
          break;
        }

        case "pressure-training": {
          const newRemaining = prev.remaining - points;
          if (newRemaining === 0) {
            updated.hits++;
            const nextIdx = prev.targetIndex + 1;
            if (nextIdx >= prev.targetList.length) {
              updated.finished = true;
            } else {
              updated.targetIndex = nextIdx;
              updated.currentTarget = prev.targetList[nextIdx];
              updated.remaining = prev.targetList[nextIdx];
            }
            updated.dartsThisRound = 0;
          } else if (newRemaining < 0 || newRemaining === 1) {
            // Bust — already certain, reset right away instead of waiting out the rest of this visit
            updated.remaining = prev.targetList[prev.targetIndex];
            updated.dartsThisRound = 0;
          } else {
            updated.remaining = newRemaining;
            if (newDartsThisRound >= 3) {
              // Failed to check out in 3 darts, reset
              updated.remaining = prev.targetList[prev.targetIndex];
              updated.dartsThisRound = 0;
            }
          }
          break;
        }

        case "random-finish": {
          const newRemaining = prev.remaining - points;
          if (newRemaining === 0) {
            updated.hits++;
            // Generate next random checkout
            const next = randomCheckout(drillDrawRandom(prev.seed, prev.targetsDrawn ?? 0));
            updated.targetsDrawn = (prev.targetsDrawn ?? 0) + 1;
            updated.remaining = next;
            updated.currentTarget = next;
            updated.dartsThisRound = 0;
            // After 10 successful checkouts, finish
            if (updated.hits >= 10) {
              updated.finished = true;
            }
          } else if (newRemaining < 0 || newRemaining === 1) {
            // Bust — already certain, reset right away instead of waiting out the rest of this visit
            const next = randomCheckout(drillDrawRandom(prev.seed, prev.targetsDrawn ?? 0));
            updated.targetsDrawn = (prev.targetsDrawn ?? 0) + 1;
            updated.remaining = next;
            updated.currentTarget = next;
            updated.dartsThisRound = 0;
          } else {
            updated.remaining = newRemaining;
            if (newDartsThisRound >= 3) {
              const next = randomCheckout(drillDrawRandom(prev.seed, prev.targetsDrawn ?? 0));
              updated.targetsDrawn = (prev.targetsDrawn ?? 0) + 1;
              updated.remaining = next;
              updated.currentTarget = next;
              updated.dartsThisRound = 0;
            }
          }
          break;
        }

        case "legendary-finishes": {
          // Same sequential-ladder mechanic as pressure-training (see that case above) — just
          // walking LEGENDARY_FINISHES instead of PRESSURE_CHECKOUTS.
          const newRemaining = prev.remaining - points;
          if (newRemaining === 0) {
            updated.hits++;
            const nextIdx = prev.targetIndex + 1;
            if (nextIdx >= prev.targetList.length) {
              updated.finished = true;
            } else {
              updated.targetIndex = nextIdx;
              updated.currentTarget = prev.targetList[nextIdx];
              updated.remaining = prev.targetList[nextIdx];
            }
            updated.dartsThisRound = 0;
          } else if (newRemaining < 0 || newRemaining === 1) {
            updated.remaining = prev.targetList[prev.targetIndex];
            updated.dartsThisRound = 0;
          } else {
            updated.remaining = newRemaining;
            if (newDartsThisRound >= 3) {
              updated.remaining = prev.targetList[prev.targetIndex];
              updated.dartsThisRound = 0;
            }
          }
          break;
        }

        case "target-grind": {
          // Count hits on chosen target across configured rounds
          if (
            baseValue === (prev.targetBase ?? 20) &&
            mul === (prev.targetMul ?? 3)
          ) {
            updated.hits++;
          }
          updated.roundScores = [...(prev.roundScores || []), points];
          const totalDarts = (prev.maxRounds ?? 10) * 3;
          if (updated.dartsThrown >= totalDarts) {
            updated.finished = true;
          }
          break;
        }

        case "combo-risk": {
          // Push-your-luck: a hit on the chosen field extends the current streak and adds
          // streak-weighted points to the UNBANKED pending pile; any miss wipes pendingPoints (and
          // the streak) back to 0 — only bankPoints() (triggered by the player's own Bank button,
          // not by a dart) ever moves points from pending into the safe bankedPoints total. Ends
          // after a fixed dart budget (maxRounds*3, same convention as target-grind); whatever is
          // still pending at that point is lost, same as a miss — deliberately, that's the risk.
          const isHit = baseValue === (prev.targetBase ?? 20) && mul === (prev.targetMul ?? 3);
          if (isHit) {
            const newStreak = (prev.comboStreak ?? 0) + 1;
            updated.comboStreak = newStreak;
            updated.pendingPoints = (prev.pendingPoints ?? 0) + newStreak * points;
            updated.hits = prev.hits + 1;
          } else {
            updated.comboStreak = 0;
            updated.pendingPoints = 0;
          }
          const totalDarts = (prev.maxRounds ?? 5) * 3;
          if (updated.dartsThrown >= totalDarts) {
            updated.finished = true;
          }
          break;
        }

        case "sudden-death": {
          // Self-contained: unlike target-grind (round-capped) this drill has no round limit at
          // all — it simply runs until lives hit 0, so it never touches maxRounds/the generic
          // round-boundary block below (both stay undefined/no-ops for this drill, as confirmed by
          // reading that block before adding this case).
          const isHit = baseValue === (prev.targetBase ?? 20) && mul === (prev.targetMul ?? 3);
          if (isHit) {
            updated.hits = prev.hits + 1;
            updated.hitsThisRound = prev.hitsThisRound + 1;
          } else {
            const livesLeft = Math.max(0, (prev.livesRemaining ?? prev.startingLives ?? 3) - 1);
            updated.livesRemaining = livesLeft;
            if (livesLeft <= 0) {
              updated.finished = true;
            }
          }
          updated.roundScores = [...(prev.roundScores || []), isHit ? points : 0];
          break;
        }

        case "big-single-lock": {
          // Count single hits on the current target within the 3-dart round
          if (baseValue === prev.currentTarget && mul === 1) {
            updated.hits++;
            updated.hitsThisRound = prev.hitsThisRound + 1;
          }
          updated.roundScores = [...(prev.roundScores || []), points];
          break;
        }

        case "free-scoring": {
          updated.totalPoints = (prev.totalPoints ?? 0) + points;
          updated.freeRoundPoints = (prev.freeRoundPoints ?? 0) + points;
          if (points > 0) updated.hits = prev.hits + 1;
          updated.roundScores = [...(prev.roundScores || []), points];
          break;
        }

        case "random-score": {
          if (
            baseValue === (prev.randomBase ?? 0) &&
            mul === (prev.randomMul ?? 0)
          ) {
            updated.hits++;
            updated.hitsThisRound = prev.hitsThisRound + 1;
          }
          updated.roundScores = [...(prev.roundScores || []), points];
          break;
        }

        case "shanghai": {
          const targetNum = prev.currentTarget;
          if (baseValue === targetNum) {
            const multsHit = new Set(prev.shanghaiMultsHit ?? []);
            multsHit.add(mul);
            updated.shanghaiMultsHit = Array.from(multsHit);
            updated.shanghaiScore = (prev.shanghaiScore ?? 0) + points;
            updated.hits = prev.hits + 1;
            if (multsHit.has(1) && multsHit.has(2) && multsHit.has(3)) {
              updated.finished = true;
              updated.shanghaiWin = true;
            }
          }
          updated.roundScores = [...(prev.roundScores || []), baseValue === targetNum ? points : 0];
          break;
        }

        case "shanghai-rtc": {
          const targetNum = prev.currentTarget;
          // Two separate trackers on purpose:
          // - rtcMultsHit is TURN-scoped (resets whenever a turn ends without the finishing
          //   double — see the reset check below) and only gates whether a double counts as the
          //   finisher: Single+Triple must land within the same 3-dart visit as the Double.
          // - rtcScoredMults is NUMBER-scoped and never resets on a missed turn (only on
          //   advancing to the next number) — it's what actually gates scoring, so a Single that
          //   already scored once for this number can't score again just because a later turn's
          //   reset wiped rtcMultsHit. Without this split, camping on a number across MULTIPLE
          //   turns re-inflates the score exactly the way a single turn used to.
          let scoreDelta = 0;
          if (baseValue === targetNum) {
            if (mul === 1 || mul === 3) {
              const turnHit = new Set(prev.rtcMultsHit ?? []);
              turnHit.add(mul);
              updated.rtcMultsHit = Array.from(turnHit);
              const scored = new Set(prev.rtcScoredMults ?? []);
              if (!scored.has(mul)) {
                scoreDelta = points;
                scored.add(mul);
                updated.rtcScoredMults = Array.from(scored);
                updated.hits = prev.hits + 1;
              }
            } else if (mul === 2) {
              const turnHit = new Set(prev.rtcMultsHit ?? []);
              if (turnHit.has(1) && turnHit.has(3)) {
                // Finishing double after both Single and Triple landed THIS turn — advance right
                // away, same immediate-advance-on-hit style as Around the Clock, not tied to a
                // 3-dart turn boundary.
                scoreDelta = points;
                updated.hits = prev.hits + 1;
                updated.rtcMultsHit = [];
                updated.rtcScoredMults = [];
                const nextIdx = prev.targetIndex + 1;
                if (nextIdx >= prev.targetList.length) {
                  updated.finished = true;
                  updated.rtcWin = true;
                } else {
                  updated.targetIndex = nextIdx;
                  updated.currentTarget = prev.targetList[nextIdx];
                }
              }
              // Double hit before Single+Triple are both done this turn doesn't count as the
              // finisher — and doesn't score either.
            }
          }
          updated.rtcScore = (prev.rtcScore ?? 0) + scoreDelta;
          updated.roundScores = [...(prev.roundScores || []), scoreDelta];
          // As soon as finishing this number within the current turn becomes mathematically
          // impossible — not enough darts left in this turn for whatever's still missing among
          // Single/Triple/the finishing Double — reset right away instead of waiting for the 3rd
          // dart. A 1st-dart miss already needs all 3 remaining darts it doesn't have; a miss
          // right after a Single already needs 2 (Triple + Double) with only 1 dart left, etc.
          // Only rtcMultsHit (this turn's progress) resets here — rtcScoredMults (what's already
          // been paid out for this number) is untouched, so retrying next turn can't double-score.
          if (!updated.finished && updated.targetIndex === prev.targetIndex) {
            const turnHit = updated.rtcMultsHit ?? [];
            const stillNeeded = (turnHit.includes(1) ? 0 : 1) + (turnHit.includes(3) ? 0 : 1) + 1; // +1 for the finishing double itself
            const dartsLeftThisTurn = 3 - newDartsThisRound;
            if (stillNeeded > dartsLeftThisTurn) {
              updated.rtcMultsHit = [];
              updated.rtcMissedAt = (prev.rtcMissedAt ?? 0) + 1;
            }
          }
          break;
        }

        case "halve-it": {
          const round = HALVE_IT_ROUNDS[prev.targetIndex] ?? HALVE_IT_ROUNDS[0];
          const matches = round.kind === "number" ? baseValue === round.number
            : round.kind === "anyDouble" ? mul === 2 && baseValue !== 0
            : round.kind === "anyTriple" ? mul === 3 && baseValue !== 0
            : baseValue === 25; // bull
          if (matches) {
            updated.hiRoundPoints = (prev.hiRoundPoints ?? 0) + points;
            updated.hits = prev.hits + 1;
          }
          updated.roundScores = [...(prev.roundScores || []), matches ? points : 0];
          break;
        }

        case "bobs-27": {
          const roundNumber = prev.targetIndex + 1;
          const isDoubleHit = baseValue === roundNumber && mul === 2;
          if (isDoubleHit) {
            updated.remaining = prev.remaining + points;
            updated.hits = prev.hits + 1;
            updated.hitsThisRound = prev.hitsThisRound + 1;
          }
          updated.roundScores = [...(prev.roundScores || []), isDoubleHit ? points : 0];
          break;
        }

        case "bull-control": {
          const players = (prev.bcPlayers || []).map((p) => ({ ...p }));
          const turn = prev.bcTurn ?? 0;
          const number = prev.bcNumber ?? 20;
          if (baseValue === 25) {
            // Bull steals the scoring licence
            updated.bcScorer = turn;
            updated.hits++;
          } else if (baseValue === number && (prev.bcScorer ?? -1) === turn) {
            const rest = players[turn].remaining - points;
            if (rest > 0) {
              players[turn].remaining = rest;
              updated.hits++;
            } else if (rest === 0) {
              players[turn].remaining = 0;
              updated.hits++;
              updated.finished = true;
              updated.bcWinner = players[turn].name;
            }
            // bust (rest < 0) → dart simply does not count
          }
          updated.bcPlayers = players;
          updated.roundScores = [...(prev.roundScores || []), points];
          break;
        }
      }

      // End of round handling
      if (newDartsThisRound >= 3 && !["pressure-training", "random-finish", "121-challenge", "legendary-finishes"].includes(selectedDrill.id)) {
        updated.dartsThisRound = 0;
        updated.roundsPlayed = (prev.roundsPlayed ?? 0) + 1;

        // Bull Control: hand over to the next player
        if (selectedDrill.id === "bull-control" && !updated.finished) {
          const count = (updated.bcPlayers || []).length || 1;
          updated.bcTurn = ((prev.bcTurn ?? 0) + 1) % count;
          updated.hitsThisRound = 0;
        }

        // Big Single Lock: evaluate hits this round
        if (selectedDrill.id === "big-single-lock") {
          const hitsRound = updated.hitsThisRound;
          const locked = prev.lockedIndex ?? -1;
          const len = prev.targetList.length;
          let nextIdx = prev.targetIndex;
          let nextLocked = locked;
          if (hitsRound >= 3) {
            // Lock current, advance
            nextLocked = prev.targetIndex;
            nextIdx = Math.min(prev.targetIndex + 1, len - 1);
            if (prev.targetIndex >= len - 1) { updated.finished = true; updated.completedFully = true; }
          } else if (hitsRound === 2) {
            // Advance without locking
            nextIdx = Math.min(prev.targetIndex + 1, len - 1);
            if (prev.targetIndex >= len - 1) { updated.finished = true; updated.completedFully = true; }
          } else if (hitsRound <= 1) {
            // Fall back to last locked segment (or stay at start)
            nextIdx = locked >= 0 ? locked : 0;
          }
          updated.targetIndex = nextIdx;
          updated.currentTarget = prev.targetList[nextIdx];
          updated.lockedIndex = nextLocked;
          updated.hitsThisRound = 0;
        }

        // Shanghai: advance to the next number (1 → 20), unless already won this round
        if (selectedDrill.id === "shanghai" && !updated.finished) {
          const nextIdx = prev.targetIndex + 1;
          updated.shanghaiMultsHit = [];
          if (nextIdx >= prev.targetList.length) {
            updated.finished = true;
          } else {
            updated.targetIndex = nextIdx;
            updated.currentTarget = prev.targetList[nextIdx];
          }
        }


        // Halve It: no hit this round → halve the running score; otherwise add it. Advance
        // through the 10 fixed rounds, ending the drill after the last one.
        if (selectedDrill.id === "halve-it") {
          const roundPts = updated.hiRoundPoints ?? 0;
          updated.remaining = roundPts > 0 ? prev.remaining + roundPts : Math.floor(prev.remaining / 2);
          updated.hiRoundPoints = 0;
          const nextIdx = prev.targetIndex + 1;
          if (nextIdx >= HALVE_IT_ROUNDS.length) {
            updated.finished = true;
          } else {
            updated.targetIndex = nextIdx;
          }
        }

        // Bob's 27: no double hit this round → subtract its value; busting to 0 ends the
        // drill early, otherwise it runs through all 20 numbers.
        if (selectedDrill.id === "bobs-27") {
          const roundNumber = prev.targetIndex + 1;
          if ((updated.hitsThisRound ?? 0) === 0) {
            updated.remaining = prev.remaining - roundNumber * 2;
          }
          updated.hitsThisRound = 0;
          if (updated.remaining <= 0) {
            updated.finished = true;
          } else {
            const nextIdx = prev.targetIndex + 1;
            if (nextIdx >= BOBS_27_ROUNDS) {
              updated.finished = true;
            } else {
              updated.targetIndex = nextIdx;
            }
          }
        }

        // Random Score: draw new target
        if (selectedDrill.id === "random-score") {
          const randTarget = randomTarget(t, drillDrawRandom(prev.seed, prev.targetsDrawn ?? 0));
          updated.targetsDrawn = (prev.targetsDrawn ?? 0) + 1;
          updated.randomBase = randTarget.base;
          updated.randomMul = randTarget.mul;
          updated.randomLabel = randTarget.label;
          updated.hitsThisRound = 0;
          if ((updated.roundsPlayed ?? 0) >= (prev.maxRounds ?? 10)) {
            updated.finished = true;
          }
        }

        // Warm-up Scoring: close the visit (best round, 180s) and stop at the chosen round count.
        if (selectedDrill.id === "free-scoring") {
          const visit = updated.freeRoundPoints ?? 0;
          updated.bestRound = Math.max(prev.bestRound ?? 0, visit);
          if (visit === 180) updated.count180 = (prev.count180 ?? 0) + 1;
          updated.freeRoundPoints = 0;
        }

        // Generic round cap for endless drills
        if (
          !updated.finished &&
          prev.maxRounds &&
          (updated.roundsPlayed ?? 0) >= prev.maxRounds &&
          ["around-the-clock", "doubles-only", "big-single-lock", "shanghai-rtc", "free-scoring"].includes(selectedDrill.id)
        ) {
          updated.finished = true;
        }
      }

      return updated;
    });
  }, [selectedDrill, t]);

  /** Snapshot drillState onto the undo stack right before a mutation — mirrors Game.tsx's
   *  saveUndo(), called from each entry point (manual pad, camera round, quick-round) rather than
   *  from inside processDart itself, since processDart only ever reads `prev` via the setDrillState
   *  updater and never closes over the `drillState` variable directly (needed so a camera round's
   *  several processDart calls in one tick don't each see a stale pre-round value) — reading
   *  `drillState` here instead, once per user action, is exactly where a fresh value is available. */
  const pushUndo = useCallback(() => {
    if (!drillState || drillState.finished) return;
    setUndoStack((prev) => [...prev, JSON.parse(JSON.stringify(drillState))]);
  }, [drillState]);

  const handleDrillThrow = useCallback((base: number, mul: number) => {
    pushUndo();
    processDart(base, mul);
  }, [pushUndo, processDart]);

  const handleCameraRound = useCallback((darts: DetectedDart[]) => {
    pushUndo();
    darts.forEach((d) => processDart(d.baseValue, d.multiplier));
  }, [pushUndo, processDart]);

  /** Submit a whole 3-dart visit as one total (quick-preset grid, typed total, or voice — all of
   *  DartScoreInput's onQuickRound). Only offered for the 3 checkout-style drills (see
   *  CHECKOUT_DRILL_IDS). Deliberately NOT implemented as "split into 3 fake darts and feed them
   *  through processDart one at a time" the way Game.tsx's splitQuickRound does — that trick exists
   *  there because game_legs.throws persists individual darts for later per-dart stats, so Game.tsx
   *  needs a plausible-looking breakdown. Training never persists per-dart detail, and an arbitrary
   *  3-way split of the total can cross zero (or land on 1) at a fake intermediate dart that has
   *  nothing to do with whether the REAL total busts against the current remaining — e.g. splitting
   *  60 into 20+20+20 against a remaining of 40 would falsely check out after two synthetic darts.
   *  Resolving bust/checkout once, for the total against remaining, matches every other
   *  quick-round-shaped drill in real darts and can't produce that artifact. */
  const handleQuickRound = (total: number) => {
    // Warm-up Scoring takes a whole visit as one total too: nothing is aimed at, so a total is all
    // there is to record (same visit bookkeeping as processDart's end-of-round handling).
    if (selectedDrill?.id === "free-scoring") {
      if (!drillState || drillState.finished || !isAchievableVisitTotal(total)) return;
      pushUndo();
      setDrillState((prev) => {
        if (!prev || prev.finished) return prev;
        const roundsPlayed = (prev.roundsPlayed ?? 0) + 1;
        const darts = 3 - prev.dartsThisRound;
        return {
          ...prev,
          dartsThrown: prev.dartsThrown + darts,
          dartsThisRound: 0,
          roundsPlayed,
          totalPoints: (prev.totalPoints ?? 0) + total,
          freeRoundPoints: 0,
          bestRound: Math.max(prev.bestRound ?? 0, (prev.freeRoundPoints ?? 0) + total),
          count180: (prev.count180 ?? 0) + ((prev.freeRoundPoints ?? 0) + total === 180 ? 1 : 0),
          hits: prev.hits + (total > 0 ? 1 : 0),
          roundScores: [...(prev.roundScores || []), total],
          finished: !!prev.maxRounds && roundsPlayed >= prev.maxRounds,
        };
      });
      return;
    }
    if (!selectedDrill || !CHECKOUT_DRILL_IDS.includes(selectedDrill.id) || !isAchievableVisitTotal(total)) return;
    if (!drillState || drillState.finished) return;
    pushUndo();
    setDrillState((prev) => {
      if (!prev || prev.finished) return prev;
      const updated = { ...prev, dartsThrown: prev.dartsThrown + 3, dartsThisRound: 0 };
      const newRemaining = prev.remaining - total;
      switch (selectedDrill.id) {
        case "121-challenge": {
          if (newRemaining < 0 || newRemaining === 1) {
            updated.remaining = prev.remaining;
          } else if (newRemaining === 0) {
            updated.remaining = 0;
            updated.finished = true;
            updated.hits = prev.hits + 1;
          } else {
            updated.remaining = newRemaining;
            updated.currentTarget = newRemaining;
          }
          break;
        }
        case "pressure-training": {
          if (newRemaining === 0) {
            updated.hits = prev.hits + 1;
            const nextIdx = prev.targetIndex + 1;
            if (nextIdx >= prev.targetList.length) {
              updated.finished = true;
            } else {
              updated.targetIndex = nextIdx;
              updated.currentTarget = prev.targetList[nextIdx];
              updated.remaining = prev.targetList[nextIdx];
            }
          } else {
            updated.remaining = prev.targetList[prev.targetIndex];
          }
          break;
        }
        case "random-finish": {
          if (newRemaining === 0) {
            updated.hits = prev.hits + 1;
            const next = randomCheckout(drillDrawRandom(prev.seed, prev.targetsDrawn ?? 0));
            updated.targetsDrawn = (prev.targetsDrawn ?? 0) + 1;
            updated.remaining = next;
            updated.currentTarget = next;
            if (updated.hits >= 10) updated.finished = true;
          } else {
            const next = randomCheckout(drillDrawRandom(prev.seed, prev.targetsDrawn ?? 0));
            updated.targetsDrawn = (prev.targetsDrawn ?? 0) + 1;
            updated.remaining = next;
            updated.currentTarget = next;
          }
          break;
        }
        case "legendary-finishes": {
          if (newRemaining === 0) {
            updated.hits = prev.hits + 1;
            const nextIdx = prev.targetIndex + 1;
            if (nextIdx >= prev.targetList.length) {
              updated.finished = true;
            } else {
              updated.targetIndex = nextIdx;
              updated.currentTarget = prev.targetList[nextIdx];
              updated.remaining = prev.targetList[nextIdx];
            }
          } else {
            updated.remaining = prev.targetList[prev.targetIndex];
          }
          break;
        }
      }
      return updated;
    });
  };

  /** Combo Risk only: voluntarily lock in the current pending streak total before a miss (or the
   *  dart budget running out) can wipe it. Goes through the same undo snapshot as a real dart so
   *  a misclick can be taken back exactly like anything else. */
  const bankPoints = useCallback(() => {
    pushUndo();
    setDrillState((prev) => {
      if (!prev || prev.finished || !(prev.pendingPoints ?? 0)) return prev;
      return { ...prev, bankedPoints: (prev.bankedPoints ?? 0) + (prev.pendingPoints ?? 0), pendingPoints: 0, comboStreak: 0 };
    });
  }, [pushUndo]);

  /** Undo the last dart (or last quick-round visit) — restores the pre-mutation snapshot wholesale. */
  const undoLastDart = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setDrillState(last);
    setUndoStack((prev) => prev.slice(0, -1));
  };

  // Duel: as soon as the host starts the room, every device starts the same drill with the same settings.
  const duelRoom = duel.room;
  useEffect(() => {
    if (!duelActive || !duelRoom || drillState || duelStartedFor.current === duelRoom.id) return;
    const drill = TRAINING_DRILLS.find((d) => d.id === duelRoom.game);
    if (!drill) return;
    duelStartedFor.current = duelRoom.id;
    const config = (duelRoom.config as { drillConfig?: DrillConfig }).drillConfig ?? {};
    setDrillConfig(config);
    setSelectedDrill(drill);
    startDrill(drill, config, duelSeedOf(duelRoom.config));
    // startDrill is a plain function of this component; the room id guard above makes this run once per room
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duelActive, duelRoom, drillState]);

  // Duel: report this device's progress (a moment after the last dart) and, once done, the final result; the
  // final report is repeated every few seconds until the room confirms it, in case a request got lost.
  useEffect(() => {
    if (!duelId || !duelActive || !drillState || !selectedDrill) return;
    const candidate = drillState.finished ? computeRecordCandidate(selectedDrill.id, drillState, t) : null;
    const data = { darts: drillState.dartsThrown, hits: drillState.hits, value: candidate?.value ?? null, higherIsBetter: candidate?.higherIsBetter ?? false, label: candidate?.label ?? "" };
    const send = () => { void submitRoomProgress(duelId, data, drillState.finished).catch(() => undefined); };
    const timer = window.setTimeout(send, drillState.finished ? 0 : 400);
    const repeat = drillState.finished ? window.setInterval(send, 5000) : undefined;
    return () => { window.clearTimeout(timer); if (repeat) window.clearInterval(repeat); };
  }, [duelId, duelActive, drillState, selectedDrill, t]);

  const exitDrill = () => {
    dartInput.setMethod("manual");
    if (duelId) navigate("/training", { replace: true });
    setDrillState(null);
    setSelectedDrill(null);
    setUndoStack([]);
    // Otherwise a later drill quick-started from CoachingPlan (which skips the pre-start config
    // screen entirely) silently inherits whatever config an unrelated earlier drill left behind —
    // e.g. a round cap the player never set for the drill they're actually about to play.
    setDrillConfig({});
  };

  const restartDrill = () => {
    if (selectedDrill) startDrill(selectedDrill);
  };

  // Duel room without a running drill: lobby, closed room or the final table.
  if (duelId && !drillState) {
    return <TrainingDuelRoomScreen room={duel} userId={user?.id} onLeave={() => navigate("/training", { replace: true })} />;
  }

  // ─── ACTIVE DRILL VIEW ────────────────────────────
  if (selectedDrill && drillState) {
    const isCheckoutDrill = CHECKOUT_DRILL_IDS.includes(selectedDrill.id);
    // The full-screen camera covers the target card below, so the current target rides along on the camera's own header.
    const multLetter = drillState.targetMul === 3 ? "T" : drillState.targetMul === 2 ? "D" : "S";
    const cameraTarget: { main: string; sub?: string } | null = (() => {
      const id = selectedDrill.id;
      const step = drillState.targetList.length > 0 ? `${drillState.targetIndex + 1} / ${drillState.targetList.length}` : undefined;
      if (id === "around-the-clock" || id === "ghost-race") return { main: `${t("training.hitThe")} ${drillState.currentTarget}`, sub: step };
      if (id === "doubles-only") return { main: `${t("training.hitDouble")} D${drillState.currentTarget}`, sub: step };
      if (isCheckoutDrill) return { main: `${t("training.checkoutLabel")} ${drillState.remaining}`, sub: id === "pressure-training" ? step : id === "random-finish" ? `${drillState.hits} / 10` : undefined };
      if (id === "combo-risk" || id === "target-grind" || id === "sudden-death") {
        const lives = id === "sudden-death" ? `${t("training.livesLabel")}: ${drillState.livesRemaining ?? 0}` : undefined;
        const bank = id === "combo-risk" ? `${drillState.pendingPoints ?? 0} → ${drillState.bankedPoints ?? 0}` : id === "target-grind" ? `${t("training.hitsLabel")}: ${drillState.hits}` : undefined;
        return { main: `${t("game.target")} ${multLetter}${drillState.targetBase ?? 20}`, sub: lives ?? bank };
      }
      if (id === "big-single-lock") return { main: `S${drillState.currentTarget}`, sub: `${drillState.hitsThisRound}/3` };
      if (id === "free-scoring") return { main: `${drillState.totalPoints ?? 0}`, sub: `${t("tournament.roundLabel")} ${(drillState.roundsPlayed ?? 0) + 1}${drillState.maxRounds ? ` / ${drillState.maxRounds}` : ""}` };
      if (id === "random-score") return { main: drillState.randomLabel ?? "", sub: `${(drillState.roundsPlayed ?? 0) + 1} / ${drillState.maxRounds ?? 10}` };
      if (id === "shanghai" || id === "shanghai-rtc") return { main: `${t("game.target")} ${drillState.currentTarget}`, sub: step };
      return drillState.currentTarget > 0 ? { main: `${t("game.target")} ${drillState.currentTarget}`, sub: step } : null;
    })();
    const cameraTargetBar = cameraTarget ? (
      <div className="flex shrink-0 items-baseline justify-center gap-3 border-b border-primary/30 bg-primary/10 px-3 py-1.5" role="status" aria-live="polite">
        <span className="font-display text-2xl uppercase leading-none tracking-wide text-primary">{cameraTarget.main}</span>
        {cameraTarget.sub && <span className="text-xs text-muted-foreground">{cameraTarget.sub}</span>}
      </div>
    ) : undefined;
    const fieldLabel = (drillState.targetMul === 3 ? "T" : drillState.targetMul === 2 ? "D" : "S") + (drillState.targetBase ?? 20);
    const toggleCamera = () => {
      if (!cameraEnabled && !clubHasFeature(club?.plan_tier, "camera")) {
        toast({ title: t("plan.cameraGatedTitle"), description: t("plan.cameraGatedDesc") });
        return;
      }
      if (!cameraEnabled) dartInput.setMethod("manual");
      setCameraEnabled((v) => !v);
    };
    const toggleAutodarts = () => {
      if (!autodartsOn) setCameraEnabled(false);
      dartInput.setMethod(autodartsOn ? "manual" : "autodarts");
    };

    return (
      <div className={`container flex max-w-lg flex-col gap-2 py-2 animate-slide-up md:max-w-2xl lg:max-w-3xl ${TRAINING_SCREEN_MIN_HEIGHT}`}>
        <TrainingScreenHeader
          size="compact"
          onBack={exitDrill}
          title={selectedDrill.name}
          subtitle={cameraTarget?.sub}
          trailing={!drillState.finished && (
            <>
              {/* Undo lives up here (not under the pad) so the checkout drills' extra rows still
                  fit a phone screen without scrolling. */}
              <button
                type="button"
                onClick={undoLastDart}
                disabled={undoStack.length === 0}
                aria-label={t("training.undo")}
                title={t("training.undo")}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors disabled:opacity-40"
              >
                <Undo2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={toggleCamera}
                aria-pressed={cameraEnabled}
                className={`flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-[13px] font-semibold transition-colors ${
                  cameraEnabled ? "border-primary bg-primary/15 text-primary" : "border-border bg-card text-foreground"
                }`}
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                {cameraEnabled ? t("training.cameraOff") : t("training.cameraScoring")}
              </button>
              {dartInput.autodartsOffered && (
                <button
                  type="button"
                  onClick={toggleAutodarts}
                  aria-pressed={autodartsOn}
                  className={`flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3 text-[13px] font-semibold transition-colors ${
                    autodartsOn ? "border-primary bg-primary/15 text-primary" : "border-border bg-card text-foreground"
                  }`}
                >
                  <Radio className="h-4 w-4" aria-hidden="true" />
                  Autodarts
                </button>
              )}
            </>
          )}
        />

        {duelId && <TrainingDuelStandings room={duel} myUserId={user?.id} />}

        {/* Drill finished — result screen */}
        {drillState.finished && (() => {
          const bobsBusted = selectedDrill.id === "bobs-27" && drillState.remaining <= 0;
          return (
            <>
              <section className="flex flex-col items-center gap-3 rounded-[20px] border border-border bg-card p-5 text-center animate-scale-in">
                {drillState.shanghaiWin || drillState.rtcWin ? (
                  <PartyPopper className="h-10 w-10 text-accent" aria-hidden="true" />
                ) : bobsBusted ? (
                  <RotateCcw className="h-10 w-10 text-destructive" aria-hidden="true" />
                ) : (
                  <CheckCircle className="h-10 w-10 text-secondary" aria-hidden="true" />
                )}
                <h2 className="font-display text-[28px] font-bold leading-tight">
                  {drillState.shanghaiWin ? t("training.shanghaiWin") : drillState.rtcWin ? t("training.roundTheClockWin") : bobsBusted ? t("training.accountEmpty") : selectedDrill.id === "sudden-death" ? t("training.suddenDeathOver") : t("training.doneGeneric")}
                </h2>
                {brokeRecord ? (
                  <p className="flex items-center justify-center gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-sm font-semibold text-accent">
                    <Trophy className="h-4 w-4" aria-hidden="true" /> {t("training.newPersonalRecord")}
                  </p>
                ) : currentRecord ? (
                  <p className="text-[13px] text-muted-foreground">
                    {t("training.recordLabel")} <span className="font-semibold text-foreground tabular-nums">{currentRecord.value}</span> · {currentRecord.label}
                  </p>
                ) : null}
                {/* Practice streak (see recordPracticeDay's own doc comment) — 2+ only, same "a lone
                    day isn't a streak yet" reasoning as Game.tsx's legStreak momentum badge. */}
                {streak && streak.current >= 2 && (
                  <p className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-accent">
                    <Flame className="h-4 w-4" aria-hidden="true" /> {streak.current} {t("training.daysInARow")}
                  </p>
                )}
              </section>

              <div className="grid grid-cols-2 gap-2.5">
                {selectedDrill.id === "shanghai" ? (
                  <DrillStatTile
                    className="col-span-2"
                    value={drillState.shanghaiScore ?? 0}
                    label={drillState.shanghaiWin ? `${t("training.shanghaiOnNumberRound")} ${drillState.currentTarget}, ${t("tournament.roundLabel")} ${drillState.targetIndex + 1}!` : t("training.scoreAfter20Rounds")}
                  />
                ) : selectedDrill.id === "shanghai-rtc" ? (
                  <DrillStatTile
                    className="col-span-2"
                    value={drillState.rtcWin ? t("training.number20") : drillState.currentTarget}
                    label={drillState.rtcWin
                      ? `${t("training.allNumbersDone")} ${drillState.rtcScore ?? 0}`
                      : `${t("training.roundLimitReachedAtNumber")} ${drillState.currentTarget} · ${t("training.scoreLabel")} ${drillState.rtcScore ?? 0}`}
                  />
                ) : selectedDrill.id === "free-scoring" ? (
                  <>
                    <DrillStatTile value={drillState.totalPoints ?? 0} label={t("training.freeTotalPoints")} />
                    <DrillStatTile
                      value={drillState.dartsThrown > 0 ? (((drillState.totalPoints ?? 0) / drillState.dartsThrown) * 3).toFixed(1) : "–"}
                      label={t("training.avg3Dart")}
                    />
                    <DrillStatTile value={drillState.bestRound ?? 0} label={t("training.freeBestRound")} />
                    <DrillStatTile value={drillState.count180 ?? 0} label="180" />
                  </>
                ) : selectedDrill.id === "halve-it" ? (
                  <DrillStatTile className="col-span-2" value={drillState.remaining} label={t("training.finalScoreAfter10Rounds")} />
                ) : selectedDrill.id === "bobs-27" ? (
                  <DrillStatTile
                    className="col-span-2"
                    value={Math.max(0, drillState.remaining)}
                    label={bobsBusted ? `${t("training.bustInRound")} ${drillState.targetIndex + 1}` : t("training.finalScoreAfter20Rounds")}
                  />
                ) : selectedDrill.id === "bull-control" ? (
                  <DrillStatTile className="col-span-2" value={drillState.bcWinner ?? "—"} valueClassName="truncate text-secondary" label={t("training.winner")}>
                    <div className="mt-2 space-y-1">
                      {(drillState.bcPlayers ?? []).map((p) => (
                        <div key={p.name} className="flex items-center justify-between text-[13px]">
                          <span className={`truncate ${p.name === drillState.bcWinner ? "font-semibold text-secondary" : ""}`}>{p.name}</span>
                          <span className="font-display text-lg font-bold tabular-nums">{p.remaining}</span>
                        </div>
                      ))}
                    </div>
                  </DrillStatTile>
                ) : selectedDrill.id === "combo-risk" ? (
                  <DrillStatTile
                    className="col-span-2"
                    value={drillState.bankedPoints ?? 0}
                    valueClassName="text-secondary"
                    label={`${t("training.finalBankedLabel")}${(drillState.pendingPoints ?? 0) > 0 ? ` · ${t("training.lostUnbankedLabel")} ${drillState.pendingPoints}` : ""}`}
                  />
                ) : (
                  <>
                    <DrillStatTile value={drillState.dartsThrown} label={t("training.dartsThrownLabel")} />
                    <DrillStatTile value={drillState.hits} label={t("training.hitsLabel")} />
                  </>
                )}
                {selectedDrill.id === "target-grind" && (
                  <>
                    <DrillStatTile
                      value={`${drillState.dartsThrown > 0 ? Math.round((drillState.hits / drillState.dartsThrown) * 100) : 0}%`}
                      label={t("stats.hitRate")}
                    />
                    <DrillStatTile
                      value={drillState.roundScores.length > 0
                        ? Math.round((drillState.roundScores.reduce((a, b) => a + b, 0) / drillState.roundScores.length) * 3)
                        : 0}
                      label={t("training.avg3Dart")}
                    />
                  </>
                )}
                {selectedDrill.id === "sudden-death" && (
                  <DrillStatTile className="col-span-2" value={fieldLabel} label={`${t("training.livesLabel")}: ${drillState.startingLives ?? 3}`} />
                )}
              </div>

              <div className="mt-auto grid grid-cols-2 gap-2.5 pt-2">
                <TrainingActionButton size="lg" onClick={restartDrill}>
                  <RotateCcw aria-hidden="true" /> {t("training.again")}
                </TrainingActionButton>
                <TrainingActionButton variant="primary" size="lg" onClick={exitDrill}>
                  {t("training.finish")}
                </TrainingActionButton>
              </div>
            </>
          );
        })()}

        {!drillState.finished && (
          <>
            {/* Drill status (sticky so it stays visible if a short phone has to scroll) */}
            <div className="sticky top-0 z-30 bg-background">
            <div className="rounded-[20px] border border-border bg-card px-4 py-2.5 text-center">
              {/* Target display */}
              {(selectedDrill.id === "around-the-clock" || selectedDrill.id === "ghost-race") && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>{t("training.hitThe")}</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{drillState.currentTarget}</p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">{drillState.targetIndex + 1} / {drillState.targetList.length}</p>
                  {selectedDrill.id === "ghost-race" && (() => {
                    // Live pace vs. the player's own personal-best run — approximated from
                    // currentRecord.value (total darts the record run took) scaled by how far
                    // through the 20-number ladder this run currently is, no per-dart history
                    // needed. Positive delta = using FEWER darts than the record's pace at this
                    // point (ahead); negative = behind.
                    if (!currentRecord) {
                      return <p className="mt-1.5 text-xs text-muted-foreground">{t("training.ghostNoRecordLabel")}</p>;
                    }
                    const expectedDarts = Math.round((currentRecord.value * drillState.targetIndex) / 20);
                    const delta = expectedDarts - drillState.dartsThrown;
                    return (
                      <p className={`mt-1.5 flex items-center justify-center gap-1 text-[13px] font-semibold ${delta > 0 ? "text-secondary" : delta < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                        {delta > 0
                          ? `${delta} ${t("training.ghostAheadLabel")}`
                          : delta < 0
                          ? `${Math.abs(delta)} ${t("training.ghostBehindLabel")}`
                          : t("training.ghostEvenLabel")}
                      </p>
                    );
                  })()}
                </div>
              )}
              {selectedDrill.id === "doubles-only" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>{t("training.hitDouble")}</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>D{drillState.currentTarget}</p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">{drillState.targetIndex + 1} / {drillState.targetList.length}</p>
                </div>
              )}
              {isCheckoutDrill && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>{t("training.checkoutLabel")}</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{drillState.remaining}</p>
                  {selectedDrill.id === "pressure-training" && (
                    <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                      {t("training.checkoutLabel")} {drillState.targetIndex + 1} / {drillState.targetList.length}
                    </p>
                  )}
                  {selectedDrill.id === "random-finish" && (
                    <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                      {t("training.completedOutOf10")} {drillState.hits} / 10
                    </p>
                  )}
                  {selectedDrill.id === "legendary-finishes" && (
                    <p className="mt-1 flex items-center justify-center gap-1.5 text-xs">
                      <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        drillState.currentTarget >= 141 ? "bg-accent/15 text-accent"
                          : drillState.currentTarget >= 100 ? "bg-primary/15 text-primary"
                          : "bg-secondary/15 text-secondary"
                      }`}>
                        <Medal className="h-3 w-3" aria-hidden="true" />
                        {drillState.currentTarget >= 141 ? t("training.tierGold") : drillState.currentTarget >= 100 ? t("training.tierSilver") : t("training.tierBronze")}
                      </span>
                      <span className="text-muted-foreground tabular-nums">{t("training.legendLevelLabel")} {drillState.targetIndex + 1}/{drillState.targetList.length}</span>
                    </p>
                  )}
                </div>
              )}
              {selectedDrill.id === "combo-risk" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>{t("game.target")}</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{fieldLabel}</p>
                  <div className="mt-2 flex items-center justify-center gap-4">
                    <div>
                      <p className="font-display text-2xl font-bold tabular-nums text-muted-foreground">{drillState.pendingPoints ?? 0}</p>
                      <p className="text-[11px] text-muted-foreground">{t("training.pendingLabel")}</p>
                    </div>
                    <div className="text-muted-foreground" aria-hidden="true">→</div>
                    <div>
                      <p className="font-display text-2xl font-bold tabular-nums text-secondary">{drillState.bankedPoints ?? 0}</p>
                      <p className="text-[11px] text-muted-foreground">{t("training.bankedLabel")}</p>
                    </div>
                  </div>
                  {(drillState.comboStreak ?? 0) > 0 && (
                    <p className="mt-1.5 flex items-center justify-center gap-1 text-xs font-semibold text-secondary">
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" /> {drillState.comboStreak}x {t("training.comboLabel")}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {t("training.dartsUsedOf")} {drillState.dartsThrown} / {(drillState.maxRounds ?? 5) * 3}
                  </p>
                </div>
              )}
              {selectedDrill.id === "target-grind" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>{t("game.target")}</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{fieldLabel}</p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {t("training.hitsLabel")}: {drillState.hits} · {t("tournament.roundLabel")} {(drillState.roundsPlayed ?? 0) + 1} / {drillState.maxRounds ?? 10}
                  </p>
                </div>
              )}
              {selectedDrill.id === "sudden-death" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>{t("game.target")}</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{fieldLabel}</p>
                  <div className="mt-2 flex items-center justify-center gap-1">
                    {Array.from({ length: drillState.startingLives ?? 3 }, (_, i) => (
                      <Heart
                        key={i}
                        className={`h-5 w-5 ${i < (drillState.livesRemaining ?? 0) ? "fill-destructive text-destructive" : "text-border"}`}
                      />
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">{t("training.hitsLabel")}: {drillState.hits}</p>
                </div>
              )}
              {selectedDrill.id === "big-single-lock" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>
                    {t("training.hitSingleRoundOf3")} {drillState.hitsThisRound}/3 {t("training.hitsOf3")}
                  </p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>S{drillState.currentTarget}</p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {t("training.locked")} {drillState.lockedIndex !== undefined && drillState.lockedIndex >= 0
                      ? `S${drillState.targetList[drillState.lockedIndex]}`
                      : "—"} · {t("training.field")} {drillState.targetIndex + 1} / {drillState.targetList.length}
                    {drillState.maxRounds ? ` · ${t("tournament.roundLabel")} ${(drillState.roundsPlayed ?? 0) + 1}/${drillState.maxRounds}` : ""}
                  </p>
                </div>
              )}
              {selectedDrill.id === "random-score" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>{t("training.randomTargetLabel")}</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{drillState.randomLabel}</p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {t("tournament.roundLabel")} {(drillState.roundsPlayed ?? 0) + 1} / {drillState.maxRounds ?? 10} · {t("training.totalHitsLabel")} {drillState.hits}
                  </p>
                </div>
              )}
              {selectedDrill.id === "shanghai" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>Shanghai · {t("tournament.roundLabel")} {drillState.targetIndex + 1} / 20</p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{drillState.currentTarget}</p>
                  <div className="mt-2 flex justify-center gap-2">
                    {[1, 2, 3].map((m) => (
                      <span key={m} className={`${DRILL_PROGRESS_PILL_CLASS} ${
                        (drillState.shanghaiMultsHit ?? []).includes(m)
                          ? "border-secondary bg-secondary/15 text-secondary"
                          : "border-border text-muted-foreground"
                      }`}>
                        {m === 1 ? "S" : m === 2 ? "D" : "T"}
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{t("training.scoreLabel")} <span className="font-bold text-foreground tabular-nums">{drillState.shanghaiScore ?? 0}</span></p>
                </div>
              )}
              {selectedDrill.id === "shanghai-rtc" && (() => {
                const stDone = (drillState.rtcMultsHit ?? []).includes(1) && (drillState.rtcMultsHit ?? []).includes(3);
                return (
                  <div>
                    <p className={DRILL_TARGET_LABEL_CLASS}>
                      {t("training.numberLabel")} {drillState.targetIndex + 1} / {drillState.targetList.length}
                    </p>
                    <p className={`${DRILL_TARGET_VALUE_CLASS} transition-colors ${rtcFlash ? "!text-destructive" : ""}`}>{drillState.currentTarget}</p>
                    <div className="mt-2 flex justify-center gap-2">
                      {[1, 3].map((m) => (
                        <span key={m} className={`${DRILL_PROGRESS_PILL_CLASS} ${
                          (drillState.rtcMultsHit ?? []).includes(m)
                            ? "border-secondary bg-secondary/15 text-secondary"
                            : "border-border text-muted-foreground"
                        }`}>
                          {m === 1 ? "S" : "T"}
                        </span>
                      ))}
                      <span className={`${DRILL_PROGRESS_PILL_CLASS} ${
                        stDone ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground"
                      }`}>
                        D
                      </span>
                    </div>
                    <p className="mt-2 text-xs">
                      {rtcFlash ? (
                        <span className="font-bold text-destructive animate-scale-in">{t("training.missedTryAgain")}</span>
                      ) : stDone ? (
                        <span className="font-bold text-primary">{t("training.nowDoubleToAdvance")}</span>
                      ) : (
                        <span className="text-muted-foreground">{t("training.singleTripleAnyOrder")}</span>
                      )}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("training.scoreLabel")} <span className="font-bold text-foreground tabular-nums">{drillState.rtcScore ?? 0}</span>
                      {drillState.maxRounds ? <> · {t("tournament.roundLabel")} {(drillState.roundsPlayed ?? 0) + 1}/{drillState.maxRounds}</> : null}
                    </p>
                  </div>
                );
              })()}
              {selectedDrill.id === "halve-it" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>
                    Halve It · {t("tournament.roundLabel")} {drillState.targetIndex + 1} / {HALVE_IT_ROUNDS.length}
                  </p>
                  <p className="font-display text-5xl font-bold leading-none text-primary">
                    {t(HALVE_IT_ROUNDS[drillState.targetIndex]?.labelKey ?? "—")}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("training.scoreStandLabel")} <span className="font-bold text-foreground tabular-nums">{drillState.remaining}</span>
                    {(drillState.hiRoundPoints ?? 0) > 0 && <span className="text-secondary"> (+{drillState.hiRoundPoints})</span>}
                  </p>
                </div>
              )}
              {selectedDrill.id === "free-scoring" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>
                    {t("tournament.roundLabel")} {(drillState.roundsPlayed ?? 0) + 1}{drillState.maxRounds ? ` / ${drillState.maxRounds}` : ""}
                  </p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>{drillState.totalPoints ?? 0}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("training.avg3Dart")}{" "}
                    <span className="font-bold text-foreground tabular-nums">
                      {drillState.dartsThrown > 0 ? (((drillState.totalPoints ?? 0) / drillState.dartsThrown) * 3).toFixed(1) : "–"}
                    </span>
                    {" · "}{t("training.freeBestRound")} <span className="font-bold text-foreground tabular-nums">{drillState.bestRound ?? 0}</span>
                    {" · "}{t("training.freeThisRound")} <span className="font-bold text-foreground tabular-nums">{drillState.freeRoundPoints ?? 0}</span>
                  </p>
                  {!drillState.maxRounds && drillState.dartsThrown > 0 && (
                    <TrainingActionButton size="sm" className="mt-2" onClick={() => setDrillState((p) => (p ? { ...p, finished: true } : p))}>
                      {t("training.endWarmup")}
                    </TrainingActionButton>
                  )}
                </div>
              )}
              {selectedDrill.id === "bobs-27" && (
                <div>
                  <p className={DRILL_TARGET_LABEL_CLASS}>
                    Bob's 27 · {t("tournament.roundLabel")} {drillState.targetIndex + 1} / {BOBS_27_ROUNDS}
                  </p>
                  <p className={DRILL_TARGET_VALUE_CLASS}>D{drillState.targetIndex + 1}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("training.accountLabel")} <span className={`font-bold tabular-nums ${drillState.remaining <= 6 ? "text-destructive" : "text-foreground"}`}>{drillState.remaining}</span>
                    {" · "}{t("training.hitsThisRoundLabel")} {drillState.hitsThisRound}/3
                  </p>
                </div>
              )}
              {selectedDrill.id === "bull-control" && drillState.bcPlayers && (
                <div className="space-y-2.5">
                  <p className="text-xs text-muted-foreground">
                    {t("training.scoringNumberLabel")} <span className="font-display text-sm font-bold text-primary">{drillState.bcNumber}</span> · {t("training.licenseVia")} <span className="font-display text-sm font-bold text-foreground">BULL</span>
                  </p>
                  <p className="font-display text-3xl font-bold">
                    {(drillState.bcScorer ?? -1) === (drillState.bcTurn ?? 0)
                      ? <span className="text-secondary">{t("training.scoringActive")}</span>
                      : <span className="text-muted-foreground">{t("training.hitBullFirst")}</span>}
                  </p>
                  <div className="grid gap-1.5">
                    {drillState.bcPlayers.map((p, i) => (
                      <div key={p.name + i}
                        className={`flex items-center justify-between rounded-xl border px-3 py-1.5 text-sm transition-colors ${
                          i === (drillState.bcTurn ?? 0) ? "border-primary bg-primary/15" : "border-border bg-background text-muted-foreground"
                        }`}>
                        <span className="flex min-w-0 items-center gap-2 truncate">
                          {i === (drillState.bcScorer ?? -1) && (
                            <Target className="h-4 w-4 shrink-0 text-secondary" aria-label={t("training.scoringLicenseTitle")} />
                          )}
                          {p.name}
                        </span>
                        <span className="font-display text-xl font-bold tabular-nums">{p.remaining}</span>
                      </div>
                    ))}
                  </div>
                  {drillState.bcWinner && (
                    <p className="flex items-center justify-center gap-1.5 font-semibold text-accent">
                      <Trophy className="h-4 w-4" aria-hidden="true" /> {drillState.bcWinner} {t("training.wins")}
                    </p>
                  )}
                </div>
              )}

              <div className="mt-2.5">
                <VisitDartDots dartsThisRound={drillState.dartsThisRound} dartsThrown={drillState.dartsThrown} />
              </div>
            </div>
            </div>

            {/* Checkout suggestion for finish drills */}
            {isCheckoutDrill && drillState.remaining <= 170 && (
              <CheckoutSuggestion remaining={drillState.remaining} playerName={t("training.trainingPlayerName")} />
            )}

            {/* Live Camera (auto-scoring) — Suspense's fallback only ever shows for the brief
                one-time chunk download the first time a drill's camera is turned on, same as
                Game.tsx's identical block. */}
            {cameraEnabled && (
              <Suspense fallback={<div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>}>
                <LiveCamera
                  enabled={cameraEnabled}
                  onClose={() => setCameraEnabled(false)}
                  onRoundCommit={handleCameraRound}
                  dartsRemaining={Math.max(1, 3 - drillState.dartsThisRound)}
                  playerName={t("training.trainingPlayerName")}
                  infoBar={cameraTargetBar}
                />
              </Suspense>
            )}

            {autodartsOn && (
              <PartyInputArea
                method="autodarts"
                source={dartInput.source}
                active={!drillState.finished}
                paused={false}
                onVisit={handleCameraRound}
                onFallbackToManual={() => dartInput.setMethod("manual")}
                onShowKeypad={() => undefined}
                playerName={t("training.trainingPlayerName")}
                dartsRemaining={Math.max(1, 3 - drillState.dartsThisRound)}
                gameKey={`training-${selectedDrill.id}-${duelId ?? "local"}-${runKey}`}
              />
            )}

            {/* Entry sits at the bottom of the screen, like the manual scoreboard. */}
            <div className="mt-auto flex flex-col gap-2.5 pt-1">
              {/* Score input — quick-round/typed-total/voice only for the 3 checkout-style drills,
                  since those are the only ones where a visit TOTAL (rather than a specific segment)
                  is enough to know what happened. */}
              <DartScoreInput
                isDisabled={drillState.finished}
                onThrow={handleDrillThrow}
                onQuickRound={isCheckoutDrill || selectedDrill.id === "free-scoring" ? handleQuickRound : undefined}
                dartsThisRound={drillState.dartsThisRound}
              />

              {/* Combo Risk: voluntary cash-out, front and center since it's the whole point of the
                  drill — disabled once there's nothing at risk to protect. */}
              {selectedDrill.id === "combo-risk" && (
                <TrainingActionButton
                  variant="secondary"
                  onClick={bankPoints}
                  disabled={drillState.finished || !(drillState.pendingPoints ?? 0)}
                >
                  <PiggyBank aria-hidden="true" /> {t("training.bankButton")} ({drillState.pendingPoints ?? 0})
                </TrainingActionButton>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // ─── DRILL SELECTION (pre-start) ──────────────────
  if (selectedDrill && !drillState) {
    const supportsRoundLimit = ["around-the-clock", "doubles-only", "big-single-lock", "target-grind", "shanghai-rtc", "free-scoring"].includes(selectedDrill.id);
    const isTargetGrind = selectedDrill.id === "target-grind";
    const isSuddenDeath = selectedDrill.id === "sudden-death";
    const isBullControl = selectedDrill.id === "bull-control";
    const isShanghaiRtc = selectedDrill.id === "shanghai-rtc";
    const isComboRisk = selectedDrill.id === "combo-risk";
    const bcNames = drillConfig.bcPlayerNames ?? [`${t("stats.player")} 1`, `${t("stats.player")} 2`];
    const chosenTargetMul = drillConfig.targetMul ?? 3;
    return (
      <div className={`container flex max-w-lg flex-col gap-4 py-4 animate-slide-up md:max-w-2xl ${TRAINING_SCREEN_MIN_HEIGHT}`}>
        <TrainingScreenHeader onBack={() => { setSelectedDrill(null); setDrillConfig({}); }} title={selectedDrill.name} />

        <section className="flex gap-3 rounded-[20px] border border-border bg-card p-4">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
            <selectedDrill.icon className="h-7 w-7" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted-foreground">{t(selectedDrill.descriptionKey)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <DrillDifficultyBadge difficulty={selectedDrill.difficulty} />
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" /> ~{selectedDrill.durationMinutes} {t("training.minutesSuffix")}
              </span>
            </div>
          </div>
        </section>

        {currentRecord && (
          <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4">
            <TrainingSectionLabel>
              <span className="flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> {t("training.recordHeading")}
              </span>
            </TrainingSectionLabel>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-5xl font-bold leading-none tabular-nums">{currentRecord.value}</span>
              <span className="text-sm text-muted-foreground">{currentRecord.label}</span>
            </div>
            {/* Trend, not just the single best — the record alone can't show whether recent
                attempts are actually improving. Inverted for "fewer is better" drills (darts-to-
                finish etc.) so the line trending up always reads as "getting better", regardless
                of which direction the underlying number itself improves in. */}
            {history.length > 1 && (
              <div>
                <Sparkline values={history.map((h) => (currentRecord.higherIsBetter ? h.value : -h.value))} height={32} />
                <p className="mt-1 text-xs text-muted-foreground">{t("training.recentAttemptsLabel")} ({history.length})</p>
              </div>
            )}
          </section>
        )}

        {isBullControl && (
          <>
            <section className="flex flex-col gap-2">
              <TrainingSectionLabel>{t("training.startingPoints")}</TrainingSectionLabel>
              <div className="grid grid-cols-4 gap-2">
                {BULL_CONTROL_START_POINTS.map((n) => (
                  <TrainingOptionChip key={n} numeric selected={(drillConfig.bcStart ?? 301) === n} onSelect={() => setDrillConfig((c) => ({ ...c, bcStart: n }))}>
                    {n}
                  </TrainingOptionChip>
                ))}
              </div>
            </section>
            <section className="flex flex-col gap-2">
              <TrainingSectionLabel>{t("training.scoringNumber")}</TrainingSectionLabel>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                {BOARD_NUMBERS_DESCENDING.map((n) => (
                  <TrainingOptionChip key={n} numeric selected={(drillConfig.bcNumber ?? 20) === n} onSelect={() => setDrillConfig((c) => ({ ...c, bcNumber: n }))}>
                    {n}
                  </TrainingOptionChip>
                ))}
              </div>
            </section>
            <section className="flex flex-col gap-2">
              <TrainingSectionLabel trailing={bcNames.length}>{t("stats.player")}</TrainingSectionLabel>
              {bcNames.map((n, i) => (
                <input key={i} value={n}
                  aria-label={`${t("stats.player")} ${i + 1}`}
                  onChange={(e) => setDrillConfig((c) => ({
                    ...c,
                    bcPlayerNames: (c.bcPlayerNames ?? bcNames).map((v, idx) => idx === i ? e.target.value : v),
                  }))}
                  className="h-11 w-full rounded-xl border border-border bg-card px-3 text-[15px] focus:border-primary focus:outline-none" />
              ))}
              <div className="grid grid-cols-2 gap-2">
                <TrainingActionButton size="sm" disabled={bcNames.length >= BULL_CONTROL_MAX_PLAYERS}
                  onClick={() => setDrillConfig((c) => ({ ...c, bcPlayerNames: [...bcNames, `${t("stats.player")} ${bcNames.length + 1}`] }))}>
                  {t("training.addPlayerShort")}
                </TrainingActionButton>
                <TrainingActionButton size="sm" disabled={bcNames.length <= 2}
                  onClick={() => setDrillConfig((c) => ({ ...c, bcPlayerNames: bcNames.slice(0, -1) }))}>
                  {t("training.removePlayerShort")}
                </TrainingActionButton>
              </div>
              <p className="text-[13px] text-muted-foreground">{t("training.bullControlRules")}</p>
            </section>
          </>
        )}

        {isShanghaiRtc && (
          <section className="flex flex-col gap-2">
            <TrainingSectionLabel>{t("training.startingNumber")}</TrainingSectionLabel>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
              {BOARD_NUMBERS_ASCENDING.map((n) => (
                <TrainingOptionChip key={n} numeric selected={(drillConfig.rtcStart ?? 1) === n} onSelect={() => setDrillConfig((c) => ({ ...c, rtcStart: n }))}>
                  {n}
                </TrainingOptionChip>
              ))}
            </div>
          </section>
        )}

        {(isTargetGrind || isSuddenDeath || isComboRisk) && (
          <section className="flex flex-col gap-2">
            <TrainingSectionLabel>{t("training.chooseTargetField")}</TrainingSectionLabel>
            <div className="grid grid-cols-3 gap-2">
              {([
                [1, t("training.singleOption")],
                [2, t("training.doubleOption")],
                [3, t("training.tripleOption")],
              ] as const).map(([mul, label]) => (
                <TrainingOptionChip
                  key={mul}
                  selected={chosenTargetMul === mul}
                  onSelect={() => {
                    // There's no triple-bull ring — nothing in the app can ever register that
                    // hit (DartScoreInput's bull buttons only emit multiplier 1/2, and
                    // LiveCamera explicitly folds 25×3 back to 25×1), so a "Triple Bull"
                    // session used to run at a guaranteed, unwarned 0% hit rate.
                    setDrillConfig((c) => ({ ...c, targetMul: mul, targetBase: mul === 3 && c.targetBase === 25 ? 20 : c.targetBase }));
                  }}
                >
                  {label}
                </TrainingOptionChip>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-11">
              {TARGET_FIELD_NUMBERS
                .filter((n) => n !== 25 || chosenTargetMul !== 3)
                .map((n) => (
                  <TrainingOptionChip
                    key={n}
                    numeric
                    selected={(drillConfig.targetBase ?? 20) === n}
                    onSelect={() => setDrillConfig((c) => ({ ...c, targetBase: n }))}
                    className={n === 25 ? "px-0 text-sm" : "px-0"}
                  >
                    {n === 25 ? t("game.bull") : n}
                  </TrainingOptionChip>
                ))}
            </div>
          </section>
        )}

        {supportsRoundLimit && (
          <section className="flex flex-col gap-2">
            <TrainingSectionLabel>{t("training.roundsLabel")}</TrainingSectionLabel>
            {!isTargetGrind && <p className="-mt-1 text-[13px] text-muted-foreground">{t("training.optionalUnlimitedNote")}</p>}
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {(selectedDrill.id === "free-scoring" ? [3, 5, 10, 15, 20, 30, 50] : [5, 10, 15, 20, 30]).map((n) => (
                <TrainingOptionChip key={n} numeric selected={drillConfig.maxRounds === n} onSelect={() => setDrillConfig((c) => ({ ...c, maxRounds: n }))}>
                  {n}
                </TrainingOptionChip>
              ))}
              {!isTargetGrind && (
                <TrainingOptionChip selected={!drillConfig.maxRounds} onSelect={() => setDrillConfig((c) => ({ ...c, maxRounds: undefined }))}>
                  {t("training.endless")}
                </TrainingOptionChip>
              )}
            </div>
          </section>
        )}

        {isSuddenDeath && (
          <section className="flex flex-col gap-2">
            <TrainingSectionLabel>{t("training.livesLabel")}</TrainingSectionLabel>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 5, 10].map((n) => (
                <TrainingOptionChip key={n} numeric selected={(drillConfig.startingLives ?? 3) === n} onSelect={() => setDrillConfig((c) => ({ ...c, startingLives: n }))}>
                  {n}
                </TrainingOptionChip>
              ))}
            </div>
          </section>
        )}

        {isComboRisk && (
          <section className="flex flex-col gap-2">
            <TrainingSectionLabel>{t("training.dartBudgetLabel")}</TrainingSectionLabel>
            <div className="grid grid-cols-4 gap-2">
              {[5, 7, 10, 15].map((n) => (
                <TrainingOptionChip key={n} selected={(drillConfig.maxRounds ?? 5) === n} onSelect={() => setDrillConfig((c) => ({ ...c, maxRounds: n }))}>
                  {n * 3} {t("training.dartsSuffix")}
                </TrainingOptionChip>
              ))}
            </div>
          </section>
        )}

        {selectedDrill.id !== "bull-control" && (
          <TrainingDuelStart drillId={selectedDrill.id} drillConfig={drillConfig as Record<string, unknown>} onOpened={(id) => navigate(`/training?room=${id}`)} />
        )}

        <div className="mt-auto pt-2">
          <TrainingActionButton variant="primary" size="lg" className="w-full" onClick={() => startDrill(selectedDrill)}>
            <Play className="fill-current" aria-hidden="true" /> {t("training.startTraining")}
          </TrainingActionButton>
        </div>
      </div>
    );
  }

  // ─── DRILL LIST VIEW ──────────────────────────────
  return (
    <div className="container flex flex-col gap-4 py-5 animate-slide-up">
      <header className="flex items-center gap-3">
        <h1 className="min-w-0 flex-1 truncate font-display text-[28px] font-bold leading-tight">{t("training.pageTitle")}</h1>
        {streak && streak.current >= 2 && (
          <span
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-3 font-display text-lg font-bold tabular-nums text-accent"
            title={`${streak.current} ${t("training.daysInARow")}`}
            aria-label={`${streak.current} ${t("training.daysInARow")}`}
          >
            <Flame className="h-4 w-4" aria-hidden="true" /> {streak.current}
          </span>
        )}
      </header>

      {/* Personal coaching plan first — it's the "what should I train today" answer, the
          drill catalog below is for browsing. */}
      <CoachingPlan
        onStartDrill={(drillId) => {
          const drill = TRAINING_DRILLS.find((d) => d.id === drillId);
          if (drill) {
            setSelectedDrill(drill);
            startDrill(drill);
          }
        }}
      />

      <TrainingDuelOpenRooms onOpen={(id) => navigate(`/training?room=${id}`)} />

      <section className="flex flex-col gap-2.5">
        <TrainingSectionLabel trailing={filteredDrills.length}>{t("training.drillsHeading")}</TrainingSectionLabel>
        <div role="group" aria-label={t("training.drillsHeading")} className="flex gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <TrainingOptionChip
              key={cat.key}
              selected={filterCategory === cat.key}
              onSelect={() => setFilterCategory(cat.key)}
              className="shrink-0 whitespace-nowrap px-4"
            >
              {cat.label}
            </TrainingOptionChip>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {filteredDrills.map((drill) => (
            <DrillListCard key={drill.id} drill={drill} onSelect={() => setSelectedDrill(drill)} />
          ))}
        </div>
      </section>
    </div>
  );
};

export default TrainingPage;
