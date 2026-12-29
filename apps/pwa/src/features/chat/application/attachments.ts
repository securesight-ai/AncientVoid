import { rejectPick } from "../domain/attachments.ts";
import type { ChatAttachmentPort, ChatAttachmentRef } from "./ports.ts";

/**
 * Chat-Fassade WP4 — Anhänge hochladen, bevor die Frage weggeschickt wird.
 *
 * Die Fläche reicht nur die_dateien_ weiter und bekommt das Ergebnis als Rückruf: warten,
 * verkettete Versprechen oder `catch` gehören nicht in die Präsentation (Wächter N25), sondern
 * hierher. Grund und Grenze prüft die Domäne, bevor überhaupt eine Bytes-Zeile geht.
 */
export interface ChatUploadResult {
  refs: ChatAttachmentRef[];
  failure: "empty_file" | "too_big" | "failed" | null;
}

export function uploadAttachments(
  port: ChatAttachmentPort,
  files: readonly File[],
  done: (result: ChatUploadResult) => void,
): void {
  if (files.length === 0) {
    done({ refs: [], failure: null });
    return;
  }
  void (async () => {
    const refs: ChatAttachmentRef[] = [];
    let failure: ChatUploadResult["failure"] = null;
    for (const file of files) {
      const bad = rejectPick({ name: file.name, mimeType: file.type, bytes: file.size });
      if (bad) {
        failure = bad;
        continue;
      }
      const out = await port.upload(file);
      if (out.ok) refs.push(out.ref);
      else failure = out.reason;
    }
    done({ refs, failure });
  })();
}

/**
 * Holt die Bildadresse eines Anhangs und reicht sie weiter. Ein Fehlschlag kommt als nichts an:
 * die Kennzeichnung des Anhangs bleibt stehen. Die Ablaufsteuerung liegt hier und nicht in der
 * Darstellung (Architekturzahl N25).
 */
export function attachmentPreview(
  src: (attachmentId: string) => Promise<string | null>,
  attachmentId: string,
  ready: (quelle: string | null) => void,
): Promise<void> {
  return src(attachmentId)
    .then((quelle) => ready(typeof quelle === "string" ? quelle : null))
    .catch(() => ready(null));
}
