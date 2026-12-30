import { useEffect, useState } from "preact/hooks";
import { attachmentLabel } from "../domain/attachments.ts";
import { attachmentPreview } from "../application/attachments.ts";
import { tChat } from "../i18n.ts";

/** Ein Bild, das sich ansehen lässt. */
export type ZeigeBild = (image: { url: string; name: string }) => void;

/**
 * Chat-Fassade — ein Anhang einer Frage.
 *
 * Ein Bild zeigt sich als kleine Vorschau und öffnet sich beim Tippen in der Großansicht derselben
 * Unterhaltung — mit Speichern-Knopf, ohne dass die Fläche wechselt. Ein Dokument bleibt ein Sprung
 * zum Anhang. Holt die Bildvorschau sich nicht (kein Netz, kein Bild, ein Fehler), bleibt die
 * Kennzeichnung stehen — nichts verschwindet, nichts hängt.
 */
export function AttachmentChip({
  chip,
  href,
  src,
  onShow,
}: {
  chip: { id: string; name: string; mimeType: string; bytes: number };
  href: string | null;
  src?: ((attachmentId: string) => Promise<string | null>) | undefined;
  /** Bild in der Großansicht dieser Unterhaltung zeigen — Pflicht, sonst fiele der Klick stumm in die klassische Ansicht zurück. */
  onShow: ZeigeBild;
}) {
  const [vorschau, setVorschau] = useState<string | null>(null);
  const istBild = chip.mimeType.startsWith("image/");
  const sprung = href;
  useEffect(() => {
    if (!istBild || !src) return;
    let gilt = true;
    void attachmentPreview(src, chip.id, (quelle) => {
      if (gilt && quelle !== null) setVorschau(quelle);
    });
    return () => {
      gilt = false;
    };
  }, [istBild, chip.id, src]);
  const text = attachmentLabel({ name: chip.name, mimeType: chip.mimeType, bytes: chip.bytes });
  if (istBild && vorschau !== null) {
    return (
      <button
        class="chat-chip chat-attach chat-attach-mit-vorschau"
        type="button"
        title={chip.mimeType}
        aria-label={tChat("chat.image_open", { name: chip.name })}
        data-testid="chat-attach-open"
        onClick={() => onShow({ url: vorschau, name: chip.name })}
      >
        <img class="chat-attach-vorschau" src={vorschau} alt="" loading="lazy" />
        <span>{text}</span>
      </button>
    );
  }
  if (sprung === null) return <span class="chat-chip">{text}</span>;
  return (
    <a class={`chat-chip chat-attach${vorschau !== null ? " chat-attach-mit-vorschau" : ""}`} href={sprung} title={chip.mimeType} data-testid="chat-attach">
      {vorschau !== null ? <img class="chat-attach-vorschau" src={vorschau} alt="" loading="lazy" /> : null}
      <span>{text}</span>
    </a>
  );
}
