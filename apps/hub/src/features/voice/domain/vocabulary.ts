/**
 * EPIC-P112 T112.144: Wortschatz der Spracherkennung — rein, kein node:path (domain-rein).
 */

/**
 * Letzter Pfadbestandteil wie `path.win32.basename`: ein Laufwerksbuchstabe ist Wurzel, kein Name.
 * Algorithmus 1:1 aus Node.js `lib/path.js` (`win32.basename`), MIT-Lizenz, © Node.js Contributors.
 */
function baseName(path: string): string {
  let start = 0;
  let end = -1;
  let matchedSlash = true;
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const code = path.charCodeAt(i);
    if (code === 47 || code === 92) {
      if (!matchedSlash) {
        start = i + 1;
        break;
      }
    } else if (end === -1) {
      matchedSlash = false;
      end = i + 1;
    }
  }
  if (end === -1) return "";
  const root = path.charCodeAt(0);
  if (start === 0 && end >= 2 && ((root >= 65 && root <= 90) || (root >= 97 && root <= 122)) && path.charCodeAt(1) === 58) start = 2;
  return path.slice(start, end);
}

/** Project-name vocabulary for STT matching (directory names, capped at 40). */
export function projectVocabulary(paths: readonly string[]): string {
  const names = [...new Set(paths.map((p) => baseName(p)).filter((n) => n.length > 1))];
  return names.slice(0, 40).join(", ");
}

/** Whisper-Prompt: die konfigurierten Wörter plus die Projektnamen. */
export function whisperPrompt(vocabulary: string, projectNames: string): string {
  return [vocabulary, projectNames].filter(Boolean).join(" ");
}

/** `speech_contexts` der Streaming-Erkennung: kommagetrennt, getrimmt, höchstens 50 Phrasen. */
export function speechPhrases(vocabulary: string, projectNames: string): string[] {
  return [vocabulary, projectNames].filter(Boolean).join(",").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50);
}
