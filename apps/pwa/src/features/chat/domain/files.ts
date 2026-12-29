import { isCodePath, SessionArtifactSavedPayload, SessionArtifactsPayload } from "@ancientvoid/contracts";

/** Eine Datei, die mit einer Antwort entstanden ist. Mit `attachmentId` liegt sie dauerhaft beim Hub, sonst nur im Arbeitsordner. */
export interface ChatFile {
  name: string;
  path: string;
  bytes: number;
  image: boolean;
  attachmentId: string | null;
}

/** Was am Zugende gefunden wurde. Programmtext bleibt weg: Er ist Arbeit, kein Ergebnis. */
export function filesOf(payload: Record<string, unknown>): ChatFile[] {
  const found = SessionArtifactsPayload.safeParse(payload);
  if (!found.success) return [];
  return found.data.artifacts
    .filter((one) => one.origin === "named" || !isCodePath(one.path))
    .map(({ name, path, bytes, family, attachmentId }) => ({ name, path, bytes, image: family === "image", attachmentId: attachmentId ?? null }));
}

/** Die dauerhafte Kopie gehört zur jüngsten Datei dieses Namens; ältere Antworten behalten ihren Stand. */
export function markSaved(answers: readonly { files: ChatFile[] }[], payload: Record<string, unknown>): void {
  const saved = SessionArtifactSavedPayload.safeParse(payload);
  if (!saved.success) return;
  for (let i = answers.length - 1; i >= 0; i -= 1) {
    const file = answers[i]!.files.find((one) => one.path === saved.data.path);
    if (!file) continue;
    file.attachmentId ??= saved.data.attachmentId;
    return;
  }
}

const samePath = (a: string, b: string): boolean => a.replace(/^\.\//, "") === b.replace(/^\.\//, "");

export const fileAt = (files: readonly ChatFile[], path: string): ChatFile | null => files.find((one) => samePath(one.path, path)) ?? null;

const IMAGE = /!\[[^\]\n]*\]\(([^)\n]+)\)/g;

/** Als Karte steht nur, was die Antwort nicht schon als Bild zeigt. */
export function cardsOf(text: string, files: readonly ChatFile[]): ChatFile[] {
  const shown = [...text.matchAll(IMAGE)].map((hit) => {
    try {
      return decodeURIComponent(hit[1]!.trim());
    } catch {
      return hit[1]!.trim();
    }
  });
  return files.filter((file) => !shown.some((path) => samePath(path, file.path)));
}

/** „PDF“, „DOCX“ — die Endung sagt Laien mehr als ein Medientyp. */
export function fileKind(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : "";
}
