import type { SharedPosition } from "@ancientvoid/contracts";
import type { ChatLocatorPort, ChatPlaceProblem, ChatPlaceStore } from "../application/chat-place.ts";

const KEY = "ancientvoid.chat.place";

/** Zeitpunkt mit dem Versatz dieses Geräts („2026-12-30T13:29:30+01:00“): Der Hub kennt damit auch die Uhr des Menschen. */
export function localIso(at: Date, offsetMin: number = -at.getTimezoneOffset()): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  const shifted = new Date(at.getTime() + offsetMin * 60_000).toISOString().slice(0, 19);
  return `${shifted}${offsetMin < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(offsetMin) / 60))}:${pad(Math.abs(offsetMin) % 60)}`;
}

const ASKING_MS = 60_000;
const PROBLEMS: Record<number, ChatPlaceProblem> = { 1: "denied", 2: "unavailable", 3: "timeout" };

export function createLocator(): ChatLocatorPort {
  const geo = (): Geolocation | undefined => (typeof navigator === "object" ? navigator.geolocation : undefined);
  return {
    unusable: () => (typeof window === "object" && window.isSecureContext === false ? "insecure" : geo() ? null : "unavailable"),
    // Ältere Safari-Fassungen kennen die Abfrage nicht; dann fragt erst die nächste Frage im Chat das Gerät.
    allowed: async () => (await navigator.permissions?.query({ name: "geolocation" }))?.state === "granted",
    async locate({ precise, maxAgeMs, timeoutMs }) {
      // Steht die Nachfrage des Geräts noch offen, liest gerade jemand: Dann läuft die Uhr der Messung noch nicht.
      const patience = (await this.allowed().catch(() => false)) ? timeoutMs + 1000 : ASKING_MS;
      return new Promise<SharedPosition>((resolve, reject) => {
        // Manche Geräte melden sich trotz `timeout` nie.
        const giveUp = setTimeout(() => reject("timeout" satisfies ChatPlaceProblem), patience);
        geo()!.getCurrentPosition(
          ({ coords, timestamp }) => {
            clearTimeout(giveUp);
            resolve({ lat: coords.latitude, lon: coords.longitude, accuracyM: Math.min(1_000_000, Math.max(0, coords.accuracy)), at: localIso(new Date(timestamp)) });
          },
          (error) => {
            clearTimeout(giveUp);
            reject(PROBLEMS[error.code] ?? "unavailable");
          },
          { enableHighAccuracy: precise, maximumAge: maxAgeMs, timeout: timeoutMs },
        );
      });
    },
  };
}

export function createPlaceStore(): ChatPlaceStore {
  const storage = (): Storage | null => (typeof localStorage === "object" ? localStorage : null);
  return {
    read: () => storage()?.getItem(KEY) === "on",
    write: (on) => (on ? storage()?.setItem(KEY, "on") : storage()?.removeItem(KEY)),
  };
}
