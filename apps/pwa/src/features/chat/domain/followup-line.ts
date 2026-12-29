/**
 * Chat-Fassade — die Vorschlagszeile am Ende einer Antwort.
 *
 * Die Alltagsweisung (ADR-0177) bittet das Modell, nach seiner Antwort genau eine Zeile mit
 * passenden Folgefragen zu setzen. Diese Datei trennt diese Zeile ehrlich vom Antworttext:
 * Was nicht den Regeln passt, bleibt Teil der Antwort — nichts wird erfunden, nichts
 * weggeschnitten, was wie Inhalt aussieht. Rein, kein Dom, gut prüfbar.
 */
const MAX_SUGGESTIONS = 3;
const MAX_SUGGESTION_CHARS = 110;

/** Die Anfänge, die das Modell dafür kennt (Deutsch und Englisch — die Antwortsprache folgt dem Menschen). */
const PREFIXES = ["folgefragen:", "folgefrage:", "vorschläge:", "vorschlage:", "follow-ups:", "followups:", "suggestions:"];

/** Wie lang eine Zeile höchstens sein darf, damit sie noch als Vorschlagszeile durchgeht. */
const MAX_LINE_CHARS = 640;

/** Vergleichbar machen: Kleinbuchstaben, Zwischenräume und Zeichensetzung weg. */
const normalize = (value: string): string =>
  value
    .toLocaleLowerCase()
    .replace(/[?.!,:;„""'"()\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const clean = (raw: string): string => {
  const piece = raw.trim().replace(/^[-*·]\s*/, "").replace(/^["„]|["“]$/g, "").trim();
  if (piece.length < 3 || piece.length > MAX_SUGGESTION_CHARS) return "";
  // Code, Verweise oder Markup sind keine Folgefragen in einer Alltagsfläche.
  if (/[`<>]|https?:\/\//.test(piece)) return "";
  return piece;
};

export interface SplitAnswer {
  /** Der Antworttext ohne die Vorschlagszeile. */
  text: string;
  /** Die Fragen, die das Modell selbst vorgeschlagen hat — höchstens drei. */
  suggestions: string[];
}

export function splitFollowUpLine(text: string): SplitAnswer {
  const lines = text.split("\n");
  let index = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i]?.trim() === "") continue;
    index = i;
    break;
  }
  if (index < 0) return { text, suggestions: [] };
  const line = (lines[index] ?? "").trim();
  if (line.length > MAX_LINE_CHARS) return { text, suggestions: [] };
  const lowered = line.toLocaleLowerCase();
  const prefix = PREFIXES.find((p) => lowered.startsWith(p));
  if (!prefix) return { text, suggestions: [] };
  const parts = line.slice(prefix.length);
  // Was die Antwort selbst schon fragt, ist kein Vorschlag — es wäre dieselbe Frage zweimal.
  const body = [...lines.slice(0, index), ...lines.slice(index + 1)].join("\n");
  const asked = normalize(body);
  const seen = new Set<string>();
  const suggestions = parts
    .split(/\s*\|\s*/g)
    .map(clean)
    .filter((piece) => {
      if (piece === "") return false;
      const key = normalize(piece);
      if (key.length > 3 && asked.includes(key)) return false;
      if (seen.has(piece.toLocaleLowerCase())) return false;
      // Dieselbe Frage zweimal zu zeigen ist Rauschen — und gibt der Fläche zwei gleiche Knöpfe.
      seen.add(piece.toLocaleLowerCase());
      return true;
    })
    .slice(0, MAX_SUGGESTIONS);
  if (suggestions.length === 0) return { text, suggestions: [] };
  const rest = [...lines.slice(0, index), ...lines.slice(index + 1)].join("\n").trimEnd();
  return { text: rest, suggestions };
}
