import { afterEach, describe, expect, it, vi } from "vitest";
import { hasKonradVoice, speakText } from "./speech";

const voice = (name: string, lang = "de-DE") => ({ name, lang, localService: false }) as SpeechSynthesisVoice;

const stubSpeech = (voices: SpeechSynthesisVoice[]) => {
  const spoken: SpeechSynthesisUtterance[] = [];
  vi.stubGlobal("SpeechSynthesisUtterance", class { voice: SpeechSynthesisVoice | null = null; constructor(public text: string) {} });
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: { getVoices: () => voices, cancel: () => {}, speak: (u: SpeechSynthesisUtterance) => spoken.push(u), addEventListener: () => {}, removeEventListener: () => {} },
  });
  return spoken;
};

afterEach(() => vi.unstubAllGlobals());

describe("Konrad voice", () => {
  it("is recognised under Microsoft's spelling and the German one, only for German voices", () => {
    stubSpeech([voice("Microsoft Conrad Online (Natural) - German (Germany)")]);
    expect(hasKonradVoice()).toBe(true);
    stubSpeech([voice("Microsoft Konrad Online (Natural) - German (Germany)")]);
    expect(hasKonradVoice()).toBe(true);
    stubSpeech([voice("Microsoft Conrad Online (Natural)", "en-US"), voice("Microsoft Katja Online (Natural)")]);
    expect(hasKonradVoice()).toBe(false);
  });

  it("speaks with Konrad when the browser has him, even next to a better scored female or Google voice", () => {
    const spoken = stubSpeech([voice("Microsoft Katja Online (Natural) - German (Germany)"), voice("Google Deutsch"), voice("Microsoft Conrad Online (Natural) - German (Germany)")]);
    speakText("einhundertachtzig");
    expect(spoken[0].voice?.name).toContain("Conrad");
  });
});
