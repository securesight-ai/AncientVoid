/**
 * Verdichtung für Modelle mit kleinem Antwort-Budget (Fund 25.12.2026).
 *
 * Pis eigene Zusammenfassung ist kumulativ: jede Verdichtung soll die vorige
 * vollständig erhalten und Neues ergänzen. Bei Muse (64k Fenster, 4096 Tokens
 * Antwort je Anfrage) war die vierte Zusammenfassung mit 15.486 Zeichen größer
 * als das Antwort-Budget — ab da scheiterte jede Verdichtung mit „generation
 * hit the token cap“, der Kontext schrumpfte nie wieder und die Session stand
 * bei 92 %. Pi kürzt nichts und hebt das Budget nicht an.
 *
 * Diese Erweiterung übernimmt die Verdichtung, sobald das Antwort-Budget klein
 * ist: eine vollständige, ersetzende Zusammenfassung mit hartem Limit. Läuft
 * die Antwort trotzdem ins Budget, zieht ein zweiter Aufruf den
 * abgeschnittenen Entwurf zusammen; scheitert auch der, bleibt der Entwurf —
 * eine abgeschnittene Zusammenfassung trägt weiter als gar keine.
 * pi lädt die Datei aus `~/.pi/agent/extensions/` (siehe install-compaction.sh).
 */
import { randomUUID } from "node:crypto";

/** Bis zu diesem Antwort-Budget (Tokens je Anfrage) übernimmt die Erweiterung die Verdichtung. */
const KLEINES_BUDGET = 16_384;
/** Anteil des Budgets, den die Zusammenfassung höchstens brauchen soll; der Rest ist Puffer für den Entwurf. */
const BUDGET_ANTEIL = 0.5;
/** Kleinste Schätzung für Zeichen je Token (Code, Zahlen, Fremdsprachen): so sitzt das Limit sicher unter dem Budget. */
const ZEICHEN_PRO_TOKEN = 3;

const SYSTEM = `You are a context summarization assistant. You write the handover summary that lets another AI assistant continue the work in the conversation.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. Output ONLY the summary.`;

interface Usage {
  [schluessel: string]: number | Usage | undefined;
}

interface Antwort {
  content: { type: string; text?: string }[];
  stopReason?: string;
  usage?: Usage;
}

interface DateiOps {
  read: Iterable<string>;
  written: Iterable<string>;
  edited: Iterable<string>;
}

interface Vorbereitung {
  messagesToSummarize: unknown[];
  turnPrefixMessages?: unknown[];
  previousSummary?: string;
  firstKeptEntryId: string;
  tokensBefore: number;
  fileOps?: DateiOps;
}

interface Modell {
  maxTokens?: number;
}

export interface Anfrage {
  systemPrompt: string;
  messages: { role: "user"; content: { type: "text"; text: string }[]; timestamp: number }[];
}

export interface Aufruf {
  maxTokens: number;
  signal: AbortSignal | undefined;
  cacheRetention: "none";
  sessionId: string;
}

export interface ModelRegistry {
  complete(modell: Modell, anfrage: Anfrage, aufruf: Aufruf): Promise<Antwort>;
}

/** pis Erweiterungs-Schnittstelle, soweit die Verdichtung sie braucht — pis Typen fehlen im Hub, die Form ist seine dokumentierte API. */
interface Ereignis {
  preparation: Vorbereitung;
  signal: AbortSignal;
}

interface Kontext {
  model: Modell;
  modelRegistry: ModelRegistry;
}

export interface Verdichtung {
  compaction: {
    summary: string;
    firstKeptEntryId: string;
    tokensBefore: number;
    usage?: Usage;
    details: { readFiles: string[]; modifiedFiles: string[] };
  };
}

export interface Pi {
  on(ereignis: string, handler: (event: unknown, ctx: unknown) => Promise<Verdichtung | undefined>): void;
}

export interface Deps {
  /** Nachrichten als lesbarer Text — bei pi dieselbe Aufbereitung wie für seine eigene Verdichtung. */
  serialize: (messages: unknown[]) => Promise<string>;
}

/** Pis eigene Aufbereitung (Tool-Ausgaben gekürzt, Denken weggelassen). */
async function pisSerialisierung(messages: unknown[]): Promise<string> {
  // Statisch geht nicht: das Paket gibt es nur in pis Laufzeit, der Hub prüft und testet ohne pi.
  const paket: string = "@earendil-works/pi-coding-agent";
  const { convertToLlm, serializeConversation } = (await import(paket)) as {
    convertToLlm: (nachrichten: unknown[]) => unknown[];
    serializeConversation: (nachrichten: unknown[]) => string;
  };
  return serializeConversation(convertToLlm(messages));
}

function ersetzungsAuftrag(previousSummary: string | undefined, conversationText: string, maxChars: number): string {
  return `${previousSummary ? `<previous-summary>
${previousSummary}
</previous-summary>

` : ""}<conversation>
${conversationText}
</conversation>

Write the summary that REPLACES the previous summary: everything from it that still matters for continuing the work, plus the progress made in the conversation above.

HARD LIMIT: the whole summary has at most ${maxChars} characters. Whatever exceeds the limit is lost, so put the most important facts first and stay well below it. Compress finished work to one line per item. Keep exact file paths, commands, numbers and error messages that are still needed. Leave out anything obsolete.

Format:
## Goal
## Constraints
## Progress
### Done
### In progress
### Blocked
## Key decisions
## Next steps
## Critical context`;
}

