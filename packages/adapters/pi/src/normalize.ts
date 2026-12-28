import { providerErrorEvent, type EmittedEvent } from "@ancientvoid/contracts";
import type { LivePump } from "@ancientvoid/contracts"; // ADR-0083
import { withDetails } from "./k5.ts";

/**
 * BUG-0065: maps `pi -p --mode json` (pi 1.4.0, docs/json.md) to events.
 * Ground truth: test/fixtures/tool-use.jsonl, a real capture.
 *
 * Granularity matches the other adapters: one event per finished content
 * block (`*_end`), not per token delta — live during the turn, without
 * flooding the store. Large tool output is K5-offloaded by the EventStore.
 */

interface Record_ {
  type?: unknown;
  [key: string]: unknown;
}

/** Known records that carry nothing the history needs (deltas, lifecycle,
 * echoes the hub already has). Anything else unknown is reported. */
const IGNORED = new Set([
  "agent_start",
  "agent_end",
  "agent_settled",
  "turn_start",
  "turn_end",
  "message_start",
  // RPC-Modus (`pi --mode rpc`): die Gegenstelle fragt UI-Interaktionen ihrer
  // Erweiterungen an. Der Hub beantwortet sie bewusst nicht (Pi-Lauf ohne
  // Rückfrage, `toolGate: "bypass"`); ungeantwortet stehen zu lassen ist nachgemessen
  // folgenlos, aber als `pi.unknown` im Chat wäre es nur Rauschen.
  "extension_ui_request",
  "tool_execution_start",
  "tool_execution_update",
  "session_info_changed",
  "thinking_level_changed",
  "entry_appended",
]);

const IGNORED_UPDATES = new Set([
  "start",
  "toolcall_start",
  "toolcall_delta",
  "done",
]);

function summarize(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 200 ? flat.slice(0, 199) + "…" : flat;
}

function asString(v: unknown, max = 4000): string {
  if (typeof v === "string") return v;
  try {
    return (JSON.stringify(v) ?? "").slice(0, max);
  } catch {
    return String(v).slice(0, max);
  }
}

/** T119.8: der Planstand von todo/todowrite liegt oft in `result.details`. */
function resultDetails(result: unknown): Record<string, unknown> | undefined {
  if (!result || typeof result !== "object" || Array.isArray(result)) return undefined;
  const details = (result as { details?: unknown }).details;
  if (!details || typeof details !== "object" || Array.isArray(details)) return undefined;
  return details as Record<string, unknown>;
}

/** Tool results are `{content: [{type:"text", text}]}`; join the text parts. */
function resultText(result: unknown): string {
  const content = (result as { content?: unknown } | null)?.content;
  if (Array.isArray(content)) {
    return content
      .map((part) => ((part as { type?: unknown }).type === "text" ? String((part as { text?: unknown }).text ?? "") : `[${asString((part as { type?: unknown }).type, 40)}]`))
      .join("");
  }
  return asString(result, 100_000);
}

function unknown(what: string): EmittedEvent {
  return { type: "system", summary: summarize(`pi: unbekannter Stream-Typ "${what}"`), payload: { kind: "pi.unknown", what: what.slice(0, 80) } };
}

function normalizeUpdate(update: Record_, live?: LivePump): EmittedEvent[] {
  const kind = String(update.type ?? "");
  if (IGNORED_UPDATES.has(kind)) return [];
  switch (kind) {
    // ADR-0083: Deltas sind keine dauerhaften Ereignisse, aber sie speisen die
    // Live-Frames. Der Block (`*_end`) bleibt das einzige persistierte Ereignis.
    case "text_start":
      live?.begin("assistant");
      return [];
    case "thinking_start":
      live?.begin("thinking");
      return [];
    case "text_delta":
      live?.delta("assistant", String(update.delta ?? ""));
      return [];
    case "thinking_delta":
      live?.delta("thinking", String(update.delta ?? ""));
      return [];
    case "text_end": {
      const text = String(update.content ?? "");
      live?.end("assistant");
      return text.trim() ? [{ type: "assistant", summary: summarize(text), payload: { text } }] : [];
    }
    case "thinking_end": {
      live?.end("thinking");
      const text = String(update.content ?? "");
      if (!text.trim()) return [{ type: "thinking", summary: "pi hat nachgedacht — der Anbieter liefert den Text nicht", payload: { text: "", redacted: true } }];
      return [{ type: "thinking", summary: summarize(text), payload: { text } }];
    }
    case "toolcall_end": {
      const call = (update.toolCall ?? {}) as { id?: unknown; name?: unknown; arguments?: unknown };
      const name = String(call.name ?? "tool");
      return [{ type: "tool_use", summary: summarize(`${name}(${asString(call.arguments, 150)})`), payload: { id: call.id, name, input: call.arguments } }];
    }
    case "error":
      return [providerErrorEvent("pi", asString(update.error ?? update.reason, 1000))];
    default:
      return [unknown(`message_update/${kind}`)];
  }
}

