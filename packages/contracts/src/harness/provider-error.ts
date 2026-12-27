import type { EmittedEvent } from "../sessions/event.ts";

/**
 * ADR-0015: provider failures in words a user can act on. Pure text
 * matching over what the CLI printed — no guessing beyond it: an opaque
 * error stays "server"/"unknown" and says so.
 */
export type ProviderErrorCategory = "quota" | "rate_limit" | "auth" | "network" | "server" | "context" | "unknown";

export interface ProviderErrorInfo {
  category: ProviderErrorCategory;
  title: string;
  detail: string;
  /** Reset moment as the provider wrote it (its own time zone). */
  resetAt?: string;
  /** Quota window as the provider named it, e.g. "5 h". */
  window?: string;
}

const RESET_STAMP = "([0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}(?::[0-9]{2})?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)";
const RESET_RE = new RegExp("reset at " + RESET_STAMP, "i");
const CYCLE_RE = /ends on ([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{4})/i;
const LOCAL_QUOTA_RE = /已达到\s*(\d+)\s*小时的使用上限/;
const LOCAL_RESET_RE = new RegExp("限额将在\\s*" + RESET_STAMP + "\\s*重置", "i");
const RESET_OFFSET = /(?:Z|[+-][0-9]{2}:?[0-9]{2})$/i;
/** z.ais englische Kontingentmeldung — dieselbe Meldung wie die chinesische, also ebenfalls Pekinger Zeit. */
const ZAI_ENGLISH_QUOTA_RE = /usage limit reached for \d+ hours?\. your limit will reset at/i;

/** Epoch for an unambiguous reset, including older journal entries with the original z.ai message. */
export function providerQuotaResetTime(raw: string): number | null {
  const localized = LOCAL_RESET_RE.exec(raw)?.[1];
  const stamp = localized ?? RESET_RE.exec(raw)?.[1];
  if (!stamp) return null;
  const explicitOffset = RESET_OFFSET.test(stamp);
  if (!explicitOffset && !localized && !/\b1308\b/.test(raw) && !ZAI_ENGLISH_QUOTA_RE.test(raw)) return null;
  // z.ai nennt die Zeit in Pekinger Zeit: die chinesische Meldung, der Code 1308 und der englische Wortlaut.
  const epoch = Date.parse(stamp.replace(" ", "T") + (explicitOffset ? "" : "+08:00"));
  return Number.isFinite(epoch) ? epoch : null;
}

/** Die Zone, in der der Hub rechnet (IANA); Tests geben sie vor. */
function hubTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** Ortszeit des Hubs mit Zonenkürzel, z. B. „10.12.2026, 23:04:18 MEZ“. */
function hubTime(epoch: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("de-DE", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).formatToParts(epoch);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")}.${part("month")}.${part("year")}, ${part("hour")}:${part("minute")}:${part("second")} ${part("timeZoneName")}`;
}

/** Die Zone, die der Provider meinte: ein Offset aus der Meldung, sonst Pekinger Zeit. */
function providerZone(stamp: string): string {
  const offset = stamp.match(RESET_OFFSET)?.[0];
  if (!offset) return "UTC+8";
  if (/^z$/i.test(offset)) return "UTC";
  const [, sign, hours, minutes] = /^([+-])([0-9]{2}):?([0-9]{2})$/.exec(offset)!;
  return `UTC${sign}${Number(hours)}${Number(minutes) ? `:${minutes}` : ""}`;
}

function quotaInfo(text: string, refNote: string, timeZone: string, window?: string): ProviderErrorInfo {
  const stamp = LOCAL_RESET_RE.exec(text)?.[1] ?? RESET_RE.exec(text)?.[1];
  const cycle = CYCLE_RE.exec(text)?.[1];
  const resetAt = stamp ?? cycle;
  const epoch = stamp ? providerQuotaResetTime(text) : null;
  const named = /usage limit for ([A-Za-z0-9._-]+)/i.exec(text)?.[1]?.replace(/[._-]+$/, "");
  const label = window ?? named;
  let frei: string;
  if (!resetAt) frei = "Der Provider nennt keine Freigabezeit.";
  // BUG-0375: Die Uhrzeit des Providers nützt am Handy nichts — es zählt, wann es beim Hub so weit ist.
  else if (stamp && epoch !== null) frei = `Der Provider ist wieder frei am ${hubTime(epoch, timeZone)} (Hub-Zeit; der Provider nannte ${stamp} ${providerZone(stamp)}).`;
  else if (cycle) frei = `Der Provider ist wieder frei ab ${cycle} (Provider-Zeit).`;
  else frei = `Der Provider ist wieder frei ab ${stamp} (in der Zeitzone des Providers — der Hub kennt sie nicht und rechnet nicht um).`;
  return {
    category: "quota",
    title: `Kontingent erschöpft${label ? ` (${label})` : ""}`,
    detail: `${frei} Danach mit „Weiter“ fortsetzen oder die Arbeit an eine andere Session übergeben.${refNote}`,
    ...(resetAt ? { resetAt } : {}),
    ...(window ? { window } : {}),
  };
}

/**
 * Kontextüberlauf (BUG-0265): das Modell fasst weniger Tokens, als die
 * Sitzung gesammelt hat. Kein Anmeldeproblem, und „Weiter“ ändert nichts
 * daran — deshalb steht diese Kategorie vor quota/auth und nennt die Zahlen.
 */
const CONTEXT_RE = /exceeds the context window|context_length_exceeded|context length is|maximum context|prompt is too long|input is too long|zu (?:viele|langer) (?:tokens?|eingabe)|kontext (?:ist|reicht)/i;

function contextInfo(text: string, refNote: string): ProviderErrorInfo {
  // Fuehrender HTTP-Status („400: …“) ist keine Tokenzahl — ohne ihn bleiben Gebraucht und Grenze uebrig.
  // Führender HTTP-Status („400: …“) ist keine Tokenzahl — ohne ihn bleiben Gebraucht und Grenze übrig.
  const numbers = text.replace(/^[0-9]{3}\s*:?\s*/, "").match(/[0-9]{3,}/g) ?? [];
  const [gebraucht = "", grenze = ""] = numbers;
  const masse = gebraucht && grenze ? ` Die Meldung nennt ${gebraucht} gebrauchte von ${grenze} Tokens.` : "";
  return {
    category: "context",
    title: "Kontext des Modells reicht nicht",
    detail: `Der Verlauf passt nicht mehr in das Modell.${masse} „Weiter“ ändert daran nichts — die Arbeit mit einer Übergabe in eine neue Session fortsetzen oder ein Modell mit größerem Kontext wählen. An- oder Abmeldung hilft hier nicht.${refNote}`,
  };
}

/**
 * Der Evo-Pool (lokale Modelle) nennt seine Ursache selbst: Jede Antwort, die er
 * ablehnt, beginnt mit „Evo: “ — zu wenig Grafikspeicher, gescheiterter Start. Das
 * ist weder Netzwerk noch Providerstörung, und „später erneut“ hilft nicht.
 */
const EVO_RE = /Evo: ([^"]+)/;

/** `timeZone`: die Zone, in der der Hub rechnet (IANA) — Freigabezeiten stehen in ihr (BUG-0375). */
export function classifyProviderError(raw: string, ref?: string, timeZone: string = hubTimeZone()): ProviderErrorInfo {
  const text = raw.trim();
  const refNote = ref ? ` Referenz: ${ref}.` : "";
  const evo = EVO_RE.exec(text)?.[1];
  if (evo) return { category: "server", title: "Modell auf dem Evo nicht verfügbar", detail: `${evo}${refNote}` };
  if (CONTEXT_RE.test(text)) return contextInfo(text, refNote);
  const localizedQuota = LOCAL_QUOTA_RE.exec(text);
  if (localizedQuota) return quotaInfo(text, refNote, timeZone, `${localizedQuota[1]} h`);
  const usage = /usage limit reached(?: for (\d+) (hour|day|week|month))?/i.exec(text);
  if (usage) {
    const window = usage[1] ? `${usage[1]} ${usage[2]!.charAt(0).toLowerCase()}` : undefined;
    return quotaInfo(text, refNote, timeZone, window);
  }
  // Cursor schreibt das Kontingent nicht als „usage limit reached“, sondern
  // als ActionRequiredError auf stdout („You've hit your usage limit for Opus“).
  // Claude nennt es „session limit“ (Nutzerfund 2026-11-15) — gleiches Kapitel:
  // erschöpftes Kontingent, nie ein technischer Zufallsfehler.
  const hit = /hit your (usage|weekly|daily|monthly|session) limit(?: for ([A-Za-z0-9._-]+))?/i.exec(text) ?? (/out of usage|ActionRequiredError/i.test(text) ? ["", "usage"] : null);
  if (hit) {
    // Nur echte Namen („… for Opus“) und das ungewöhnliche „session“ werden
    // Label — „usage/weekly/…“ allein steht schon im Klartitel.
    const label = hit[2]?.replace(/[._-]+$/, "") ?? (hit[1] === "session" ? "session" : undefined);
    return quotaInfo(text, refNote, timeZone, label);
  }
  if (/\b429\b|rate.?limit|too many requests/i.test(text)) {
    return { category: "rate_limit", title: "Rate-Limit des Providers", detail: `Zu viele Anfragen in kurzer Zeit. Kurz warten und erneut senden.${refNote}` };
  }
  if (/\b40[13]\b|unauthori[sz]ed|forbidden|invalid.{0,24}?(api.?key|token|credential)|authentication|not logged in|login required/i.test(text)) {
    return { category: "auth", title: "Anmeldung beim Provider fehlgeschlagen", detail: `Die CLI ist nicht (mehr) angemeldet oder der Schlüssel ist ungültig. Am PC neu anmelden.${refNote}` };
  }
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|fetch failed|network|socket hang up|could not connect|connection refused/i.test(text)) {
    return { category: "network", title: "Keine Verbindung zum Provider", detail: `Netzwerk oder DNS des Hubs prüfen, dann erneut senden.${refNote}` };
  }
  // Ein Strom, der ohne seinen Schluss endet: Das Modell hat mitten in der Antwort
  // aufgehört (26.12.2026: Grafikprozessor-Reset unter einem lokalen Modell). pi-ai meldet
  // denselben Fall in zehn Wortlauten (ohne finish_reason, ohne a finish reason, ohne
  // a stop reason, ohne a terminal event); ohne Einordnung hieße es „Fehler beim Provider“
  // mit dem Satz als Detail. Die Seite des Modells, nicht das Netzwerk — und ein
  // erneutes Senden hilft. Als `server` zählt der Fall nach ADR-0076 zu den technischen
  // Unterbrechungen: Ist er die einzige Pleite des Zuges, setzt der Hub von selbst fort.
  if (/stream ended without (?:a )?(?:finish[ _]reason|stop reason|a terminal event)/i.test(text)) {
    return { category: "server", title: "Antwort des Modells brach ab", detail: `Das Modell hat mitten in der Antwort aufgehört, ohne fertig zu werden. Erneut senden; bricht es wieder ab, ein anderes Modell wählen.${refNote}` };
  }
  if (/unexpected server error|\b5\d\d\b|overloaded|internal server error|service unavailable|bad gateway/i.test(text)) {
    const opaque = /unexpected server error/i.test(text);
    return {
      category: "server",
      title: "Serverfehler beim Provider",
      detail: opaque
        ? `Die CLI meldet keine Ursache („${text.slice(0, 120)}“). Häufig: Kontingent oder Rate-Limit erreicht, oder eine Störung beim Provider. Später mit „Weiter“ erneut versuchen.${refNote}`
        : `Der Provider ist gestört oder überlastet („${text.slice(0, 120)}“). Später erneut versuchen.${refNote}`,
    };
  }
  return { category: "unknown", title: "Fehler beim Provider", detail: `${text.slice(0, 300) || "ohne Text"}${refNote}` };
}

export interface VisibleProviderFailure {
  category: ProviderErrorCategory | "session";
  title: string;
  detail: string;
}

/**
 * The failure the person can act on, including the legacy Cursor quota line
 * (BUG-0149) that predates provider.error. Walks one event; null if it is
 * not a failure.
 */
export function providerFailureOf(
  payload: { kind?: unknown; category?: unknown; title?: unknown; detail?: unknown; error?: unknown; cause?: unknown; line?: unknown; raw?: unknown; ref?: unknown },
  summary: string,
  timeZone: string = hubTimeZone(),
): VisibleProviderFailure | null {
  if (payload.kind === "provider.error") {
    const category = payload.category;
    const kind = category === "quota" || category === "rate_limit" || category === "auth" || category === "network" || category === "server" || category === "context" || category === "unknown" ? category : "unknown";
    // BUG-0375: Der Klartext folgt der Rohmeldung, damit auch vor dem Fix gespeicherte Ereignisse die Hub-Zeit zeigen.
    const current = typeof payload.raw === "string" ? classifyProviderError(payload.raw, typeof payload.ref === "string" ? payload.ref : undefined, timeZone) : null;
    return {
      category: kind,
      title: String(payload.title ?? summary),
      detail: current && current.category === kind ? current.detail : String(payload.detail ?? ""),
    };
  }
  if (payload.kind === "cursor.usage_limit") {
    const info = classifyProviderError(String(payload.line ?? summary));
    return { category: info.category === "unknown" ? "quota" : info.category, title: info.title, detail: info.detail };
  }
  if (payload.kind === "acp.context_lost") return { category: "session", title: "Agent hat den Verlauf verloren", detail: String(payload.cause ?? summary) };
  if (payload.kind === "session.start_failed" && /resource not found/i.test(String(payload.error ?? ""))) {
    return { category: "session", title: "Provider-Session verloren", detail: String(payload.error ?? "") };
  }
  return null;
}

/** Current-turn failure: stops at the latest prompt, handover or answer. */
export function currentProviderFailureFromEvents(
  events: readonly { type: string; summary: string; payload: { kind?: unknown; line?: unknown; category?: unknown; title?: unknown; detail?: unknown; error?: unknown; cause?: unknown; raw?: unknown; ref?: unknown } }[],
  timeZone: string = hubTimeZone(),
): VisibleProviderFailure | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!;
    const kind = event.payload.kind;
    if (kind === "session.prompt" || kind === "session.handover_out") return null;
    if (event.type === "assistant") return null;
    const failure = providerFailureOf(event.payload, event.summary, timeZone);
    if (failure) return failure;
  }
  return null;
}

/** The one event every adapter emits for a provider failure. */
export function providerErrorEvent(provider: string, raw: string, ref?: string): EmittedEvent {
  const info = classifyProviderError(raw, ref);
  return {
    type: "system",
    summary: `${provider}: ${info.title}`,
    payload: { kind: "provider.error", provider, ...info, raw: raw.slice(0, 1000), ...(ref ? { ref } : {}) },
  };
}