function kuerzungsauftrag(entwurf: string, maxChars: number): string {
  return `<draft>
${entwurf}
</draft>

This handover summary is too long and was cut off. Rewrite it as one complete summary with the same sections.

HARD LIMIT: at most ${maxChars} characters; whatever exceeds the limit is lost. Keep every fact needed to continue the work: shorten wording, merge duplicates, leave out obsolete detail. Output only the summary.`;
}

function addiereUsage(erste: Usage | undefined, zweite: Usage | undefined): Usage | undefined {
  if (!erste || !zweite) return zweite ?? erste;
  const summe: Usage = { ...zweite };
  for (const [schluessel, wert] of Object.entries(zweite)) {
    const davor = erste[schluessel];
    if (typeof davor === "number" && typeof wert === "number") summe[schluessel] = davor + wert;
    else if (typeof davor === "object" && typeof wert === "object") summe[schluessel] = addiereUsage(davor, wert);
  }
  return summe;
}

/** Dasselbe Verzeichnis wie pi: gelesen ohne die veränderten, verändert aus write und edit. */
function dateiListen(fileOps: DateiOps | undefined): { readFiles: string[]; modifiedFiles: string[] } {
  const modified = new Set([...(fileOps?.edited ?? []), ...(fileOps?.written ?? [])]);
  return {
    readFiles: [...(fileOps?.read ?? [])].filter((pfad) => !modified.has(pfad)).sort(),
    modifiedFiles: [...modified].sort(),
  };
}

/** Pis Verzeichnis aus der vorigen Zusammenfassung: pi reicht Listen einer Erweiterung nicht weiter. */
function dateiListenAus(summary: string): { readFiles: string[]; modifiedFiles: string[] } {
  const listen = { readFiles: [] as string[], modifiedFiles: [] as string[] };
  for (const [, name, inhalt] of summary.matchAll(/<(read-files|modified-files)>\n([\s\S]*?)\n<\/\1>/g))
    (name === "read-files" ? listen.readFiles : listen.modifiedFiles).push(...inhalt!.split("\n"));
  return listen;
}

export default function register(pi: Pi, deps: Partial<Deps> = {}) {
  const serialize = deps.serialize ?? pisSerialisierung;
  pi.on("session_before_compact", async (event, ctx) => {
    const { preparation, signal } = event as Ereignis;
    const { model: modell, modelRegistry } = ctx as Kontext;
    const budget = modell?.maxTokens;
    // Sonst verdichtet pi selbst: seine Zusammenfassung hat dort Raum.
    if (!budget || budget <= 0 || budget > KLEINES_BUDGET || !preparation?.firstKeptEntryId) return;
    const nachrichten = [...(preparation.messagesToSummarize ?? []), ...(preparation.turnPrefixMessages ?? [])];
    if (nachrichten.length === 0 || !modelRegistry) return;

    const maxChars = Math.floor(budget * BUDGET_ANTEIL * ZEICHEN_PRO_TOKEN);
    /** Eine Anfrage. Lief die Antwort ins Budget, endet der Text bei der letzten ganzen Zeile. */
    const bitten = async (auftrag: string) => {
      const antwort = await modelRegistry.complete(
        modell,
        { systemPrompt: SYSTEM, messages: [{ role: "user", content: [{ type: "text", text: auftrag }], timestamp: Date.now() }] },
        { maxTokens: budget, signal, cacheRetention: "none", sessionId: randomUUID() },
      );
      const text = antwort.content
        .filter((block) => block.type === "text" && typeof block.text === "string")
        .map((block) => block.text)
        .join("\n")
        .trim();
      const zeile = text.lastIndexOf("\n");
      return {
        text: antwort.stopReason === "length" && zeile > 0 ? text.slice(0, zeile) : text,
        stopReason: antwort.stopReason,
        usage: antwort.usage,
      };
    };
    const erste = await bitten(ersetzungsAuftrag(preparation.previousSummary, await serialize(nachrichten), maxChars));
    // Was scheitert oder abbricht, entscheidet pis eigene Verdichtung — sie meldet den Grund.
    if (signal?.aborted || erste.stopReason === "error" || erste.stopReason === "aborted") return;
    let text = erste.text;
    let usage = erste.usage;
    if (erste.stopReason === "length" && text) {
      const zweite = await bitten(kuerzungsauftrag(text, maxChars));
      if (zweite.stopReason === "aborted") return;
      // Ein gescheiterter zweiter Aufruf lässt den Entwurf stehen.
      if (zweite.text) text = zweite.text;
      usage = addiereUsage(usage, zweite.usage);
    }
    if (!text) return;

    const vorher = dateiListenAus(preparation.previousSummary ?? "");
    const neu = dateiListen(preparation.fileOps);
    const readFiles = [...new Set([...vorher.readFiles, ...neu.readFiles])].sort();
    const modifiedFiles = [...new Set([...vorher.modifiedFiles, ...neu.modifiedFiles])].sort();
    const abschnitte = [
      ...(readFiles.length ? [`<read-files>
${readFiles.join("\n")}
</read-files>`] : []),
      ...(modifiedFiles.length ? [`<modified-files>
${modifiedFiles.join("\n")}
</modified-files>`] : []),
    ];
    return {
      compaction: {
        summary: text + (abschnitte.length ? `

${abschnitte.join("\n\n")}` : ""),
        firstKeptEntryId: preparation.firstKeptEntryId,
        tokensBefore: preparation.tokensBefore,
        ...(usage ? { usage } : {}),
        details: { readFiles, modifiedFiles },
      },
    };
  });
}
