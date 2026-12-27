import { useEffect } from "preact/hooks";
import { setHere } from "../command-context.ts";
import { CommandBar } from "../../features/commands/index.ts";
import type { TileRef } from "./tiles.ts";
import { ToolPane } from "../shell/ToolPane.tsx";
import { BrowserPanel } from "../../features/browser/presentation/BrowserPanel.tsx";
import { DevicePanel } from "../../features/devices/presentation/DeviceLayer.tsx";
import { FileViewer } from "../../features/files/presentation/FileViewer.tsx";
import { HistoricalBlobView } from "../../features/files/presentation/HistoricalBlobView.tsx";
import { tApp } from "../i18n.ts";

export function ContentCard({ card, active, onClose, onSwitchToken, onPopout }: { card: TileRef; active: boolean; onClose: () => void; onSwitchToken: () => void; onPopout?: () => void }) {
  const content = card.content;
  useEffect(() => {
    if (active && content?.kind === "page") setHere({ page: content.page, sessionId: null, hostId: null, sessionRevision: null });
  }, [active, content]);
  if (!content || content.kind === "session") return null;
  // EPIC-P115: die App-Karte hat den Rahmen einer Werkzeugseite. Das eigene Fenster öffnet die Seite selbst (nur für
  // Einbettungen), deshalb löst die Kachel sich nicht über den Kachel-Knopf.
  if (content.kind === "app") return <ToolPane closeButton page={null} app={content.appId} onClose={onClose} onSwitchToken={onSwitchToken} />;
  if (content.kind === "page") return <ToolPane closeButton initialHash={content.hash} page={content.page} onClose={onClose} onSwitchToken={onSwitchToken} onPopout={onPopout} vaultFile={content.vaultFile ?? null} vaultTab={content.vaultTab ?? "notizen"} statTab={content.statTab ?? null} escCloses={active} />;
  if (content.kind === "search") return <CommandBar embedded active onClose={onClose} />;
  if (content.kind === "browser") return <BrowserPanel sessionId={card.sessionId || null} label={card.sessionId || null} hostId={card.hostId ?? null} onClose={onClose} />;
  if (content.kind === "devices") return <DevicePanel sessionId={card.sessionId || null} label={card.sessionId || null} hostId={card.hostId ?? null} onClose={onClose} />;
  return <div class="file-card">
    <header class="tile-head"><strong>{content.path}</strong><button type="button" aria-label={tApp("app.close_file_card")} onClick={(e) => { e.stopPropagation(); onClose(); }}>×</button></header>
    {content.sha ? <HistoricalBlobView target={content.target} hostId={card.hostId ?? null} path={content.path} sha={content.sha} /> : <FileViewer target={content.target} path={content.path} hostId={card.hostId ?? null} sessionId={card.sessionId || null} />}
  </div>;
}
