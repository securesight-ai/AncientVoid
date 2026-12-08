/** ADR-0148. A strict subset for the screenless kiosk. Words only produce intent data. */
export const KIOSK_COMMAND_PHRASES = {
  "session.create": {
    de: ["starte eine session im projekt {project}", "starte eine neue session in {project}", "öffne eine neue session im projekt {project}", "beginne eine session in {project}"],
    en: ["start a session in {project}", "start a new session in {project}", "create a session in project {project}", "open a new session in {project}"],
  },
  "session.answer": {
    de: ["antworte auf {session} mit option {option}", "wähle option {option} für {session}", "antworte in session {session} mit option {option}"],
    en: ["answer {session} with option {option}", "choose option {option} for {session}", "select option {option} for session {session}"],
  },
  "session.stop": {
    de: ["stoppe die session {session}", "beende die session {session}", "beende session {session}", "stoppe session {session}", "beende {session}"],
    en: ["stop the {session} session", "stop session {session}", "end the {session} session", "end session {session}", "terminate session {session}"],
  },
  "session.park": {
    de: ["halte die session {session} an", "pausiere session {session}", "halte session {session} an", "pausiere die session {session}"],
    en: ["park the {session} session", "pause the {session} session", "pause session {session}", "park session {session}"],
  },
  "session.archive": {
    de: ["archiviere die session {session}", "archiviere session {session}", "verschiebe session {session} ins archiv"],
    en: ["archive the {session} session", "archive session {session}", "move session {session} to the archive"],
  },
  "session.pin": {
    de: ["hefte die session {session} an", "hefte session {session} an", "pinne session {session}"],
    en: ["pin the {session} session", "pin session {session}", "pin {session} to the top"],
  },
  "sessions.summary": {
    de: ["welche sessions laufen", "welche sessions sind aktiv", "gib mir eine session-übersicht", "wie viele sessions laufen"],
    en: ["which sessions are running", "what sessions are active", "give me a session summary", "how many sessions are running"],
  },
  "approvals.pending": {
    de: ["welche freigaben sind offen", "welche freigaben warten", "gibt es offene freigaben", "zeige offene freigaben"],
    en: ["what approvals are pending", "which approvals are pending", "are there pending approvals", "show pending approvals"],
  },
  "player.play": {
    de: ["musik abspielen", "wiedergabe starten", "starte die musik"],
    en: ["play music", "resume playback", "start playback"],
  },
  "player.pause": {
    de: ["pause", "pausiere die musik", "wiedergabe pausieren", "musik pausieren"],
    en: ["pause", "pause music", "pause playback", "pause the music"],
  },
  "player.next": {
    de: ["weiter", "nächster titel", "nächstes lied"],
    en: ["next", "next track", "next song", "skip the track"],
  },
  "player.previous": {
    de: ["vorheriger titel", "vorheriges lied", "titel zurück"],
    en: ["previous track", "previous song", "go back one track"],
  },
  "player.volumeUp": {
    de: ["lauter", "mach die musik lauter", "lautstärke erhöhen"],
    en: ["louder", "turn up the volume", "increase the volume"],
  },
  "player.volumeDown": {
    de: ["leiser", "mach die musik leiser", "lautstärke senken"],
    en: ["quieter", "turn down the volume", "lower the volume"],
  },
} as const;

export type KioskLanguage = "de" | "en";
export type KioskCommandOperation = keyof typeof KIOSK_COMMAND_PHRASES;
type Slot = "session" | "project" | "option";

export interface KioskCommandIntent {
  operation: KioskCommandOperation;
  slots: Partial<Record<Slot, string>>;
}

const NON_COMMAND = /(?:["“„”«»]|\b(?:nicht|niemals|keine[nsrm]?|not|never|no)\b)/iu;
const READ = new Set<KioskCommandOperation>(["sessions.summary", "approvals.pending"]);
const TARGET = "[\\p{L}\\p{N}][\\p{L}\\p{N}\\p{M} _-]{0,79}";

function isSlot(value: string): value is Slot {
  return value === "session" || value === "project" || value === "option";
}

function compile(template: string): RegExp {
  const pattern = template.split(/\{(session|project|option)\}/u).map((part, index) => {
    if (index % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const value = part === "option" ? "[1-9][0-9]?" : TARGET;
    return `(?<${part}>${value})`;
  }).join("");
  return new RegExp(`^${pattern}$`, "iu");
}

const FORMS = Object.entries(KIOSK_COMMAND_PHRASES).map(([operation, phrases]) => ({
  operation: operation as KioskCommandOperation,
  de: phrases.de.map(compile),
  en: phrases.en.map(compile),
}));

/** Recognizes one complete phrase. Questions can read, never write. */
export function parseKioskCommand(input: string, lang: KioskLanguage): KioskCommandIntent | null {
  if (input.length > 240) return null;
  const text = input.normalize("NFC").trim().replace(/\s+/gu, " ");
  if (NON_COMMAND.test(text) || /[.!?].*[.!?]$/u.test(text)) return null;
  const question = text.endsWith("?");
  const spoken = text.replace(/[.!?]$/u, "");
  for (const form of FORMS) {
    if (question && !READ.has(form.operation)) continue;
    for (const pattern of form[lang]) {
      const match = pattern.exec(spoken);
      if (match === null) continue;
      const slots: Partial<Record<Slot, string>> = {};
      for (const [slot, value] of Object.entries(match.groups ?? {})) {
        if (isSlot(slot)) slots[slot] = value.trim();
      }
      return { operation: form.operation, slots };
    }
  }
  return null;
}
