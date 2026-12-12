import type { TranscriptRole } from "@ancientvoid/contracts";

/** Obergrenze pro indexierter Zeile. Snippets brauchen keinen Volltext-Kolon;
 * alles darüber wäre Index-Balon, den kein Suchender liest. */
export const MAX_TEXT_CHARS = 20_000;

/** bm25 liefert negative Werte: kleiner (also negativer) = besser. Ein Factor
 * > 1 zieht eine Rolle nach oben, < 1 drückt sie. Der Abstand ist bewusst
 * groß: Werkzeugzeilen sind kurz und termreich und würden eine reine
 * bm25-Liste sonst komplett unter sich begraben — Fragen und Antworten sind
 * aber die Unterhaltung, nach der hier gesucht wird. */
export const ROLE_BOOST: Record<TranscriptRole, number> = {
  user: 3.0,
  assistant: 2.6,
  thinking: 1.0,
  tool: 0.5,
  system: 0.3,
};

export function roleFor(type: string): TranscriptRole | null {
  switch (type) {
    case "user":
      return "user";
    case "assistant":
      return "assistant";
    case "thinking":
      return "thinking";
    case "tool_use":
    case "tool_result":
      return "tool";
    case "system":
      return "system";
    default:
      return null;
  }
}

export function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

/** Stringwerte eines Werkzeug-Eingabeobjekts (Befehl, Pfad, Muster …), geordnet
 * nach Schlüssel, gekappt — so findet die Suche einen `git push`-Lauf, ohne den
 * ganzen JSON-Balon zu indexieren. */
function inputStrings(input: unknown, cap: number): string {
  if (!input || typeof input !== "object") return "";
  const out: string[] = [];
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (typeof value === "string" && value.trim()) out.push(`${key}: ${value.trim()}`);
    else if (typeof value === "number" || typeof value === "boolean") out.push(`${key}: ${value}`);
  }
  return out.join("\n").slice(0, cap);
}

/** Der durchsuchbare Text eines Ereignisses — `null` = nichts Sinnvolles.
 * Die Reihenfolge folgt dem, was ein Mensch wiederfinden will: zuerst der
 * eigene Wortlaut (payload.text), dann die Kurzfassung (summary). */
export function eventText(ev: Record<string, unknown>, payload: Record<string, unknown>): string | null {
  const role = roleFor(String(ev.type ?? ""));
  if (!role) return null;
  const summary = str(ev.summary) ?? "";
  const parts: string[] = [];
  const text = str(payload.text);
  if (text) parts.push(text);
  if (role === "tool") {
    const name = str(payload.name);
    if (name) parts.push(name);
    const command = inputStrings(payload.input, 2_000);
    if (command) parts.push(command);
    const content = str(payload.content) ?? (payload.content === undefined ? "" : JSON.stringify(payload.content));
    if (content.trim()) parts.push(content.slice(0, 4_000));
  }
  if (role === "system") {
    const reason = str(payload.reason);
    if (reason) parts.push(reason);
  }
  if (summary) {
    // Die Kurzzeile wiederholt bei Fragen und Antworten oft genau den Wortlaut.
    // Zweimal indexiert verdoppelt sie die Fundstelle derselben Nachricht und
    // bläht das Snippet — genommen wird nur, was nicht schon drinsteht.
    const already = parts.join(" ").toLowerCase();
    const low = summary.trim().toLowerCase();
    if (low && !already.includes(low)) parts.push(summary);
  }
  const joined = parts.join("\n").trim();
  if (!joined) return null;
  return joined.length > MAX_TEXT_CHARS ? joined.slice(0, MAX_TEXT_CHARS) : joined;
}
