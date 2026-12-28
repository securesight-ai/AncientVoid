/**
 * Chat-Fassade WP3 — Quellen.
 *
 * Eine Quelle ist in dieser Oberfläche **ein Link, den die Antwort selbst enthält**. Es werden
 * keine Quellen erfunden und keine Werkzeug-Ergebnisse zu Quellen umgedeutet (das bliebe M2).
 * Findet die Antwort keinen Link, gibt es keine Quellen-Pills — die Fläche zeigt dann schlicht
 * keine.
 */
export interface ChatSource {
  url: string;
  /** Der Linktext aus der Antwort, sonst die Domain — nie ein ausgedachtes Thema. */
  label: string;
  host: string;
}

/** Markdown-Links `[text](url)`, spitze `<https://…>` und nackte Links in einer Zeile. */
const MARKDOWN_LINK = /\[([^\]]{1,200})\]\((https?:\/\/[^)\s]{1,500})\)/g;
const ANGLE_LINK = /<(https?:\/\/[^>\s]{1,500})>/g;
// Ein nackter Link endet an Leerraum, an `)`, `>` oder an Satzzeichen (ein Punkt am Zeilenende
// gehört nicht zur Adresse — gemessen an Antworten, die Quellen als eigene Zeile nennen).
const BARE_LINK = /(?<![\w/"'`[\]])https?:\/\/[^\s<>"'`\[\])]{1,500}/g;

function hostOf(url: string): string {
  const withoutScheme = url.replace(/^https?:\/\//, "");
  const host = withoutScheme.split("/")[0] ?? "";
  return host.replace(/^www\./, "");
}

function cleanLabel(label: string, url: string): string {
  const oneLine = label.replace(/\s+/g, " ").trim();
  if (oneLine === "" || /^https?:\/\//i.test(oneLine)) return hostOf(url);
  return oneLine.length > 60 ? `${oneLine.slice(0, 59)}…` : oneLine;
}

/**
 * Die Links einer Antwort, in ihrer Reihenfolge, je URL genau einmal.
 * Nur http/https; ein Pfad ohne Protokoll ist keine Quelle.
 */
export function sourcesOf(answerText: string): ChatSource[] {
  const seen = new Set<string>();
  const sources: ChatSource[] = [];
  const add = (url: string, label: string): void => {
    const trimmed = url.replace(/[»,.;:!?]+$/, "");
    if (!/^https?:\/\//i.test(trimmed)) return;
    const key = trimmed.replace(/\/+$/, "");
    if (seen.has(key)) return;
    seen.add(key);
    sources.push({ url: trimmed, label: cleanLabel(label, trimmed), host: hostOf(trimmed) });
  };
  for (const match of answerText.matchAll(MARKDOWN_LINK)) add(match[2] ?? "", match[1] ?? "");
  for (const match of answerText.matchAll(ANGLE_LINK)) add(match[1] ?? "", "");
  for (const match of answerText.matchAll(BARE_LINK)) add(match[0] ?? "", "");
  return sources;
}
