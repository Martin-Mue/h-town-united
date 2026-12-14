/**
 * Sound & haptic feedback utilities for dart scoring events.
 * Uses Web Audio API for zero-latency sounds.
 */

const audioCtx = typeof window !== "undefined"
  ? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
  : null;

/**
 * Browsers (iPhone Safari above all) keep the audio context muted until a tap has started it. Camera sounds are
 * triggered by the picture, not by a tap, so without this the calibration chime could stay silent for a whole session.
 * The first touch/click/key anywhere starts the context (and plays one silent sample, which iOS needs).
 */
function unlockAudioOnFirstGesture() {
  if (!audioCtx || typeof window === "undefined") return;
  const events = ["pointerdown", "touchend", "click", "keydown"] as const;
  const unlock = () => {
    try {
      if (audioCtx.state === "suspended") void audioCtx.resume();
      const buffer = audioCtx.createBuffer(1, 1, 22050);
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      source.start(0);
    } catch { /* audio is a nicety; never break the app over it */ }
    if (audioCtx.state === "running") events.forEach((e) => window.removeEventListener(e, unlock, true));
  };
  events.forEach((e) => window.addEventListener(e, unlock, true));
}
unlockAudioOnFirstGesture();

function playTone(frequency: number, duration: number, type: OscillatorType = "sine", volume = 0.15) {
  if (!audioCtx) return;
  // Resume context if suspended (autoplay policy)
  if (audioCtx.state === "suspended") audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function vibrate(pattern: number | number[]) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}

/** Standard dart throw sound */
export function playThrowSound() {
  playTone(800, 0.08, "triangle", 0.08);
}

/** Bust / invalid throw */
export function playBustSound() {
  playTone(200, 0.15, "sawtooth", 0.12);
  setTimeout(() => playTone(150, 0.2, "sawtooth", 0.1), 100);
  vibrate([100, 50, 100]);
}

/** 180! Maximum score */
export function play180Sound() {
  const notes = [523, 659, 784, 1047]; // C5, E5, G5, C6
  notes.forEach((freq, i) => {
    setTimeout(() => playTone(freq, 0.3, "sine", 0.15), i * 120);
  });
  vibrate([100, 50, 100, 50, 200]);
}

/** Checkout / leg won */
export function playCheckoutSound() {
  playTone(880, 0.15, "sine", 0.12);
  setTimeout(() => playTone(1100, 0.15, "sine", 0.12), 100);
  setTimeout(() => playTone(1320, 0.25, "sine", 0.15), 200);
  vibrate([50, 30, 50, 30, 150]);
}

/** Match won - victory fanfare */
export function playVictorySound() {
  const notes = [523, 659, 784, 1047, 1047];
  notes.forEach((freq, i) => {
    setTimeout(() => playTone(freq, i === 4 ? 0.5 : 0.2, "sine", 0.15), i * 150);
  });
  vibrate([100, 50, 100, 50, 100, 50, 300]);
}

/** Ton+ (100+ score) */
export function playTonPlusSound() {
  playTone(660, 0.12, "sine", 0.1);
  setTimeout(() => playTone(880, 0.15, "sine", 0.12), 80);
  vibrate(80);
}

/** Turn switch */
export function playTurnSwitchSound() {
  playTone(440, 0.06, "triangle", 0.05);
}

/** Single dart detected by camera (short bright ping) */
export function playDartDetectedSound(index = 0) {
  // ascending pings: 1st dart, 2nd dart, 3rd dart
  const freqs = [880, 1175, 1568];
  const f = freqs[Math.min(index, freqs.length - 1)];
  playTone(f, 0.09, "sine", 0.13);
  playTone(f * 2, 0.05, "sine", 0.06);
  vibrate(35);
}

/** Board found and calibrated — a short rising chime so the player knows it is ready without looking. */
export function playCalibrationSuccessSound() {
  [523, 659, 784].forEach((freq, i) => {
    setTimeout(() => playTone(freq, i === 2 ? 0.28 : 0.12, "sine", 0.13), i * 110);
  });
  vibrate([60, 40, 60]);
}

