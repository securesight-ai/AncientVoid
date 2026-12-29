import { useEffect, useState } from "preact/hooks";
import { attachmentLabel } from "../domain/attachments.ts";

/**
 * Chat-Fassade — ein Anhang einer Frage.
 *
 * Ein Bild zeigt sich als kleine Vorschau, ein Dokument als Kennzeichnung; beides ist ein Sprung
 * zum Anhang, damit jemand ihn in Ruhe ansehen kann. Holt die Bildvorschau sich nicht (kein Netz,
 * kein Bild, ein Fehler), bleibt die Kennzeichnung stehen — nichts verschwindet, nichts hängt.
 */
export function AttachmentChip({
  chip,
  href,
  src,
}: {
  chip: { id: string; name: string; mimeType: string; bytes: number };
  href: string | null;
  src?: ((attachmentId: string) => Promise<string | null>) | undefined;
}) {
  const [vorschau, setVorschau] = useState<string | null>(null);
  const istBild = chip.mimeType.startsWith("image/");
  const sprung = href;
  useEffect(() => {
    if (!istBild || !src) return;
    let gilt = true;
    void src(chip.id)
      .then((quelle) => {
        if (gilt && typeof quelle === "string") setVorschau(quelle);
      })
      .catch(() => undefined);
    return () => {
      gilt = false;
    };
  }, [istBild, chip.id, src]);
  const text = attachmentLabel({ name: chip.name, mimeType: chip.mimeType, bytes: chip.bytes });
  if (sprung === null) return <span class="chat-chip">{text}</span>;
  return (
    <a class={`chat-chip chat-attach${vorschau !== null ? " chat-attach-mit-vorschau" : ""}`} href={sprung} title={chip.mimeType} data-testid="chat-attach">
      {vorschau !== null ? <img class="chat-attach-vorschau" src={vorschau} alt="" loading="lazy" /> : null}
      <span>{text}</span>
    </a>
  );
}