function normalize(rec: Record_, live?: LivePump): EmittedEvent[] {
  const type = String(rec.type ?? "");
  if (IGNORED.has(type)) return [];
  switch (type) {
    case "session":
      return [{ type: "system", summary: "pi: Session gestartet", payload: { kind: "pi.session", piSessionId: rec.id, ...(typeof rec.id === "string" && rec.id ? { nativeSessionId: rec.id } : {}) } }];
    case "message_update":
      return normalizeUpdate((rec.assistantMessageEvent ?? {}) as Record_, live);
    case "message_end": {
      const msg = (rec.message ?? {}) as { role?: unknown; stopReason?: unknown; errorMessage?: unknown; usage?: unknown };
      if (msg.role !== "assistant") return [];
      if (msg.stopReason === "error") return [providerErrorEvent("pi", asString(msg.errorMessage ?? "unknown error", 1000))];
      return usageEvent(msg.usage);
    }
    case "tool_execution_end": {
      const content = resultText(rec.result);
      const isError = rec.isError === true;
      const details = resultDetails(rec.result);
      const ergebnis: EmittedEvent = { type: "tool_result", summary: summarize(content) || (isError ? "tool error" : "tool result"), payload: withDetails({ toolUseId: rec.toolCallId, isError, content }, details, rec.toolName) };
      // 28.12.2026: ein Modell hinter dem Evo-Pool nannte jedes Werkzeug „bash.bash“, „read.read“ — pi
      // kennt „bash“, und die Session scheiterte an jedem Aufruf; mit --continue ahmte sie die eigenen
      // Fehler nach. Die Ursache steht dann als eigene Meldung neben dem Ergebnis, nicht nur als „not found“.
      const doppelt = isError ? /^Tool (\S+)\.(\1) not found$/.exec(content.trim()) : null;
      if (doppelt) {
        return [
          ergebnis,
          {
            type: "system",
            summary: `pi: Werkzeug „${doppelt[1]}.${doppelt[2]}“ gibt es nicht — das Modell verdoppelt den Namen; es heißt „${doppelt[1]}“`,
            payload: { kind: "pi.toolname_verdoppelt", tool: doppelt[1] },
          },
        ];
      }
      return [ergebnis];
    }
    case "queue_update": {
      // Lenken mitten im Zug (BUG-0261-Fix): pi meldet die vorgemerkten Meldungen.
      // Ohne diese Zeile wäre der Lenker blind — er sähe nur, dass nichts passiert.
      const steering = Array.isArray(rec.steering) ? rec.steering.length : typeof rec.steeringCount === "number" ? rec.steeringCount : undefined;
      const followUp = Array.isArray(rec.followUp) ? rec.followUp.length : typeof rec.followUpCount === "number" ? rec.followUpCount : undefined;
      if (!steering && !followUp) return [];
      const teile = [
        ...(steering ? [`${steering} Lenkung`] : []),
        ...(followUp ? [`${followUp} Nachzügler`] : []),
      ];
      return [
        {
          type: "system",
          summary: summarize(`pi: vorgemerkt — ${teile.join(", ")} (Lenkung wirkt nach dem laufenden Tool-Aufruf)`),
          payload: { kind: "pi.queue", ...(steering !== undefined ? { steering } : {}), ...(followUp !== undefined ? { followUp } : {}) },
        },
      ];
    }
    case "auto_retry_start":
    case "auto_retry_end":
    case "compact_worker_error":
      return [providerErrorEvent("pi", asString(rec.errorMessage, 500))];
    case "auto_compaction_start":
    case "auto_compaction_end":
    case "compaction_start":
    case "compaction_end":
      return [{ type: "system", summary: compactionSummary(type, rec), payload: { kind: `pi.${type}`, ...pick(rec, ["attempt", "maxAttempts", "success", "reason", "aborted"]), ...(typeof rec.errorMessage === "string" ? { errorMessage: rec.errorMessage.slice(0, 300) } : {}), ...(typeof rec.finalError === "string" ? { finalError: rec.finalError.slice(0, 300) } : {}) } }];
    default:
      return [unknown(type || "(ohne type)")];
  }
}

