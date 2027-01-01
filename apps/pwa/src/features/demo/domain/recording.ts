/**
 * EPIC-P109: Aufnahme des Demo-Hubs — Datenform, Normalisierung und Leck-Prüfung.
 * Rein (kein DOM, kein Node-IO), damit Aufnahme-Skript, Router und Tests dieselbe Regel teilen.
 */

export interface RecordedResponse {
  method: string;
  path: string;
  /** Inklusive führendem „?“, sonst leer. */
  query: string;
  status: number;
  type: string;
  /** Text (normalisiert) oder base64 bei Binärinhalt. */
  body: string;
  base64: boolean;
}

export interface Recording {
  version: 1;
  recordedAt: string;
  source: string;
  responses: RecordedResponse[];
  /** Pfad (ohne Query) → empfangene Frames in Reihenfolge. */
  sockets: Record<string, string[]>;
}

export interface Secrets {
  token: string;
  origin: string;
  wsOrigin: string;
  dataDir: string;
  repoRoot: string;
  home: string;
  /** Rechnername (os.hostname) — wird zu „demo-host“. */
  hostname: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Ersetzt alles Rechnerbezogene durch feste Demo-Werte. Reihenfolge: lange Pfade zuerst. */
export function normalizeText(text: string, s: Secrets): string {
  let out = text;
  const pairs: [string, string][] = [
    [s.token, "demo"],
    [s.origin, ""],
    [s.wsOrigin, ""],
    [s.dataDir, "/demo/data"],
    [s.repoRoot, "/demo/repo"],
    [s.home, "/demo/home"],
  ];
  for (const [from, to] of pairs.filter(([f]) => f.length > 3).sort((a, b) => b[0].length - a[0].length)) {
    out = out.replace(new RegExp(esc(from), "g"), to);
    // JSON-escapte Variante (Schrägstriche) ebenfalls treffen
    const j = JSON.stringify(from).slice(1, -1);
    if (j !== from) out = out.replace(new RegExp(esc(j), "g"), to);
  }
  if (s.hostname.length > 2) out = out.replace(new RegExp(`(^|[^A-Za-z0-9.-])${esc(s.hostname)}(?=[^A-Za-z0-9-]|$)`, "g"), "$1demo-host");
  // Ausgegebene Tickets/Tokens anderer Art (avt_…) nie mitnehmen.
  return out.replace(/avt_[A-Za-z0-9_-]{8,}/g, "demo");
}

/** Liefert gefundene Lecks (leer = sauber): echte Pfade, Hostname, Nutzername, Tokens. */
export function findLeaks(text: string, s: Secrets & { user: string }): string[] {
  const found: string[] = [];
  const probe = (label: string, needle: string) => {
    if (needle.length > 3 && text.includes(needle)) found.push(`${label}: ${needle}`);
  };
  probe("token", s.token);
  probe("origin", s.origin);
  probe("datenraum", s.dataDir);
  probe("repo", s.repoRoot);
  probe("home", s.home);
  if (s.hostname.length > 2 && new RegExp(`(^|[^A-Za-z0-9.-])${esc(s.hostname)}([^A-Za-z0-9-]|$)`).test(text)) found.push(`hostname: ${s.hostname}`);
  if (s.user.length > 3) {
    const m = new RegExp(`(^|[^A-Za-z0-9])${esc(s.user)}([^A-Za-z0-9]|$)`).exec(text);
    if (m) found.push(`nutzer: ${s.user}`);
  }
  for (const m of text.matchAll(/(?:\/home\/|\/Users\/|\/mnt\/|\/root\/)[^"\s\\]{1,80}/g)) found.push(`pfad: ${m[0]}`);
  for (const m of text.matchAll(/avt_[A-Za-z0-9_-]{8,}/g)) found.push(`token: ${m[0].slice(0, 8)}…`);
  return [...new Set(found)];
}

/** Ergebnis der Fixture-Entscheidung: Text zum Schreiben — oder Abbruch mit den Funden (AC-P109-2). */
export type FixtureDecision = { ok: true; text: string } | { ok: false; leaks: string[] };

/**
 * Abbruch statt Teilergebnis (AC-P109-2): Steht nach der Normalisierung noch ein Rechnerpfad,
 * Hostname, Nutzername oder Token in der Aufnahme, gibt es keinen Text. Das Skript entscheidet
 * hier und nicht am Dateisystem — derselbe Weg ist damit ohne Build und Browser prüfbar.
 */
export function fixtureDecision(recording: Recording, s: Secrets & { user: string }): FixtureDecision {
  const leaks = findLeaks(JSON.stringify(recording), s);
  return leaks.length ? { ok: false, leaks } : { ok: true, text: `${JSON.stringify(recording, null, 1)}\n` };
}
