import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { FileLinkContext } from "../../../shared/ui/Markdown.tsx";
import type { ChatFilesPort } from "../application/frame.ts";
import type { ChatFilesView, ChatShownImage } from "../application/use-chat-files.ts";
import { formatBytes } from "../domain/attachments.ts";
import { fileAt, fileKind, type ChatFile } from "../domain/files.ts";
import { tChat } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";

const baseName = (path: string): string => path.split("/").pop() || path;

/** Ein Bild in der Antwort: antippen vergrößert, der kleine Knopf in der Ecke speichert. */
function ChatImage({ url, name, alt, onShow }: { url: string; name: string; alt: string; onShow(image: ChatShownImage): void }) {
  return (
    <span class="chat-image">
      <button class="chat-image-open" type="button" aria-label={tChat("chat.image_open", { name: alt || name })} onClick={() => onShow({ url, name })}>
        <img class="md-bild" src={url} alt={alt} loading="lazy" decoding="async" data-testid="chat-image" />
      </button>
      <a class="chat-image-save" href={url} download={name} aria-label={tChat("chat.file_save_name", { name })} title={tChat("chat.file_save")}>
        <ChatIcon name="download" />
      </a>
    </span>
  );
}

/** Wie Pfade und Bilder einer Antwort im Chat lebendig werden: Links speichern, Bilder vergrößern. */
export function chatFileLinks(sessionId: string, port: ChatFilesPort, files: readonly ChatFile[], view: ChatFilesView, onShow: (image: ChatShownImage) => void): FileLinkContext {
  return {
    sessionId,
    hrefFor: (path) => port.hrefFor(sessionId, path),
    onOpen: (path) => view.save(fileAt(files, path) ?? { name: baseName(path), path, attachmentId: null }),
    imageSrc: (path) => port.url(sessionId, path, fileAt(files, path)?.attachmentId ?? null),
    anhangSrc: (id) => port.attachmentUrl(id),
    renderImage: ({ url, path, alt }) => <ChatImage url={url} name={path === null ? alt || tChat("chat.image") : baseName(path)} alt={alt} onShow={onShow} />,
  };
}

/** Eine fertige Datei: Name, Art, Größe und ein Knopf. Die ganze Karte speichert. */
export function ChatFileCards({ files, view }: { files: readonly ChatFile[]; view: ChatFilesView }) {
  if (files.length === 0) return null;
  return (
    <div class="chat-files">
      {files.map((file) => (
        <button class="chat-file" type="button" key={file.path} data-testid="chat-file" disabled={view.busy === file.path} aria-label={tChat("chat.file_save_name", { name: file.name })} onClick={() => view.save(file)}>
          <span class="chat-file-icon" aria-hidden="true"><ChatIcon name={file.image ? "image" : "summarize"} /></span>
          <span class="chat-file-text">
            <span class="chat-file-name">{file.name}</span>
            <span class="chat-file-meta" role="status">
              {view.failed === file.path ? tChat("chat.file_gone") : view.busy === file.path ? tChat("chat.file_loading") : [fileKind(file.name), formatBytes(file.bytes)].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span class="chat-file-save"><ChatIcon name="download" /><span>{tChat("chat.file_save")}</span></span>
        </button>
      ))}
    </div>
  );
}

/** In der Großansicht: erst passt das Bild ganz auf den Schirm, ein Tipp zeigt die getippte Stelle groß genug zum Lesen. */
export function ChatZoomImage({ image }: { image: ChatShownImage }) {
  const [zoomed, setZoomed] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const spot = useRef({ x: 0.5, y: 0 });
  useLayoutEffect(() => {
    const el = stage.current;
    if (el && zoomed) el.scrollTo(spot.current.x * el.scrollWidth - el.clientWidth / 2, spot.current.y * el.scrollHeight - el.clientHeight / 2);
  }, [zoomed]);
  const toggle = (e: MouseEvent): void => {
    const box = e.currentTarget instanceof Element ? e.currentTarget.querySelector("img")?.getBoundingClientRect() : undefined;
    // Mit der Tastatur gibt es keine Stelle: dann oben in der Mitte.
    spot.current = box && e.detail > 0 ? { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height } : { x: 0.5, y: 0 };
    setZoomed((now) => !now);
  };
  return (
    <div class={`chat-zoom${zoomed ? " is-zoomed" : ""}`} ref={stage}>
      <button type="button" aria-pressed={zoomed} aria-label={tChat(zoomed ? "chat.image_fit" : "chat.image_zoom")} onClick={toggle}>
        <img src={image.url} alt={image.name} data-testid="chat-zoom-image" />
      </button>
    </div>
  );
}