/**
 * Nutzerfund 2026-11-23: im Chat standen nur `pi: compaction_start` /
 * `pi: compaction_end` — elf mal in Folge, ohne Hinweis, dass jede dieser
 * Compactions **fehlgeschlagen** hatte („generation hit the token cap and the
 * summary is incomplete“). Der Grund steckt im Payload, den die Zeile nicht
 * zeigt. Also: lesbare Zeile samt Grund und Folge — und ohne Beschönigung,
 * dass der Kontext unverändert bleibt (sonst liest sich das wie Fortschritt).
 */
function compactionSummary(type: string, rec: Record_): string {
  const grund = typeof rec.reason === "string" ? rec.reason : "";
  if (type.endsWith("_start")) {
    if (grund === "manual") return "pi: verdichtet den Kontext (von Hand ausgelöst)";
    if (grund === "overflow") return "pi: verdichtet den Kontext (Kontext übervoll)";
    return "pi: verdichtet den Kontext (Kontext an der Grenze)";
  }
  if (rec.aborted === true) return "pi: Verdichten abgebrochen";
  const fehler = typeof rec.errorMessage === "string" ? rec.errorMessage : "";
  if (fehler) {
    if (/token cap|summary is incomplete/i.test(fehler)) {
      return "pi: Verdichten fehlgeschlagen: die Zusammenfassung lief ins Antwort-Budget — Kontext unverändert, der nächste Zug versucht es erneut";
    }
    if (/too small/i.test(fehler)) return "pi: nichts zu verdichten — der Kontext ist noch klein";
    return `pi: Verdichten fehlgeschlagen: ${fehler.slice(0, 160)}`;
  }
  return "pi: Kontext verdichtet";
}

/** ADR-0032: one event per model reply. The fill is what the request
 * carried — pi splits it into fresh input and cache reads/writes, so all
 * three count (real capture: round 2 = 53 input + 1057 cacheRead). */
function usageEvent(raw: unknown): EmittedEvent[] {
  const u = (raw ?? {}) as { input?: unknown; output?: unknown; cacheRead?: unknown; cacheWrite?: unknown; totalTokens?: unknown };
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  if (typeof u.input !== "number" && typeof u.output !== "number") return [];
  const input = n(u.input) + n(u.cacheRead) + n(u.cacheWrite);
  const output = n(u.output);
  const total = typeof u.totalTokens === "number" ? u.totalTokens : input + output;
  const cache = n(u.cacheRead) + n(u.cacheWrite);
  return [{ type: "system", summary: `pi: ${total} Tokens`, payload: { kind: "pi.usage", usage: { input, output }, ...(cache > 0 ? { cacheInputTokens: cache, cacheIncluded: true } : {}) }, tokensEst: total }];
}

function pick(rec: Record_, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (rec[k] !== undefined) out[k] = typeof rec[k] === "string" ? (rec[k] as string).slice(0, 500) : rec[k];
  return out;
}

/** Line-buffered parser. Splits on LF only — pi's docs warn that readline
 * also breaks on U+2028/U+2029, which are legal inside JSON strings.
 * `live` (ADR-0083) nimmt Deltas als transiente Frames ab; ohne Pumpe bleibt
 * alles bei den Block-Ereignissen — dann wird nichts gestreamt, aber auch nichts
 * vorgetäuscht. */
export function createPiStream(live?: LivePump): { push(chunk: string): EmittedEvent[]; end(): EmittedEvent[] } {
  let buf = "";
  const line = (raw: string): EmittedEvent[] => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (!text.trim()) return [];
    let rec: unknown;
    try {
      rec = JSON.parse(text);
    } catch {
      return [{ type: "system", summary: "pi: Zeile ist kein JSON", payload: { kind: "pi.unparsed", raw: text.slice(0, 500) } }];
    }
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) return [unknown("(kein Objekt)")];
    return normalize(rec as Record_, live);
  };
  return {
    push(chunk) {
      buf += chunk;
      const parts = buf.split("\n");
      buf = parts.pop() ?? "";
      return parts.flatMap(line);
    },
    end() {
      const rest = buf;
      buf = "";
      return line(rest);
    },
  };
}
