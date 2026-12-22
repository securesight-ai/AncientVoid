import { t } from "../../../shared/i18n/index.ts";
import { useRef, useState } from "preact/hooks";
import type { BrowserPick, BrowserStatus } from "@ancientvoid/contracts";
import { useBrowserPick } from "../application/use-browser-pick.ts";
import { useBrowserViewport } from "../application/use-browser-viewport.ts";
import { toViewportPoint } from "../domain/model.ts";
import { Button, Chip, EmptyState } from "../../../shared/ui/index.ts";
import { tBrowser } from "../i18n.ts";

export function BrowserViewport({
  sessionId,
  hostId,
  status,
  online,
  busy,
  onStatus,
  onError,
}: {
  sessionId: string;
  hostId: string | null;
  status: BrowserStatus | null;
  online: boolean;
  busy: boolean;
  onStatus: (s: BrowserStatus) => void;
  onError: (m: string) => void;
}) {
  const [mode, setMode] = useState<"operate" | "pick">("operate");
  const [pick, setPick] = useState<BrowserPick | null>(null);
  const [typed, setTyped] = useState("");
  const img = useRef<HTMLImageElement>(null);
  const isOpen = status?.state === "open";
  const { frame, act, pickAt, downloadScreenshot } = useBrowserViewport(sessionId, isOpen, onStatus, onError);

  const onImageClick = async (e: MouseEvent) => {
    const el = img.current;
    if (!el || !online) return;
    const rect = el.getBoundingClientRect();
    const point = toViewportPoint({ x: e.clientX, y: e.clientY }, rect, {
      width: el.naturalWidth,
      height: el.naturalHeight,
    });
    if (!point) return;
    if (mode === "pick") {
      const picked = await pickAt(point.x, point.y);
      if (picked) setPick(picked);
    } else await act({ type: "click", x: point.x, y: point.y });
  };

  if (!isOpen) return <EmptyState data-testid="browser-closed" text={tBrowser("browser.browser_closed")} />;
  return (
    <div>
      <div class="browser-tools">
        <label class="dim">
          <input type="radio" name="browser-mode" checked={mode === "operate"} onChange={() => setMode("operate")} />{" "}
          {tBrowser("browser.operate")}
        </label>
        <label class="dim">
          <input type="radio" name="browser-mode" checked={mode === "pick"} onChange={() => setMode("pick")} />{" "}
          {tBrowser("browser.select_element")}
        </label>
        <Chip disabled={!online} onClick={() => act({ type: "scroll", dy: -400 })} aria-label={tBrowser("browser.scroll_up")}>
          ↑
        </Chip>
        <Chip disabled={!online} onClick={() => act({ type: "scroll", dy: 400 })} aria-label={tBrowser("browser.scroll_down")}>
          ↓
        </Chip>
        {(["Enter", "Tab", "Escape", "Backspace"] as const).map((k) => (
          <Chip key={k} disabled={!online} onClick={() => act({ type: "press", key: k })}>
            {k}
          </Chip>
        ))}
        <Chip
          disabled={!frame}
          onClick={() => void downloadScreenshot()}
        >
          {tBrowser("browser.screenshot")}
        </Chip>
      </div>
      <form
        class="browser-type"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed) {
            void act({ type: "type", text: typed });
            setTyped("");
          }
        }}
      >
        <input
          aria-label={tBrowser("browser.type_text")}
          placeholder={tBrowser("browser.type_focused")}
          value={typed}
          disabled={!online || busy}
          maxLength={500}
          onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
        />
        <Button type="submit" disabled={!online || !typed}>
          {tBrowser("browser.tap")}
        </Button>
      </form>
      {frame ? (
        <img
          ref={img}
          class={mode === "pick" ? "browser-frame picking" : "browser-frame"}
          data-testid="browser-frame"
          src={frame.url}
          alt={`Browser: ${status?.title ?? status?.url ?? ""}`}
          onClick={onImageClick}
          draggable={false}
        />
      ) : (
        <div class="ui-empty">{tBrowser("browser.image_loading")}</div>
      )}
      {frame && (
        <div class="dim" data-testid="browser-frame-time">
          {tBrowser("browser.as_of")} {frame.at.toLocaleTimeString("de-DE")}
          {!online ? " (offline)" : ""}
        </div>
      )}
      {pick && <PickCard sessionId={sessionId} pick={pick} hostId={hostId} onDone={() => setPick(null)} />}
    </div>
  );
}

function PickCard({
  sessionId,
  pick,
  hostId,
  onDone,
}: {
  sessionId: string;
  pick: BrowserPick;
  hostId: string | null;
  onDone: () => void;
}) {
  const { note, shot, preview, msg, changeNote, changeShot, showPreview, send, toComposer } = useBrowserPick(sessionId, pick, hostId, onDone);
  return (
    <div class="browser-pick" data-testid="browser-pick">
      <div>
        <strong>{`<${pick.tag}>`}</strong> <span class="mono">{pick.selector}</span>
      </div>
      {pick.masked && (
        <div class="files-stale" role="status">
          {tBrowser("browser.secret_field")}
        </div>
      )}
      {pick.frame === "iframe" && <div class="dim">{tBrowser("browser.frame_only")}</div>}
      {pick.inShadowDom && <div class="dim">{tBrowser("browser.shadow_dom")}</div>}
      <div class="dim">
        {tBrowser("browser.source")} {pick.source ?? "nicht ermittelt (keine Source-Map ausgewertet)"}
      </div>
      {!pick.masked && pick.text && (
        <div class="dim">
          {tBrowser("browser.text_quote")}
          {pick.text}“
        </div>
      )}
      <input
        aria-label={tBrowser("browser.note_element")}
        placeholder={tBrowser("browser.what_change")}
        maxLength={2000}
        value={note}
        onInput={(e) => changeNote((e.target as HTMLInputElement).value)}
      />
      <label class="dim">
        <input
          type="checkbox"
          checked={shot}
          onChange={(e) => changeShot((e.target as HTMLInputElement).checked)}
        />{" "}
        {tBrowser("browser.attach_element_screenshot")}
      </label>
      <div class="file-tools">
        <Button
          data-testid="browser-feedback-preview"
          onClick={() => void showPreview()}
        >
          {tBrowser("browser.preview")}
        </Button>
        <Button
          data-testid="browser-pick-to-composer"
          onClick={toComposer}
        >
          {tBrowser("browser.into_composer")}
        </Button>
        <Button
          data-testid="browser-feedback-send"
          disabled={!preview}
          onClick={() => void send()}
        >
          {tBrowser("browser.send_session")}
        </Button>
        <Chip onClick={onDone}>{t("composer.discard")}</Chip>
      </div>
      {preview && (
        <pre class="file-text" data-testid="browser-feedback-prompt">
          {preview}
        </pre>
      )}
      {msg && (
        <div class="dim" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}
