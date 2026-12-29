import { describe, expect, it } from "vitest";
import { createSpeechProbe } from "../../../src/features/stt/application/speech-path.ts";

/** Das Geräte- und Hub-Bild, das die Erkennung vor dem Draufdrücken prüft. */
const frame = (over: { verfuegbar?: boolean; aufnahme?: boolean; browser?: boolean; modus?: "auto" | "lokal" | "browser" } = {}) => ({
  engine: {
    sttStatus: async () => ({ available: over.verfuegbar === true }),
    recordingSupported: () => over.aufnahme !== false,
    speechRecognitionSupported: () => over.browser === true,
  },
  mode: { liesstModus: () => over.modus ?? "auto" },
});

describe("sprache: die Quelle vor dem Hören (domain)", () => {
  it("nimmt die Browser-Erkennung, wenn der Hub keine eigene hat", async () => {
    expect(await createSpeechProbe(frame({ verfuegbar: false, browser: true }))()).toEqual({ path: "browser" });
  });

  it("nimmt die lokale Erkennung, wenn der Hub sie hat", async () => {
    expect(await createSpeechProbe(frame({ verfuegbar: true, browser: true }))()).toEqual({ path: "lokal" });
  });

  it("sagt ohne Erfundenes ab, wenn nichts spricht — mit dem Satz des Diktats", async () => {
    const probe = await createSpeechProbe(frame({ verfuegbar: false, browser: false }))();
    expect(probe.path).toBe("kein");
    expect(typeof probe.grund).toBe("string");
    expect((probe.grund ?? "").length).toBeGreaterThan(3);
  });

  it("respektiert die Gerätewahl: lokal gewollt, aber nicht da — kein stiller Umweg in die Wolke", async () => {
    expect((await createSpeechProbe(frame({ verfuegbar: false, browser: true, modus: "lokal" }))()).path).toBe("kein");
  });
});
