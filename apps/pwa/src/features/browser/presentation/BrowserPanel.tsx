import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { BrowserStatus, BrowserViewportName } from "@ancientvoid/contracts";
import { remoteHost } from "../../../shared/session/host.ts";
import { useBrowserFrame } from "../application/frame-context.ts";
import { useBrowserPanel } from "../application/use-browser-panel.ts";
import { Button, Chip, EmptyState } from "../../../shared/ui/index.ts";
import { BrowserTests } from "./BrowserTests.tsx";
import { BrowserViewport } from "./BrowserViewport.tsx";
import { tBrowser } from "../i18n.ts";

type Tab = "view" | "tests" | "log";

export function BrowserPanel({
  sessionId,
  label,
  hostId,
  onClose,
}: {
  sessionId: string | null;
  label: string | null;
  hostId: string | null;
  onClose: () => void;
}) {
  const { openPopout, shell } = useBrowserFrame();
  const [tab, setTab] = useState<Tab>("view");
  const remote = Boolean(remoteHost(hostId));
  const { status, setStatus, error, setError, busy, online, start, navigate, act, close } = useBrowserPanel(sessionId, remote);

  const head = (
    <div class="browser-head">
      <strong>{t("session.browser")}</strong>
      <span class="dim" data-testid="browser-context">
        {sessionId
          ? `Session „${label ?? sessionId.slice(0, 8)}“ · ${remote ? "andere Maschine" : "dieser Host"}`
          : "keine Session fokussiert"}
      </span>
      {sessionId && !remote && (
        <Chip
          aria-label={tBrowser("browser.browser_own_window")}
          title={t("session.in_own_window")}
          onClick={() => {
            // Dieselbe Grenze wie PhoneWindows: darunter ist ⧉ das Handy-Fenster.
            if (matchMedia("(max-width: 699px), (max-height: 520px)").matches) {
              shell.pinPhoneWindow();
              return;
            }
            void openPopout({
              kind: "browser",
              sessionId,
              ...(remoteHost(hostId) ? { hostId: remoteHost(hostId)! } : {}),
            });
          }}
        >
          ⧉
        </Chip>
      )}
      <Chip onClick={onClose} aria-label={tBrowser("browser.browser_close")}>
        ×
      </Chip>
    </div>
  );
  if (!sessionId)
    return (
      <aside class="browser-panel" data-testid="browser-panel">
        {head}
        <EmptyState text={tBrowser("browser.focus_session_first")} />
      </aside>
    );
  if (remote)
    return (
      <aside class="browser-panel" data-testid="browser-panel">
        {head}
        <div class="files-error" role="status">
          {tBrowser("browser.browser_host")}
        </div>
      </aside>
    );

  const isOpen = status?.state === "open";
  return (
    <aside class="browser-panel" data-testid="browser-panel" aria-label={tBrowser("browser.browser_workspace")}>
      {head}
      {status?.state === "unavailable" && (
        <div class="files-error" role="alert" data-testid="browser-unavailable">
          {tBrowser("browser.browser_unavailable")} {status.unavailableReason}
        </div>
      )}
      {error && (
        <div class="files-error" role="alert">
          {error}
        </div>
      )}
      {!online && (
        <div class="files-stale" role="status">
          {tBrowser("browser.offline_last")}
        </div>
      )}
      <div class="browser-bar">
        <UrlBar
          status={status}
          disabled={busy || !online}
          onOpen={(url) => start(url || undefined)}
          onNavigate={navigate}
        />
        {isOpen && (
          <>
            <Chip
              disabled={busy || !online || !status.canBack}
              aria-label={tBrowser("browser.back")}
              onClick={() => act({ type: "back" })}
            >
              ‹
            </Chip>
            <Chip
              disabled={busy || !online || !status.canForward}
              aria-label={tBrowser("browser.forward")}
              onClick={() => act({ type: "forward" })}
            >
              ›
            </Chip>
            <Chip
              disabled={busy || !online}
              aria-label={tBrowser("browser.reload")}
              onClick={() => act({ type: "reload" })}
            >
              ↻
            </Chip>
            <label class="dim" title={tBrowser("browser.host_window_size")}>
              {t("common.windows")}{" "}
              <select
                aria-label={tBrowser("browser.window_size")}
                value={status.viewport}
                disabled={busy || !online}
                onChange={(e) => act({ type: "viewport", preset: (e.target as HTMLSelectElement).value as BrowserViewportName })}
              >
                <option value="desktop">{tBrowser("browser.desktop_size")}</option>
                <option value="tablet">{tBrowser("browser.tablet_size")}</option>
                <option value="phone">{tBrowser("browser.narrow_size")}</option>
              </select>
            </label>
            <Chip onClick={() => close()}>{t("common.close")}</Chip>
          </>
        )}
      </div>
      {status && (
        <div class="dim" data-testid="browser-mode">
          {status.headless
            ? "Modus: unsichtbar (headless) — du siehst das Bild hier."
            : "Modus: sichtbares Chromium-Fenster auf dem Host — das Bild hier ist dasselbe Fenster."}
        </div>
      )}
      {status && status.allowedOrigins.length > 0 && (
        <div class="dim" data-testid="browser-origins">
          {tBrowser("browser.reachable")} {status.allowedOrigins.join(", ")}
        </div>
      )}
      {status && status.allowedOrigins.length === 0 && <div class="dim">{tBrowser("browser.no_shared_target")}</div>}
      <div class="browser-tabs" role="tablist">
        {(["view", "tests", "log"] as const).map((name) => (
          <Chip key={name} role="tab" aria-selected={tab === name} onClick={() => setTab(name)} active={tab === name}>
            {name === "view" ? "Ansicht" : name === "tests" ? "Tests" : `Konsole${status?.log.length ? ` (${status.log.length})` : ""}`}
          </Chip>
        ))}
      </div>
      {tab === "view" && (
        <BrowserViewport
          sessionId={sessionId}
          hostId={remoteHost(hostId)}
          status={status}
          online={online}
          busy={busy}
          onStatus={setStatus}
          onError={setError}
        />
      )}
      {tab === "tests" && <BrowserTests sessionId={sessionId} online={online} />}
      {tab === "log" && (
        <ul class="browser-log" data-testid="browser-log">
          {(status?.log ?? []).map((l, k) => (
            <li key={k} class={`log-${l.kind}`}>
              <span class="dim">{l.kind}</span> {l.text}
            </li>
          ))}
          {(status?.log.length ?? 0) === 0 && <li class="dim">{tBrowser("browser.no_errors")}</li>}
        </ul>
      )}
    </aside>
  );
}

function UrlBar({
  status,
  disabled,
  onOpen,
  onNavigate,
}: {
  status: BrowserStatus | null;
  disabled: boolean;
  onOpen: (url: string) => void;
  onNavigate: (url: string) => void;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    if (status?.url) setText(status.url);
  }, [status?.url]);
  return (
    <form
      class="browser-url"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onNavigate(text.trim());
        else onOpen("");
      }}
    >
      <input
        aria-label={tBrowser("browser.address")}
        placeholder={tBrowser("browser.path_or_port")}
        value={text}
        disabled={disabled}
        onInput={(e) => setText((e.target as HTMLInputElement).value)}
      />
      <Button type="submit" disabled={disabled}>
        {status?.state === "open" ? "Gehe zu" : "Browser starten"}
      </Button>
    </form>
  );
}
