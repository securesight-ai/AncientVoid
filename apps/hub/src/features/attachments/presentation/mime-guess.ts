/**
 * EPIC-P106 T106.57: die Attachments-Routen brauchten den Mime-Rat der Code-Fläche
 * (damals `core`). Flächen importieren keine Flächen, und `app.ts` darf keine
 * Flächenoberfläche importieren — bis die Plattform-Trennung in M4 eine gemeinsame
 * Stelle erlaubt, rät diese Fläche selbst (AGENTS: „bis dahin im Feature kopieren“).
 * Gespiegelt ist nur, was der Port `MimeGuess` braucht: die Mime-Zeile. ACHTUNG:
 * die Tabelle spiegelt `apps/hub/src/features/code/infrastructure/explorer.ts`;
 * wer eine Erweiterung aufnimmt, zieht dort nach.
 */
import type { MimeGuess } from "../application/ports.ts";

const MIME: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".webp": "image/webp", ".avif": "image/avif", ".bmp": "image/bmp", ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".flac": "audio/flac",
  ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
};

/** Rate aus der Endung; unbekannt bleibt Oktettstrom — nichts wird erraten. */
export const guessMime: MimeGuess = (path) => {
  const dot = path.lastIndexOf(".");
  const mime = dot >= 0 ? MIME[path.slice(dot).toLowerCase()] : undefined;
  return { mime: mime ?? "application/octet-stream" };
};
