import { lazy, Suspense } from "react";
import { Camera, Keyboard, Radio } from "lucide-react";
import { DartLoaderIcon as Loader2 } from "@/components/icons/DartIcons";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useLanguage } from "@/contexts/LanguageContext";
import type { AutodartsSource } from "@/lib/autodartsClient";
import type { InputMethod } from "@/lib/onlineRooms";
import type { DetectedDart } from "@/components/game/LiveCamera";

// Loaded on demand: the camera pulls in onnxruntime-web and the vision code, Autodarts its own client.
const LiveCamera = lazy(() => import("@/components/game/LiveCamera"));
const AutodartsLiveScore = lazy(() => import("@/components/game/AutodartsLiveScore"));

/** The plain X01 lobby that carries the darts of Autodarts: a start score no party game can run down, no out rule. */
const AUTODARTS_CARRIER_SCORE = 901;

interface PartyInputAreaProps {
  method: InputMethod;
  source: AutodartsSource | null;
  /** False when the game is over. */
  active: boolean;
  /** True while the darts of this device must not count (a bot or somebody else is throwing). */
  paused: boolean;
  /** A visit (one to three darts) read by the camera or Autodarts; the screen applies them to the game. */
  onVisit: (darts: DetectedDart[]) => void;
  /** The player gave up on the automatic input (or it failed): back to the keypad. */
  onFallbackToManual: () => void;
  onShowKeypad: () => void;
  playerName: string;
  dartsRemaining: number;
  /** Changes with every new game, so every game gets its own Autodarts lobby. */
  gameKey: string;
}

/** The card of the chosen automatic input (camera or Autodarts) shown above the keypad; nothing for the keypad itself. */
const PartyInputArea = ({ method, source, active, paused, onVisit, onFallbackToManual, onShowKeypad, playerName, dartsRemaining, gameKey }: PartyInputAreaProps) => {
  if (!active || method === "manual") return null;
  const loading = <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;
  if (method === "autodarts" && source) {
    return (
      <ErrorBoundary label="Autodarts">
        <Suspense fallback={loading}>
          <AutodartsLiveScore
            enabled={active}
            paused={paused}
            onClose={onFallbackToManual}
            onRoundCommit={onVisit}
            playerName={playerName}
            onRequestManualEntry={onShowKeypad}
            source={source}
            legKey={gameKey}
            legPlayers={[source.kind === "account" ? { kind: "host", name: "DartSpot" } : { kind: "guest", name: "DartSpot" }]}
            legConfig={{ baseScore: AUTODARTS_CARRIER_SCORE, doubleOut: false }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary label="Kamera">
      <Suspense fallback={loading}>
        <LiveCamera
          enabled={active}
          paused={paused}
          onClose={onFallbackToManual}
          onRoundCommit={onVisit}
          dartsRemaining={Math.max(1, dartsRemaining)}
          playerName={playerName}
          onRequestManualEntry={onShowKeypad}
        />
      </Suspense>
    </ErrorBoundary>
  );
};

interface PartyInputSwitchProps {
  method: InputMethod;
  onChange: (method: InputMethod) => void;
  cameraAvailable: boolean;
  autodartsOffered: boolean;
}

/** Small three-way switch for the play screen: keypad, camera, Autodarts. */
export const PartyInputSwitch = ({ method, onChange, cameraAvailable, autodartsOffered }: PartyInputSwitchProps) => {
  const { t } = useLanguage();
  const items: { value: InputMethod; icon: typeof Camera; label: string; enabled: boolean }[] = [
    { value: "manual", icon: Keyboard, label: t("game.manualEntry"), enabled: true },
    { value: "camera", icon: Camera, label: t("game.liveCameraScoring"), enabled: cameraAvailable },
    { value: "autodarts", icon: Radio, label: "Autodarts", enabled: autodartsOffered },
  ];
  return (
    <div className="flex h-11 shrink-0 rounded-lg border border-border p-0.5" role="group" aria-label={t("party.online.myInput")}>
      {items.filter((item) => item.enabled).map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          aria-pressed={method === value}
          aria-label={label}
          title={label}
          className={`flex min-w-[2.75rem] items-center justify-center rounded-md px-2 transition-colors ${method === value ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
};

export default PartyInputArea;
