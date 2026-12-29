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
const PREFIXES = [
  "folgefragen:", "folgefrage:", "weiterfragen:", "weiterfrage:", "vorschläge:", "vorschlage:",
  "follow-ups:", "followups:", "follow ups:", "suggestions:", "next questions:",
];

/** Sprachneutrales Kennzeichen, das die Alltagsweisung ebenso erlaubt (ADR-0177, Form 2). */
const NEUTRAL = [">>", "→"];

/** Kurzes Kennwort, dann Doppelpunkt, dann mehrere durch Senkrechte getrennte Stücke — sprachneutral. */
const LABEL_FORM = /^[^|:\n]{2,40}:\s*\S.*\|/;

/** Eine Aufzählungszeile: Aufzählungszeichen oder Nummer, dann Text. */
const LIST_ITEM = /^\s*(?:[-*·+]|\d+[.)])\s+\S/;

/** Markdown-Schmuck am Zeilenanfang und -ende: Überschrift, Aufzählung, Fettdruck, Kursiv. */
function ohneSchmuck(line: string): string {
  return line
    .replace(/^\s*(?:#{1,6}|>)\s*/, "")
    .replace(/^\s*(?:[-*·+]|\d+[.)])\s+/, "")
    .replace(/^[_*]+/, "")
    .replace(/[_*]+\s*$/, "")
    .trim();
}

/** Kahle Kennzeichnung für sich: Überschrift oder Fettdruck, kurz, ohne eigene Vorschläge. */
function kahlerKennzeichner(line: string): boolean {
  const roh = line.trim();
  if (!(/^#{1,6}\s/.test(roh) || /^\*\*[^*]+\*\*$/.test(roh) || /^\*[^*]+\*$/.test(roh))) return false;
  const nackt = ohneSchmuck(roh);
  return nackt.length > 2 && nackt.length <= 40 && !nackt.includes("|");
}

/** Die Kennzeichnung der Vorschlagszeile: ihr Text im Original, oder null, wenn keine Zeile ist. */
function kennzeichnung(line: string): { ab: number; sicher: boolean } | null {
  const roh = line.trim();
  // Das neutrale Kennzeichen zuerst: der Markup-Schnitt unten frisst führende Winkelzeichen.
  for (const ken of NEUTRAL) {
    if (roh.startsWith(ken)) return { ab: roh.indexOf(ken) + ken.length, sicher: true };
  }
  const nackt = ohneSchmuck(roh);
  if (nackt === "") return null;
  const niedrig = nackt.toLocaleLowerCase();
  const verschiebung = roh.indexOf(nackt);
  for (const praefix of [...PREFIXES, ...NEUTRAL]) {
    if (niedrig.startsWith(praefix)) return { ab: verschiebung + niedrig.indexOf(praefix) + praefix.length, sicher: true };
  }
  if (LABEL_FORM.test(niedrig)) return { ab: verschiebung + niedrig.indexOf(":") + 1, sicher: false };
  return null;
}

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
  const piece = plainPhrase(
    raw
      .trim()
      .replace(/^[-*·+]\s+/, "")
      // Fettdruck, Kursiv und Code am Rand eines Stücks — das Modell schmückt seine Vorschläge.
      .replace(/^(?:\*\*|__|[*_`])+|(?:\*\*|__|[*_`])+$/g, "")
      .replace(/^["„]|["“]$/g, "")
      .trim(),
  );
  if (piece.length < 3 || piece.length > MAX_SUGGESTION_CHARS) return "";
  // Code, Verweise oder Markup sind keine Folgefragen in einer Alltagsfläche — am Rohstück
  // geprüft, sonst sieht der freigeräumte Text nach gewöhnlichen Worten aus.
  if (/[`<>]|https?:\/\//.test(raw)) return "";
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
  let Ende = lines.length - 1;
  while (Ende >= 0 && (lines[Ende] ?? "").trim() === "") Ende -= 1;
  if (Ende < 0) return { text, suggestions: [] };

  // Form 1: Kennzeichnung für sich, die Vorschläge darunter als Aufzählung.
  let von = Ende;
  const Stuecke: string[] = [];
  while (von >= 0 && LIST_ITEM.test(lines[von] ?? "")) {
    Stuecke.unshift(ohneSchmuck(lines[von] ?? ""));
    von -= 1;
  }
  const Kopf = Stuecke.length > 0 ? kennzeichnung(lines[von] ?? "") : null;
  if (Kopf !== null) return zusammen(text, lines, von, Ende, Stuecke, Kopf.sicher);

  // Form 2: die Vorschläge in der letzten Zeile, die Kennzeichnung eine Zeile darüber.
  if ((lines[Ende] ?? "").includes("|")) {
    let k = Ende - 1;
    while (k >= 0 && (lines[k] ?? "").trim() === "") k -= 1;
    if (k >= 0 && kahlerKennzeichner(lines[k] ?? "")) {
      return zusammen(text, lines, k, Ende, (lines[Ende] ?? "").split(/\s*[|;]\s*/g), kahlerKennzeichner(lines[k] ?? ""));
    }
  }

  // Form 3: Kennzeichnung und Vorschläge in ein und derselben Zeile.
  const line = (lines[Ende] ?? "").trim();
  if (line.length > MAX_LINE_CHARS) return { text, suggestions: [] };
  const Kopf2 = kennzeichnung(line);
  if (Kopf2 === null) return { text, suggestions: [] };
  return zusammen(text, lines, Ende, Ende, line.slice(Kopf2.ab).split(/\s*[|;]\s*/g), Kopf2.sicher);
}

function zusammen(text: string, lines: string[], von: number, bis: number, Stuecke: string[], sicher: boolean): SplitAnswer {
  // Was die Antwort selbst schon fragt, ist kein Vorschlag — es wäre dieselbe Frage zweimal.
  const body = [...lines.slice(0, von), ...lines.slice(bis + 1)].join("\n");
  const asked = normalize(body);
  const seen = new Set<string>();
  const suggestions = Stuecke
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
  if (suggestions.length === 0) {
    // Ein klares Kennzeichen ist Beweis genug: die Zeile gehört nicht in die Antwort, auch
    // wenn kein Stück als Vorschlag taugt (zu lang, zu kurz, Markup). Liegt die Kennzeichnung nur
    // in einer vagen Form, bleibt die Zeile stehen — sonst verschwindet echte Antwort.
    if (!sicher) return { text, suggestions: [] };
  }
  const rest = [...lines.slice(0, von), ...lines.slice(bis + 1)].join("\n").trimEnd();
  return { text: rest, suggestions };
}
