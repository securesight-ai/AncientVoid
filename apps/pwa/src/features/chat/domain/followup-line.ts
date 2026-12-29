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

/**
 * Die Anfänge, an denen ein Vorschlag als Frage gelesen wird. Alles andere ist ein Wunsch oder
 * ein Angebot („Erklär es genauer“) — so ein Vorschlag trägt kein Fragezeichen, auch wenn das
 * Modell eines gesetzt hat.
 */
const QUESTION_START = new Set([
  "ist", "sind", "hat", "hast", "hatte", "haben", "hätte", "kann", "kannst", "können", "könnte", "könntest",
  "muss", "musst", "soll", "sollst", "sollen", "sollte", "dürfen", "darf", "mag", "magst", "möchte", "möchtest",
  "will", "willst", "wollen", "würde", "würdest", "gibt", "geht", "kommt", "macht", "machst", "braucht",
  "brauche", "brauchst", "funktioniert", "funktionieren", "sehen", "siehst", "denkst", "meinst", "helfen",
  "should", "can", "could", "would", "do", "does", "is", "are", "was", "were", "want", "need", "want",
]);

/**
 * Ein W-Wort am Anfang (wer, wie, woher, which, why …) macht den Satz zur Frage. Ein Verb am
 * Anfang (kann, soll, should …) ebenso. Der Anfang muss erhalten bleiben, weil das Fragezeichen
 * sonst eine Behauptung als Frage ausgeben würde.
 */
function isQuestionStart(first: string): boolean {
  return /^w([aeiouäöüh]|ae|oe|ue)/.test(first) || QUESTION_START.has(first);
}

/** Ein Fragezeichen gehört nur an eine Frage. */
function plainPhrase(piece: string): string {
  if (!/[?]$/.test(piece)) return piece;
  const first = piece.toLocaleLowerCase().match(/[\p{L}]+/u)?.[0] ?? "";
  return isQuestionStart(first) ? piece : piece.replace(/[?]\s*$/, "").trim();
}

const clean = (raw: string): string => {
  const piece = plainPhrase(raw.trim().replace(/^[-*·]\s*/, "").replace(/^["„]|["“]$/g, "").trim());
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