/** The calibration was corrected while playing (phone nudged) — a short, soft two-note "snapped back" cue. */
export function playRecalibrationSound() {
  playTone(659, 0.09, "sine", 0.09);
  setTimeout(() => playTone(880, 0.16, "sine", 0.1), 90);
  vibrate(40);
}

/** AI scan is starting */
export function playScanStartSound() {
  playTone(520, 0.07, "triangle", 0.07);
}

/** AI scan finished and round was auto-committed */
export function playRoundCommittedSound() {
  playTone(660, 0.08, "sine", 0.1);
  setTimeout(() => playTone(990, 0.12, "sine", 0.12), 70);
  vibrate([40, 30, 60]);
}

/** Walk-on intro sting — a short rising build-up into a bright announce chord. */
export function playWalkonSound() {
  [200, 220, 245, 270].forEach((freq, i) => {
    setTimeout(() => playTone(freq, 0.08, "square", 0.06), i * 90);
  });
  setTimeout(() => {
    [523, 659, 784].forEach((freq) => playTone(freq, 0.4, "sine", 0.13));
  }, 420);
  vibrate([40, 40, 40, 40, 40, 40, 150]);
}

/** Battleship: a shot into open water */
export function playShipSplashSound() {
  playTone(300, 0.12, "sine", 0.08);
  setTimeout(() => playTone(180, 0.18, "sine", 0.06), 70);
}

/** Battleship: a hit */
export function playShipHitSound() {
  playTone(120, 0.18, "sawtooth", 0.14);
  setTimeout(() => playTone(80, 0.25, "square", 0.1), 60);
  vibrate(80);
}

/** Battleship: a ship goes down */
export function playShipSunkSound() {
  playTone(140, 0.2, "sawtooth", 0.14);
  setTimeout(() => playTone(90, 0.3, "square", 0.12), 90);
  setTimeout(() => playTone(55, 0.5, "sawtooth", 0.12), 200);
  vibrate([120, 60, 160]);
}

/** Minigolf: the ball rolls on to the next field (a soft putt) */
export function playGolfPuttSound() {
  playTone(260, 0.07, "triangle", 0.1);
  setTimeout(() => playTone(520, 0.06, "sine", 0.06), 60);
  vibrate(25);
}

/** Minigolf: the ball drops into the cup */
export function playGolfCupSound() {
  [392, 523, 659].forEach((freq, i) => setTimeout(() => playTone(freq, i === 2 ? 0.3 : 0.1, "sine", 0.13), i * 90));
  vibrate([40, 30, 90]);
}

/** Minigolf: the ball flies into the water */
export function playGolfWaterSound() {
  playTone(420, 0.1, "sine", 0.09);
  setTimeout(() => playTone(250, 0.14, "sine", 0.08), 80);
  setTimeout(() => playTone(150, 0.2, "sine", 0.07), 170);
  vibrate([30, 40, 30]);
}

/** Vault Cracker: a wrong number, the dial clicks past (higher / lower) */
export function playVaultTickSound() {
  playTone(1400, 0.03, "square", 0.05);
  setTimeout(() => playTone(1100, 0.04, "square", 0.04), 55);
  vibrate(20);
}

/** Vault Cracker: a lock opens */
export function playVaultOpenSound() {
  playTone(220, 0.08, "square", 0.1);
  setTimeout(() => playTone(330, 0.08, "square", 0.1), 90);
  setTimeout(() => playTone(880, 0.35, "sine", 0.13), 190);
  vibrate([50, 40, 120]);
}

/** Whether the sound switch of the settings is on (the same one every game uses). */
export function partySoundsEnabled(): boolean {
  try { return window.localStorage.getItem("dart-sound-enabled") !== "false"; } catch { return true; }
}
