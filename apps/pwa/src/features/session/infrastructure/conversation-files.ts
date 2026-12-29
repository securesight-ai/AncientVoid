import type { Http } from "../../../shared/session/http.ts";
import type { FileLinkContext } from "../../../shared/ui/Markdown.tsx";
import { createSessionAwareApi } from "./session-api.ts";

/**
 * Dateien und Bilder einer Unterhaltung für Flächen außerhalb der Session-Ansicht (Chat): derselbe Weg wie in der
 * klassischen Ansicht. Schlägt ein Abruf fehl, zeigt `Markdown` den Pfad mit einem Hinweis.
 */
export function createConversationFiles(http: Http, fileHash: (sessionId: string, path: string) => string): (sessionId: string) => FileLinkContext {
  const api = createSessionAwareApi(http)(null);
  return (sessionId) => ({
    sessionId,
    hrefFor: (path) => fileHash(sessionId, path),
    onOpen: (path) => { location.hash = fileHash(sessionId, path); },
    imageSrc: (path) => api.toolImageBlobUrl(`session=${encodeURIComponent(sessionId)}`, path),
    anhangSrc: (id) => api.attachmentUrl(id),
  });
}
