import { AccessProposalDialog } from "../features/access/presentation/AccessProposalDialog.tsx";
import { SecretHoldDialog } from "../features/access/presentation/SecretHoldDialog.tsx";
import { wirePwaFrame } from "./wire-frame.ts";
import { WIDE, useWideStabil } from "./use-wide-stabil.ts";
import { TokenGate } from "./TokenGate.tsx";
import { bootPaint } from "./boot-paint.ts";
import { installiereTastaturSchutz } from "../shared/session/tastatur-schutz.ts";
import { useMedia } from "./use-media.ts";
import { popView } from "./nav-history.ts";
import { TooltipLayer } from "./Tooltip.tsx";
import { render } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { ChatView, useChatSurface } from "./ChatView.tsx";
import { App } from "./App.tsx";
import { SessionTail } from "../features/session/presentation/SessionTail.tsx";
import { getToken, setToken } from "../shared/session/token.ts";
import { isAuthError } from "../shared/session/http.ts";
import { remoteHost, setSelfHostId } from "../shared/session/host.ts";
import { hubApi, hostApi, type SessionRecord } from "./api.ts";
import {
  pushSupport, readPrefs,
  resyncPush,
  subscribeThisDevice,
  unsubscribeThisDevice,
  writePrefs,
} from "./push.ts";
import { CommandBar } from "../features/commands/index.ts";
import { pageHash } from "./route.ts";
import { sessionHash } from "./route.ts";
import { MissingSessionNote } from "./MissingSessionNote.tsx";
import { AttachmentRouteView } from "../features/attachments/presentation/AttachmentRouteView.tsx";
import { registerShortcut } from "./shortcut-registry.ts";
import { CheatSheet } from "./CheatSheet.tsx";
import { installShortcutHints } from "./shortcut-hint.ts";
import {
  SOUND_OPTIONS,
  installSoundUnlock,
  loadSoundSettings,
  saveSoundSettings,
  soundPlayer,
} from "./audio.ts";
import { installSoundLeader, soundLeader } from "./sound-leader.ts";
import { installLinkPolicy } from "./link-policy.ts";
import { copyImageIntoSystem, copyIntoShelf, copyTextIntoSystem } from "./clipboard-copy.ts";
import { clipboardShelfPort, openClipboardShelf } from "./clipboard-shelf.ts";
const { Providers, chat } = wirePwaFrame({
  copyText: (text) => copyIntoShelf(text, "text"), accessCopyPath: (text) => copyIntoShelf(text, "eintrag"), discoveryCopyId: (text) => copyIntoShelf(text, "kennung"),
  registerShortcut, hostApi, openClipboardShelf,
  clipboard: { shelf: clipboardShelfPort, copy: { copyImageIntoSystem, copyTextIntoSystem } },
  settingsSound: {
    SOUND_OPTIONS, loadSoundSettings, saveSoundSettings,
    preview: (category, variant) => soundPlayer.preview(category, variant), playCategory: (category) => soundLeader() && soundPlayer.playCategory(category),
  },
  settingsPushDevice: { pushSupport, readPrefs, writePrefs, subscribeThisDevice, unsubscribeThisDevice },
});
import { t } from "../shared/i18n/index.ts";
import { captureShareTarget, storeShareInbox } from "./share-inbox.ts";
import { NotificationCenter } from "../features/notifications/presentation/NotificationCenter.tsx";
import { TileWorkspace } from "./workspace/TileWorkspace.tsx";
import { PhoneWindowStage } from "./windows/PhoneWindows.tsx";
import { getHubStatus } from "./shell/hub-status.ts";
import { preloadTerminalWhenIdle } from "./preload-terminal.ts";
import { rememberSession } from "./shell/last-session.ts";
import { FilesLayer } from "../features/files/presentation/FilesLayer.tsx";
import { BrowserLayer } from "../features/browser/presentation/BrowserLayer.tsx";
import { DeviceLayer } from "../features/devices/presentation/DeviceLayer.tsx";
import { SessionsLayer } from "./shell/SessionsLayer.tsx";
import { RestoreBar } from "./windows/RestoreBar.tsx";
import { PopoutShell } from "./windows/PopoutShell.tsx";
import { isPopoutWindow } from "./windows/windows.ts";
import { openPopout } from "./windows/windows.ts";
import { openLayer } from "./layers.ts";
import { forgetDetached } from "./workspace/tiles.ts";
import { visibleTiles } from "./workspace/tiles.ts";
import { tileWindowTarget } from "./windows/protocol.ts";
import { NewSessionModal } from "../features/new-session/presentation/NewSessionModal.tsx";
import { WiredNyxFab } from "./wire-nyx.ts";
import "./styles/index.css";
import { Button } from "../shared/ui/index.ts";
import { ClipboardShelf } from "../features/clipboard/presentation/ClipboardShelf.tsx";
import { tileNumbers } from "./tile-numbers.ts";
import { tileRefOf } from "./tile-ref.ts";
import { useAppBoot } from "./use-app-boot.ts";
import { useHashRoute } from "./use-hash-route.ts";
import { useOpenFromList } from "./use-open-from-list.ts";
import { usePopoutWindows } from "./use-popout-windows.ts";
import { useRestoreLayout } from "./use-restore-layout.ts";
import { useRouteTile } from "./use-route-tile.ts";
import { SHELL_INTEREST, useHubPoll } from "./hub-poll.ts";
import { ConnectionBadge } from "./shell/ConnectionBadge.tsx";
import { isSessionTile } from "./desks/desks.ts";
import { DeskMoveMenu } from "./desks/DeskMoveMenu.tsx";
import { DeskRestore } from "./desks/DeskRestore.tsx";
import { useDesks } from "./desks/use-desks.ts";
import { useKeyActions } from "./use-key-actions.ts";
import { useViewShortcuts } from "./use-view-shortcuts.ts";
import { useWorkspace } from "./use-workspace.ts";
bootPaint({
  installShortcutHints,
  installSoundUnlock,
  installLinkPolicy,
  copyIntoShelf,
  openClipboardShelf,
});
function Main() {
  const { ready, setReady, gateError, becomeReady } = useAppBoot({ hubApi, resyncPush, getToken, isAuthError, setSelfHostId });
  useHubPoll(SHELL_INTEREST, ready);
  const { route, setRoute, attachmentView, letzterHash } = useHashRoute<SessionRecord>({ ready, hostApi });

  // BUG-0445: nicht `useMedia(WIDE)` — die Bildschirmtastatur schrumpft den
  // Layout-Viewport unter die 521-px-Schwelle und riss sonst bei jedem Tipp den
  // ganzen Baum unter #app weg (siehe use-wide-stabil.ts).
  const wide = useWideStabil(WIDE);
  const filesWide = useMedia("(min-width: 1280px)");

  const { ws, changeWorkspace, latest, listCollapsed, toggleListCollapsed } = useWorkspace({ letzterHash });
  useRestoreLayout(latest);
  const { popoutNotice, retryPopout, popoutTile, setPopoutNotice, blockedNotice, noteBlocked } = usePopoutWindows(latest);
  const { openDesk, moveTile } = useDesks(latest, noteBlocked);
  const openFromList = useOpenFromList<SessionRecord>({ ws, changeWorkspace, setRoute });
  const openPhone = (session: SessionRecord, opts?: { seq?: number }) => {
    rememberSession(tileRefOf(session));
    // Mit Fundstelle trägt die Adresse den Anker: der Sitzungsfilter in der Übersicht öffnet so nach Inhalt.
    location.hash = sessionHash(session.id, remoteHost(session.hostId), opts?.seq);
    if (opts?.seq === undefined) setRoute({ view: "tail", session });
  };
  useRouteTile({ latest, wide, route });
  const browserHashOpen = useRef(false);
  // EPIC-P119 T119.6: am Handy öffnet `#/sessions/<id>/browser` den Layer, sobald die Adresse ihn trägt.
  useEffect(() => {
    const want = !wide && route.view === "tail" && Boolean(route.browser);
    if (want && !browserHashOpen.current) openLayer("browser");
    browserHashOpen.current = want;
  }, [wide, route]);

  // EPIC-P23 T23.1: a deep link or a reload on a session counts as "worked in last", too.
  useEffect(() => {
    if (route.view === "tail") rememberSession(tileRefOf(route.session));
  }, [route]);
  useViewShortcuts();
  useKeyActions({ wide, latest, openSession: wide ? openFromList : openPhone, toggleList: toggleListCollapsed });

  const { chatStatus, chatEntry } = useChatSurface(chat, route, ready);
  if (!ready) {
    return <TokenGate onReady={() => void becomeReady()} rejected={gateError} deps={{ getToken, setToken, verifyToken: () => hubApi.adapters() }} />;
  }

  if (route.view === "chat") return <ChatView status={chatStatus} sessionId={route.sessionId ?? null} seq={route.seq ?? null} />;
  const tileNos = tileNumbers(ws);
  return (
    <>
      <TooltipLayer />
      {/* EPIC-P64: die Desktop-Liste hat ihre eigene Glocke. Am Tablet und
       * bei eingeklappter Liste sitzt sie in der Fensterecke. */}
      {wide ? (listCollapsed ? <NotificationCenter corner /> : null) : route.view !== "list" && <NotificationCenter />}
      <ConnectionBadge />
      <CommandBar />
      <ClipboardShelf />
      <CheatSheet />
      {wide && (
        <RestoreBar
          ws={ws}
          sessions={getHubStatus().sessions}
          onOpen={(ref) => {
            const target = tileWindowTarget(ref);
            if (!target) return;
            void openPopout(target).then((result) => {
              if (result === "blocked") setPopoutNotice(blockedNotice);
            });
          }}
          onDiscard={(refs) => changeWorkspace(refs.reduce((acc, ref) => forgetDetached(acc, ref), ws))}
        />
      )}
      {wide && <DeskRestore onBlocked={() => setPopoutNotice(blockedNotice)} />}
      {popoutNotice && (
        <div class="popout-notice" role="alert">
          {popoutNotice}{" "}
          {retryPopout && (
            <Button
              onClick={() => {
                setPopoutNotice("");
                retryPopout();
              }}
            >
              {t("common.open_window")}
            </Button>
          )}{" "}
          <button type="button" class="link-btn" onClick={() => setPopoutNotice("")}>
            {t("common.close")}
          </button>
        </div>
      )}
      {route.view === "list" && route.missing && (
        <MissingSessionNote reason={route.missing.reason} onClose={() => (location.hash = "#/")} />
      )}
      {wide ? (
        // T8.5 (AC-P8-6): from 1280 px list and session side by side.
        <div class={`split${listCollapsed ? " list-collapsed" : ""}`}>
          <aside class="split-list">
            <App wide focused={visibleTiles(ws)[ws.focus] ?? null} onOpen={openFromList} ready={() => setReady(false)} page={route.view === "list" ? route.page : "dashboard"} bell={!listCollapsed} tileNos={tileNos} chatEntry={chatEntry} {...(route.view === "list" && route.vaultFile ? { vaultFile: route.vaultFile } : {})} />
          </aside>
          <section class="split-detail">
            {/* EPIC-P18: up to four sessions as tiles. */}
            <div class="tile-host">
            <TileWorkspace
              onSwitchToken={() => setReady(false)}
              listCollapsed={listCollapsed}
                onToggleList={toggleListCollapsed}
              ws={ws}
              onChange={changeWorkspace}
              deskMenu={<DeskMoveMenu disabled={!isSessionTile(visibleTiles(ws)[ws.focus] ?? null)} onMove={(desk) => moveTile(ws.focus, desk)} onNew={() => void openDesk(ws.focus)} />}
              onPopout={(index, drop) => void popoutTile(index, drop)}
              onNavigate={(page) => {
                location.hash = pageHash(page);
              }}
            />
            </div>

          </section>
          <FilesLayer wide={filesWide} focusedSessionId={visibleTiles(ws)[ws.focus]?.sessionId ?? null} />
        </div>
      ) : (
        <PhoneWindowStage>
      {route.view !== "tail" ? (
        <App bell
          onOpen={openPhone}
          ready={() => setReady(false)}
          page={route.view === "app" ? "dashboard" : route.page} chatEntry={chatEntry}
          {...(route.view === "app" ? { app: route.appId } : {})}
          {...(route.view === "list" && route.vaultFile ? { vaultFile: route.vaultFile } : {})}
          vaultTab={route.view === "list" ? route.vaultTab ?? "notizen" : "notizen"}
          statTab={route.view === "list" ? route.statTab ?? null : null}
        />
      ) : (
        // T1.6-3: one callback back into the list, optionally landing on a
        // specific dock page — "Übersicht ist aus jedem Kontext heraus mit
        // einem Tap erreichbar" applies to Neue Session/Einstellungen too.
        // BUG-0024: keyed by id — a link from one session to another must
        // not keep the first session's events, filter or reply draft.
        <>
          <SessionTail
            key={route.session.id}
            session={route.session}
            {...(route.code ? { initialCode: route.code } : {})}
            {...(route.view === "tail" && route.seq !== undefined ? { initialSeq: route.seq } : {})}
            {...(route.view === "tail" && route.tab ? { initialTab: route.tab, ...(route.file ? { initialFile: route.file } : {}) } : {})}
            onNavigate={(page) => {
              location.hash = pageHash(page);
            }}
          />
        </>
      )}
        </PhoneWindowStage>
      )}
      <SessionsLayer {...(wide ? { ws } : {})} onOpen={wide ? openFromList : openPhone} />
      {!wide && <FilesLayer wide={false} focusedSessionId={route.view === "tail" ? route.session.id : null} />}
      {!wide && (
        <BrowserLayer
          focusedSessionId={route.view === "tail" ? route.session.id : null}
          hashOpen={route.view === "tail" && Boolean(route.browser)}
          onCloseHash={() => {
            if (route.view === "tail" && route.browser) location.hash = sessionHash(route.session.id, remoteHost(route.session.hostId));
          }}
        />
      )}
      {!wide && <DeviceLayer focusedSessionId={route.view === "tail" ? route.session.id : null} />}
      {/* BUG-0291: „Neue Session“ am PC/Tablet als Modal über allem (Route #/neu);
       * am Handy rendert App die Seite selbst. */}
      {wide && <NewSessionModal open={route.view === "list" && route.page === "new"} popView={popView} />}
      {attachmentView && (
        <AttachmentRouteView key={attachmentView.attachmentId} attachmentId={attachmentView.attachmentId} hostId={attachmentView.hostId} onClose={() => (location.hash = popView() ?? "#/")} />
      )}
      <WiredNyxFab />
    </>
  );
}

// AI-P9-2: Share-Target vor dem ersten Render auf #/neu.
const shared = captureShareTarget(location.search);
if (shared) { storeShareInbox(shared.text); history.replaceState(null, "", "/#/neu"); }

// BUG-0445: Tastatur-Schutz vor dem ersten Render verdrahten (focusin + pointerdown).
installiereTastaturSchutz();

if (!isPopoutWindow()) installSoundLeader();

// EPIC-P34 T34.10: `/?window=1` ist ein eigenes Fenster — nur die schlanke Hülle, nie das Hauptfenster.
// Die Rückfrage bei einem Geheimnis (EPIC-P97) steht über jeder Ansicht: /chat und eigene Fenster senden auch, und ohne Dialog
// hielt der Hub die Nachricht an, ohne dass es jemand erfuhr.
render(<Providers>{isPopoutWindow() ? <PopoutShell /> : <Main />}<SecretHoldDialog /><AccessProposalDialog /></Providers>, document.getElementById("app")!);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js");
  });
}

window.addEventListener("load", preloadTerminalWhenIdle);
