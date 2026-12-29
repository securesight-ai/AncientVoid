import type { Http } from "../../../shared/session/http.ts";
import { createSessionAwareApi } from "./session-api.ts";

/**
 * Dateien und Bilder einer Unterhaltung für Flächen außerhalb der Session-Ansicht (Chat). Gibt es eine dauerhafte Kopie, gilt
 * sie: Der Arbeitsordner kann sich seit der Antwort geändert haben. Fehlt sie, kommt die Datei von dort.
 */
export function createConversationFiles(http: Http, fileHash: (sessionId: string, path: string) => string) {
  const api = createSessionAwareApi(http)(null);
  const url = (sessionId: string, path: string, attachmentId: string | null): Promise<string> => {
    const current = () => api.toolImageBlobUrl(`session=${encodeURIComponent(sessionId)}`, path);
    return attachmentId === null ? current() : api.attachmentUrl(attachmentId).catch(current);
  };
  return {
    url,
    attachmentUrl: (id: string): Promise<string> => api.attachmentUrl(id),
    hrefFor: fileHash,
    save: async (sessionId: string, file: { name: string; path: string; attachmentId: string | null }): Promise<void> => {
      const href = await url(sessionId, file.path, file.attachmentId);
      const link = document.createElement("a");
      link.href = href;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
    },
  };
}
