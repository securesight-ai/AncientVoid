import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { BrowserAction, BrowserPick, BrowserStatus } from "@ancientvoid/contracts";
import { useBrowserFrame } from "../application/frame-context.ts";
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
  const { api } = useBrowserFrame();
  const [frame, setFrame] = useState<{ url: string; at: Date } | null>(null);
  const [mode, setMode] = useState<"operate" | "pick">("operate");
  const [pick, setPick] = useState<BrowserPick | null>(null);
  const [typed, setTyped] = useState("");
  const img = useRef<HTMLImageElement>(null);
  const isOpen = status?.state === "open";

  useEffect(() => {
    if (!isOpen) {
      setFrame(null);
      return;
    }
    let alive = true;
    let last: string | null = null;
    const tick = async () => {
      if (!alive || document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const url = await api.browserFrame(sessionId);
        if (!alive) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          if (last) URL.revokeObjectURL(last);
          last = url;
          setFrame({ url, at: new Date() });
        }
      } catch {
        /* nächster Tick; Offline-Zustand zeigt das letzte Bild */
      }
    };
    void tick();
    const timer = setInterval(tick, 500);
    return () => {
      alive = false;
      clearInterval(timer);
      if (last) URL.revokeObjectURL(last);
    };
  }, [sessionId, isOpen]);

  const act = (action: BrowserAction) =>
    api
      .browserAction(sessionId, action)
      .then(onStatus)
      .catch((err) => onError(err instanceof Error ? err.message : "Aktion fehlgeschlagen"));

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
      try {
        setPick(await api.browserPick(sessionId, point.x, point.y));
      } catch (err) {
        onError(err instanceof Error ? err.message : "Auswahl fehlgeschlagen");
      }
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
          onClick={async () => {
            const u = await api.browserBlobUrl(`/api/sessions/${sessionId}/browser/screenshot`);
            const a = document.createElement("a");
            a.href = u;
            a.download = "browser.png";
            a.click();
            setTimeout(() => URL.revokeObjectURL(u), 10_000);
          }}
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
  const { api, shell, openContent: openWorkspaceContent } = useBrowserFrame();
  const [note, setNote] = useState("");
  const [shot, setShot] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const input = { pick, note, includeScreenshot: shot };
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
        onInput={(e) => {
          setNote((e.target as HTMLInputElement).value);
          setPreview(null);
        }}
      />
      <label class="dim">
        <input
          type="checkbox"
          checked={shot}
          onChange={(e) => {
            setShot((e.target as HTMLInputElement).checked);
            setPreview(null);
          }}
        />{" "}
        {tBrowser("browser.attach_element_screenshot")}
      </label>
      <div class="file-tools">
        <Button
          data-testid="browser-feedback-preview"
          onClick={() =>
            api
              .browserFeedbackPreview(sessionId, input)
              .then((r) => setPreview(r.prompt))
              .catch((e) => setMsg(e instanceof Error ? e.message : "Vorschau fehlgeschlagen"))
          }
        >
          {tBrowser("browser.preview")}
        </Button>
        <Button
          data-testid="browser-pick-to-composer"
          onClick={() => {
            // EPIC-P43.5 T43.5-1: Befund als Quellenchip — Vorschau im Composer, bewusstes Senden.
            shell.addSource(sessionId, {
              id: `test:${pick.selector}`,
              kind: "test",
              label: `Browser-Element <${pick.tag}> ${pick.selector}`,
              excerpt: note.trim() || pick.text || null,
              hash: shell.browserHash(sessionId),
            });
            setMsg("Als Quelle im Composer — dort prüfen und mit dem nächsten Absenden mitgeben.");
            onDone();
            openWorkspaceContent({ sessionId, ...(hostId ? { hostId } : {}), content: { kind: "session", tab: "chat" } });
          }}
        >
          {tBrowser("browser.into_composer")}
        </Button>
        <Button
          data-testid="browser-feedback-send"
          disabled={!preview}
          onClick={() =>
            api
              .browserFeedbackSend(sessionId, { ...input, operationId: crypto.randomUUID() })
              .then(() => {
                setMsg("Gesendet.");
                onDone();
              })
              .catch((e) => setMsg(e instanceof Error ? e.message : "Senden fehlgeschlagen"))
          }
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
