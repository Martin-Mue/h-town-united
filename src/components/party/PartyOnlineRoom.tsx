import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bot, Wifi, WifiOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DartLoaderIcon as Loader2 } from "@/components/icons/DartIcons";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import { useOnlineRoom } from "@/hooks/useOnlineRoom";
import { usePartyInput } from "@/hooks/usePartyInput";
import BattleshipPlacement from "@/components/party/BattleshipPlacement";
import PartyInputArea, { PartyInputSwitch } from "@/components/party/PartyInputArea";
import PartyInputPicker from "@/components/party/PartyInputPicker";
import OnlineRoomSeat from "@/components/party/OnlineRoomSeat";
import { INPUT_ICONS } from "@/components/party/inputIcons";
import PartyPlayScreen from "@/components/party/PartyPlayScreen";
import type { DetectedDart } from "@/components/game/LiveCamera";
import {
  ROOM_IDLE_ABORT_SECONDS, StaleRoomError, abortIdleRoom, addRoomBot, beginRoom, leaveRoom, probeRoomShot, removeRoomSeat, setRoomBotLevel, setRoomInput, setRoomSecret, startRoom,
  type OnlineRoomPlayer,
} from "@/lib/onlineRooms";
import type { BotLevel } from "@/types/game";
import { createPartyGame, passPartyTurn, turnLimit, DEFAULT_PARTY_OPTIONS, type PartyMode, type PartyOptions, type PartyState, type ShotReport } from "@/utils/partyGames";
import { BOT_NAME_KEYS } from "@/utils/botLevelNames";
import { throwPartyBotDart } from "@/utils/partyBot";
import { partySoundsEnabled, playTurnSwitchSound } from "@/utils/sounds";
import { applyPartyDartOnline, createPartySecret, onlineUndoTarget, undoStackAfterUndo, type OnlineUndoEntry, maskPartyState, partyNeedsSecrets, revealAllSeats, unmaskSeat, type PartySecret } from "@/utils/partyOnline";

/** Pause before a bot throws, so the table can follow what it does. */
const BOT_DART_DELAY_MS = 1100;
const UNDO_STEPS_KEPT = 12;

interface Dart { baseValue: number; multiplier: number }

