import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedPosition } from "@ancientvoid/contracts";
import { createChatPlace, FIRST_WAIT_MS, SEND_WAIT_MS, type ChatLocatorPort, type ChatPlaceProblem } from "../../../src/features/chat/application/chat-place.ts";
import { createLocator, localIso } from "../../../src/features/chat/infrastructure/locator.ts";

const hier = (accuracyM = 14): SharedPosition => ({ lat: 51.9634, lon: 7.6257, accuracyM, at: "2026-12-30T13:29:30+01:00" });
const fehlt = (problem: ChatPlaceProblem) => async (): Promise<never> => { throw problem; };

function aufbau(locate: ChatLocatorPort["locate"] = async () => hier(), { an = false, erlaubt = true, unusable = null as ChatPlaceProblem | null } = {}) {
  let gespeichert = an;
  const messen = vi.fn(locate);
  const place = createChatPlace({ locator: { unusable: () => unusable, allowed: async () => erlaubt, locate: messen }, store: { read: () => gespeichert, write: (on) => { gespeichert = on; } }, now: () => Date.now() });
  return { place, messen, gespeichert: () => gespeichert };
}

describe("Standort am Gerät (ADR-0193)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("erklärt vor dem ersten Einschalten, statt gleich das Gerät zu fragen", async () => {
    const { place, messen, gespeichert } = aufbau();
    place.toggle();
    expect(place.state().phase).toBe("explain");
    expect(messen).not.toHaveBeenCalled();
    place.accept();
    expect(place.state().phase).toBe("locating");
    await vi.advanceTimersByTimeAsync(0);
    expect(place.state()).toEqual({ phase: "on", problem: null, accuracyM: 14 });
    expect(gespeichert()).toBe(true);
  });

  it("schickt ohne Freigabe nichts und nimmt einen alten Standort zurück", async () => {
    const { place, messen } = aufbau();
    expect(await place.forQuestion()).toBeNull();
    expect(messen).not.toHaveBeenCalled();
    place.accept();
    await vi.advanceTimersByTimeAsync(0);
    place.toggle();
    expect(place.state().phase).toBe("off");
    expect(await place.forQuestion()).toBeNull();
  });

  it("misst nach dem Neuladen von selbst, aber nicht, wenn das Gerät erst fragen müsste", async () => {
    const bekannt = aufbau(undefined, { an: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(bekannt.place.state()).toMatchObject({ phase: "on", accuracyM: 14 });
    const offen = aufbau(undefined, { an: true, erlaubt: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(offen.messen).not.toHaveBeenCalled();
    expect(await offen.place.forQuestion()).toEqual(hier());
  });

  it("nimmt einen frischen Standort sofort und misst sonst neu", async () => {
    const { place, messen } = aufbau(undefined, { an: true });
    await vi.advanceTimersByTimeAsync(0);
    await place.forQuestion();
    expect(messen).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(31_000);
    await place.forQuestion();
    expect(messen).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(31_000);
    place.warm();
    place.warm();
    expect(messen).toHaveBeenCalledTimes(3);
  });

  it("hält das Absenden höchstens kurz auf und nimmt dann den letzten brauchbaren Standort", async () => {
    let stumm = false;
    const { place } = aufbau(() => (stumm ? new Promise(() => undefined) : Promise.resolve(hier())), { an: true });
    await vi.advanceTimersByTimeAsync(0);
    stumm = true;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    const frage = place.forQuestion();
    await vi.advanceTimersByTimeAsync(SEND_WAIT_MS);
    expect(await frage).toEqual(hier());
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    const spaeter = place.forQuestion();
    await vi.advanceTimersByTimeAsync(SEND_WAIT_MS);
    expect(await spaeter).toBeUndefined();
  });

  it("wartet auf die allererste Messung länger, denn um sie geht es gerade", async () => {
    const messung = Promise.withResolvers<SharedPosition>();
    const { place } = aufbau(() => messung.promise);
    place.accept();
    const frage = place.forQuestion();
    await vi.advanceTimersByTimeAsync(SEND_WAIT_MS + 1000);
    messung.resolve(hier());
    expect(await frage).toEqual(hier());
    const nie = aufbau(() => new Promise(() => undefined)).place;
    nie.accept();
    const ohne = nie.forQuestion();
    await vi.advanceTimersByTimeAsync(FIRST_WAIT_MS);
    expect(await ohne).toBeUndefined();
  });

  it("fragt ohne Satellit nach dem ungefähren Standort", async () => {
    const { place, messen } = aufbau(async ({ precise }) => { if (precise) throw "timeout"; return hier(900); });
    place.accept();
    await vi.advanceTimersByTimeAsync(0);
    expect(place.state()).toMatchObject({ phase: "on", accuracyM: 900 });
    expect(messen.mock.calls.map(([how]) => how.precise)).toEqual([true, false]);
  });

  it.each([["unavailable"], ["timeout"]] as const)("nennt den Grund (%s), schickt die Frage trotzdem und versucht es auf Wunsch neu", async (problem) => {
    let geht = false;
    const { place } = aufbau(async () => { if (geht) return hier(); throw problem; });
    place.accept();
    await vi.advanceTimersByTimeAsync(0);
    expect(place.state()).toMatchObject({ phase: "problem", problem });
    expect(await place.forQuestion()).toBeUndefined();
    geht = true;
    place.toggle();
    await vi.advanceTimersByTimeAsync(0);
    expect(place.state().phase).toBe("on");
  });

  it("fragt nach einer Ablehnung nicht bei jeder Frage neu und lässt sich ganz ausschalten", async () => {
    const { place, messen, gespeichert } = aufbau(fehlt("denied"));
    place.accept();
    await vi.advanceTimersByTimeAsync(0);
    expect(place.state()).toMatchObject({ phase: "problem", problem: "denied" });
    place.warm();
    expect(await place.forQuestion()).toBeUndefined();
    expect(messen).toHaveBeenCalledTimes(1);
    place.dismiss();
    expect(place.state().phase).toBe("off");
    expect(gespeichert()).toBe(false);
  });

  it("sagt auf einer unsicheren Adresse, woran es liegt", async () => {
    const { place, messen } = aufbau(undefined, { unusable: "insecure" });
    place.accept();
    await vi.advanceTimersByTimeAsync(0);
    expect(place.state()).toMatchObject({ phase: "problem", problem: "insecure" });
    expect(messen).not.toHaveBeenCalled();
  });

  it("wer während der Messung ausschaltet, teilt nichts mehr", async () => {
    const messung = Promise.withResolvers<SharedPosition>();
    const { place } = aufbau(() => messung.promise);
    place.accept();
    const frage = place.forQuestion();
    place.dismiss();
    messung.resolve(hier());
    await vi.advanceTimersByTimeAsync(0);
    expect(await frage).toBeNull();
    expect(place.state().phase).toBe("off");
  });
});

describe("Messung über den Browser", () => {
  afterEach(() => vi.unstubAllGlobals());
  const geraet = (antwort: (ok: PositionCallback, nein: PositionErrorCallback) => void) => {
    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: antwort }, permissions: { query: async () => ({ state: "granted" }) } });
  };
  const wie = { precise: true, maxAgeMs: 0, timeoutMs: 1000 };

  it("übersetzt Ergebnis und Fehler", async () => {
    geraet((ok) => ok({ coords: { latitude: 51.5, longitude: 7.5, accuracy: 23.4 } } as GeolocationPosition));
    expect(await createLocator().locate(wie)).toMatchObject({ lat: 51.5, lon: 7.5, accuracyM: 23.4, at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/) });
    geraet((_ok, nein) => nein({ code: 1 } as GeolocationPositionError));
    await expect(createLocator().locate(wie)).rejects.toBe("denied");
  });

  it("nennt Zeit und Versatz des Geräts", () => {
    const at = new Date("2026-12-30T12:29:30Z");
    expect(localIso(at, 60)).toBe("2026-12-30T13:29:30+01:00");
    expect(localIso(at, -210)).toBe("2026-12-30T08:59:30-03:30");
    vi.stubGlobal("window", { isSecureContext: false });
    expect(createLocator().unusable()).toBe("insecure");
  });
});
