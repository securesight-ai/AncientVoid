import type { ShownMemory } from "../domain/suggestions.ts";
import type { ShownStore } from "../application/ports.ts";

const KEY = "ancientvoid.skill-suggestions.v1";

/** Die Merkung liegt im Gerät: derselbe Vorschlag erscheint auf dem Handy so oft wie am PC, je einmal. */
export function createShownStore(): ShownStore {
  return {
    read: () => {
      try {
        const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
        return typeof parsed === "object" && parsed !== null ? (parsed as ShownMemory) : {};
      } catch {
        // Nicht lesbar heißt: nichts gezeigt. Die Karte kommt dann einmal wieder.
        return {};
      }
    },
    write: (memory) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(memory));
      } catch {
        // Speicher gesperrt oder voll: ohne Merkung kommt die Karte wieder, der Nutzer kann sie ablehnen.
      }
    },
  };
}