/** The room of one online party game: lobby, getting ready (fleets, codes) and the game itself. */
const PartyOnlineRoom = ({ roomId }: { roomId: string }) => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const online = useOnlineRoom(roomId, user?.id);
  const { room, players, secrets, loading, unavailable, connectionStatus, refresh, submitState, mySeat, mySeats, iControlTurn, idleSeconds, isHost } = online;
  const input = usePartyInput(true);
  const [padOpen, setPadOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  /** Bumped after a failed bot dart so the host tries again. */
  const [botRetry, setBotRetry] = useState(0);
  const busyRef = useRef(false);
  /** What this device sent in its running turn, so it can take its own darts back (see onlineUndoTarget). */
  const undoStack = useRef<OnlineUndoEntry[]>([]);

  const mode = (room?.game ?? "clock") as PartyMode;
  const options = ((room?.config as { options?: PartyOptions } | undefined)?.options ?? DEFAULT_PARTY_OPTIONS) as PartyOptions;
  const needsSecrets = partyNeedsSecrets(mode);
  const leave = () => navigate("/party");
  const fail = useCallback((e: unknown) => {
    toast({ title: t("party.online.failed"), description: e instanceof Error ? e.message : undefined, variant: "destructive" });
  }, [toast, t]);

  // Tell the others how this device scores (the choice is the device's own and can change at any time).
  const myInputKnown = mySeat !== null ? players.find((p) => p.seat === mySeat)?.input_method : undefined;
  useEffect(() => {
    if (mySeat === null || !room || room.status === "finished" || room.status === "canceled") return;
    if (myInputKnown !== undefined && myInputKnown !== input.method) void setRoomInput(roomId, input.method).catch(() => undefined);
  }, [input.method, mySeat, myInputKnown, roomId, room]);

  // ---- Getting ready: every device lays down the secret of the seats it controls (fleets, codes) ----
  const laidDown = useRef(new Set<string>());
  const ownFleetByHand = mode === "battleship" && !options.battleship.autoFleet;
  const myHandSeat = ownFleetByHand && mySeat !== null ? mySeat : null;
  useEffect(() => {
    // Seats are renumbered when the host starts: wait until the list is the final one.
    if (!room || room.status !== "placing" || !players.every((p, i) => p.seat === i)) return;
    for (const seat of mySeats) {
      const player = players.find((p) => p.seat === seat);
      if (!player || player.ready || laidDown.current.has(`${roomId}:${seat}`)) continue;
      if (seat === myHandSeat) continue; // placed by hand below
      laidDown.current.add(`${roomId}:${seat}`);
      const secret = createPartySecret(mode, options);
      if (secret) void setRoomSecret(roomId, seat, secret).catch((e) => { laidDown.current.delete(`${roomId}:${seat}`); fail(e); });
    }
  }, [room, players, mySeats, myHandSeat, mode, options, roomId, fail]);

  // The host starts the game as soon as everybody is ready.
  const startingRef = useRef(false);
  const everybodyReady = players.length >= 2 && players.every((p) => p.ready);
  useEffect(() => {
    if (!room || room.status !== "placing" || !isHost || !everybodyReady || startingRef.current) return;
    startingRef.current = true;
    void startRoom(roomId, buildStartState(mode, options, players), 0).catch((e) => { startingRef.current = false; fail(e); });
  }, [room, isHost, everybodyReady, roomId, mode, options, players, fail]);

  const startFromLobby = async () => {
    setBusy(true);
    try {
      // The room closes for newcomers and everybody counts as ready (games without secrets) or lays down a secret;
      // the effect above then starts the game once all seats are ready.
      await beginRoom(roomId, needsSecrets);
      await refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  // ---- Playing ----
  const state = room?.state as PartyState | null | undefined;
  const fetchReport = useCallback(async (cell: string, shotsBefore: string[]): Promise<ShotReport> => (await probeRoomShot(roomId, cell, shotsBefore)) as ShotReport, [roomId]);

  /** Applies darts for the seat in turn (this device's own seat or a bot of the host) and sends the result. */
  const playDarts = useCallback(async (darts: Dart[], handOver = false) => {
    if (!room || !state || state.finished || busyRef.current) return;
    const seat = state.current;
    if (!mySeats.includes(seat)) return;
    busyRef.current = true;
    setBusy(true);
    try {
      let next: PartyState = state;
      if (handOver) {
        next = maskPartyState(passPartyTurn(unmaskSeat(state, seat, secrets[seat] as PartySecret | undefined)));
      } else {
        for (const dart of darts) {
          if (next.finished || next.current !== seat) break;
          const view = unmaskSeat(next, seat, secrets[seat] as PartySecret | undefined);
          next = maskPartyState(await applyPartyDartOnline(view, dart.baseValue, dart.multiplier, fetchReport, Math.floor(Math.random() * 2 ** 31)));
        }
      }
      if (next === state) return;
      const newVersion = await submitState(room.version, next, next.current, next.finished);
      undoStack.current = [...undoStack.current.slice(-UNDO_STEPS_KEPT), { version: newVersion, before: state }];
    } catch (e) {
      if (e instanceof StaleRoomError) { toast({ title: t("party.online.stale") }); await refresh(); }
      else fail(e);
      if (state.players[seat]?.botLevel) window.setTimeout(() => setBotRetry((n) => n + 1), 3000);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [room, state, mySeats, secrets, fetchReport, submitState, refresh, toast, t, fail]);
  const playDartsRef = useRef(playDarts);
  playDartsRef.current = playDarts;

  const passTurn = () => { void playDarts([], true); };

  const undoTarget = room && state && !busy ? onlineUndoTarget(undoStack.current, room.version, state, mySeats) : null;
  /** Takes the own last dart(s) back: a new version that carries the earlier state. */
  const undoLastDart = async () => {
    if (!room || !undoTarget || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const newVersion = await submitState(room.version, undoTarget, undoTarget.current, false);
      undoStack.current = undoStackAfterUndo(undoStack.current, newVersion);
    } catch (e) {
      if (e instanceof StaleRoomError) { toast({ title: t("party.online.stale") }); await refresh(); }
      else fail(e);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // The host's device throws for the bots.
  const botSeatLevel = state && !state.finished ? state.players[state.current].botLevel : undefined;
  const turnMark = state ? `${room?.version}-${state.current}-${state.dartsThisTurn}-${botRetry}` : "";
  useEffect(() => {
    if (!state || state.finished || !botSeatLevel || !isHost || room?.status !== "active") return;
    const timer = window.setTimeout(() => {
      const seat = state.current;
      const dart = throwPartyBotDart(unmaskSeat(state, seat, secrets[seat] as PartySecret | undefined), botSeatLevel);
      void playDartsRef.current([dart]);
    }, state.dartsThisTurn === 0 ? BOT_DART_DELAY_MS * 1.4 : BOT_DART_DELAY_MS);
    return () => window.clearTimeout(timer);
    // turnMark covers every change of the board; the closure values are read at fire time
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnMark, botSeatLevel, isHost, room?.status]);

  const shown = useMemo(() => {
    if (!state) return null;
    if (state.finished) return revealAllSeats(state, secrets as Record<number, PartySecret | undefined>);
    return mySeat !== null ? unmaskSeat(state, mySeat, secrets[mySeat] as PartySecret | undefined) : state;
  }, [state, secrets, mySeat]);

  // A short buzz and a soft sound when the turn comes round to this device (Android; iPhones have no vibration).
  const myTurnNow = !!state && !state.finished && iControlTurn && !state.players[state.current]?.botLevel;
  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (myTurnNow && !wasMyTurn.current && partySoundsEnabled()) {
      playTurnSwitchSound();
      if (typeof navigator.vibrate === "function") navigator.vibrate([60, 40, 60]);
    }
    wasMyTurn.current = myTurnNow;
  }, [myTurnNow]);

  // ---- Screens ----
  const centered = (children: React.ReactNode) => (
    <div className="container mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-3 px-4 text-center">{children}</div>
  );
  if (unavailable) return centered(<><p className="text-sm text-muted-foreground" role="status">{t("party.online.unavailable")}</p><Button onClick={leave}>{t("common.back")}</Button></>);
  if (loading || !room) {
    return room === null && !loading
      ? centered(<><p className="text-sm text-muted-foreground">{t("party.online.notFound")}</p><Button onClick={leave}>{t("common.back")}</Button></>)
      : centered(<Loader2 className="h-8 w-8 animate-spin text-primary" />);
  }
  if (room.status === "canceled") return centered(<><p className="text-sm text-muted-foreground">{t("party.online.canceled")}</p><Button onClick={leave}>{t("common.back")}</Button></>);

  const inputChips = (
    <ul className="flex flex-wrap gap-1.5" aria-label={t("party.online.inputsOfPlayers")}>
      {players.map((p) => {
        const Icon = p.bot_level ? Bot : INPUT_ICONS[p.input_method];
        return (
          <li key={p.seat} className="flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs">
            <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="max-w-[8rem] truncate">{p.name}</span>
          </li>
        );
      })}
    </ul>
  );

  if (room.status === "lobby") {
    return (
      <div className="container mx-auto max-w-xl animate-slide-up space-y-5 py-4">
        <header>
          <h1 className="font-display text-[28px] font-bold leading-tight">{t(`party.mode.${mode}`)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("party.online.lobbyHint")}</p>
        </header>
        <section className="space-y-2" aria-label={t("party.players")}>
          {Array.from({ length: room.max_seats }, (_, seat) => {
            const p = players.find((x) => x.seat === seat);
            return (
              <OnlineRoomSeat
                key={seat}
                player={p}
                canRemove={isHost && !!p && seat !== 0}
                onRemove={() => void removeRoomSeat(roomId, seat).then(refresh).catch(fail)}
                onBotLevelChange={isHost && p?.bot_level ? (level) => void setRoomBotLevel(roomId, seat, level, t(BOT_NAME_KEYS[level])).then(refresh).catch(fail) : undefined}
              />
            );
          })}
          {isHost && players.length < room.max_seats && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11 rounded-xl" onClick={() => void addRoomBot(roomId, t("game.botLv2"), "medium").then(refresh).catch(fail)}>
                <Bot className="mr-1.5 h-4 w-4" aria-hidden="true" /> {t("party.online.addBot")}
              </Button>
            </div>
          )}
        </section>
        <PartyInputPicker
          deviceOnly
          method={input.method}
          onMethodChange={input.setMethod}
          cameraAvailable={input.cameraAvailable}
          autodartsOffered={input.autodartsOffered}
          sources={input.sources}
          source={input.source}
          onSourceChange={input.setSource}
        />
        {isHost ? (
          <Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" disabled={busy || players.length < 2} onClick={() => void startFromLobby()}>
            {players.length < 2 ? t("party.online.needTwo") : t("game.startGame")}
          </Button>
        ) : (
          <p className="text-center text-sm text-muted-foreground" role="status">{t("party.online.waitForHost")}</p>
        )}
        <Button variant="ghost" className="w-full" onClick={() => void leaveRoom(roomId).finally(leave)}>{t(isHost ? "party.online.closeRoom" : "party.online.leave")}</Button>
      </div>
    );
  }

  if (room.status === "placing") {
    const mine = mySeat !== null ? players.find((p) => p.seat === mySeat) : undefined;
    if (myHandSeat !== null && mine && !mine.ready) {
      return (
        <div className="container mx-auto max-w-xl animate-slide-up space-y-4 py-4">
          <BattleshipPlacement
            ownDevice
            playerName={mine.name}
            options={options.battleship}
            onDone={(fleet) => void setRoomSecret(roomId, myHandSeat, { ships: fleet }).then(refresh).catch(fail)}
          />
        </div>
      );
    }
    return centered(
      <>
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{t("party.online.waitingReady")}</p>
        <ul className="space-y-1 text-sm">
          {players.map((p) => <li key={p.seat} className={p.ready ? "text-foreground" : "text-muted-foreground"}>{p.ready ? "✓" : "…"} {p.name}</li>)}
        </ul>
        {idleSeconds > ROOM_IDLE_ABORT_SECONDS && <Button variant="outline" onClick={() => void abortIdleRoom(roomId).then(refresh)}>{t("party.online.abortIdle")}</Button>}
      </>,
    );
  }

  if (!state || !shown) return centered(<Loader2 className="h-8 w-8 animate-spin text-primary" />);

  const turnName = state.players[state.current]?.name ?? "";
  const botTurn = !!state.players[state.current]?.botLevel;
  const turnLine = state.finished ? null
    : iControlTurn && !botTurn ? t("game.yourTurn")
    : botTurn ? t("party.online.botTurn").replace("{name}", turnName)
    : t("party.online.waitingFor").replace("{name}", turnName);
  const connectionLost = connectionStatus !== "connected";
  const myTurnReal = iControlTurn && !botTurn;

  return (
    <PartyPlayScreen
      game={shown}
      ownSeat={mySeat ?? undefined}
      locked={busy || !myTurnReal}
      onDart={(value, multiplier) => void playDarts([{ baseValue: value, multiplier }])}
      onPass={passTurn}
      onUndo={() => void undoLastDart()}
      undoDisabled={!undoTarget}
      onQuit={() => (isHost && !state.finished ? void leaveRoom(roomId).finally(leave) : leave())}
      quitConfirmText={t(isHost ? "party.online.hostQuitConfirm" : "party.online.quitConfirm")}
      headerExtra={mySeat !== null && !state.finished && (
        <PartyInputSwitch method={input.method} onChange={input.setMethod} cameraAvailable={input.cameraAvailable} autodartsOffered={input.autodartsOffered} />
      )}
      banner={(
        <div className="space-y-2">
          {turnLine && <p className={`text-center text-sm font-semibold ${myTurnReal ? "text-primary" : "text-muted-foreground"}`} aria-live="polite">{turnLine}</p>}
          {connectionLost && (
            <p className="flex items-center justify-center gap-1.5 text-xs text-destructive" role="status">
              {connectionStatus === "reconnecting" ? <Wifi className="h-3.5 w-3.5" aria-hidden="true" /> : <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />}
              {t("party.online.reconnecting")}
            </p>
          )}
          {inputChips}
          {!state.finished && !iControlTurn && idleSeconds > ROOM_IDLE_ABORT_SECONDS && mySeat !== null && (
            <Button variant="outline" size="sm" className="w-full" onClick={() => void abortIdleRoom(roomId).then(refresh)}>
              <X className="mr-1.5 h-4 w-4" aria-hidden="true" /> {t("party.online.abortIdle")}
            </Button>
          )}
        </div>
      )}
      finishedActions={<Button className="h-[52px] w-full rounded-[14px] text-base font-semibold" onClick={leave}>{t("party.online.backToParty")}</Button>}
      inputArea={mySeat !== null && (
        <PartyInputArea
          method={input.method}
          source={input.source}
          active={!state.finished}
          paused={!myTurnReal || busy}
          onVisit={(darts: DetectedDart[]) => void playDarts(darts.map((d) => ({ baseValue: d.baseValue, multiplier: d.multiplier })))}
          onFallbackToManual={() => input.setMethod("manual")}
          onShowKeypad={() => setPadOpen(true)}
          playerName={players.find((p) => p.seat === mySeat)?.name ?? ""}
          dartsRemaining={turnLimit(state) - state.dartsThisTurn}
          gameKey={`room-${roomId}`}
        />
      )}
      padOpen={padOpen}
      onPadOpenChange={setPadOpen}
    />
  );
};

/** The public start state of a room: nobody's secrets in it (see PartyState.fogged). */
function buildStartState(mode: PartyMode, options: PartyOptions, seated: OnlineRoomPlayer[]): PartyState {
  const sorted = [...seated].sort((a, b) => a.seat - b.seat);
  const names = sorted.map((p, i) => {
    const same = sorted.slice(0, i).filter((q) => q.name === p.name).length;
    return same > 0 ? `${p.name} ${same + 1}` : p.name;
  });
  return createPartyGame(mode, names, options, Math.random, { fogged: true, botLevels: sorted.map((p) => (p.bot_level ?? undefined) as BotLevel | undefined) });
}

export default PartyOnlineRoom;
