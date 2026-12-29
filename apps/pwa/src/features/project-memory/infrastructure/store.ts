import type { ProjectMemoryStore } from "../application/ports.ts";

const SEEN = "ancientvoid.project-memory.seen.v1";
const OFF = "ancientvoid.project-memory.off.v1";

const readSeen = (): Record<string, string> => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SEEN) ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, string>) : {};
  } catch {
    // Nicht lesbar heißt: nichts gesehen. Die Zeile kommt dann einmal wieder.
    return {};
  }
};

/** EPIC-P132 §3.4: „zuletzt angesehen“ liegt im Gerät, nicht im Hub — wie die Merkung der Skill-Vorschläge. */
export function createProjectMemoryStore(): ProjectMemoryStore {
  return {
    seen: (project) => readSeen()[project] ?? null,
    markSeen: (project, at) => {
      try {
        localStorage.setItem(SEEN, JSON.stringify({ ...readSeen(), [project]: at }));
      } catch {
        // Speicher gesperrt oder voll: dann erscheint die Zeile wieder, mehr passiert nicht.
      }
    },
    off: () => {
      try {
        return localStorage.getItem(OFF) === "1";
      } catch {
        return false;
      }
    },
    setOff: (off) => {
      try {
        if (off) localStorage.setItem(OFF, "1");
        else localStorage.removeItem(OFF);
      } catch {
        // Ohne Speicher bleibt der Schalter nur bis zum Neuladen.
      }
    },
  };
}
