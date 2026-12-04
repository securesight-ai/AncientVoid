import { useEffect, useState } from "preact/hooks";
import { hubApi, type MediaTab, type SessionRecord } from "../../shared/api.ts";
import { MediaAnalyseTab } from "./MediaAnalyseTab.tsx";
import { MediaTabBar } from "./MediaTabBar.tsx";
import { PlayerTab } from "./PlayerTab.tsx";
import { YoutubeTab } from "./YoutubeTab.tsx";
import { StreamingTab } from "./StreamingTab.tsx";
import { GamesTab } from "./GamesTab.tsx";

/**
 * EPIC-P104 (ADR-0147): der Medien-Hub — ein Tab-Container, der aus der
 * Registry rendert (Sidebar bleibt ein Eintrag „Medien"). P10.5-Analyse ist Tab
 * „Analyse" und bleibt verhaltensneutral: ohne Registry bleibt die Seite, wie
 * sie war. Der aktive Reiter steht in der URL (`#/medien/<id>`), der Standard
 * lässt die URL unbewegt.
 */
export function MediaPage({ sessions }: { sessions: SessionRecord[] }) {
  const [tabs, setTabs] = useState<MediaTab[]>([]);
  const [tab, setTab] = useState(() => tabFromHash());
  useEffect(() => {
    void hubApi
      .playerTabs()
      .then((x) => setTabs(Array.isArray(x) ? x : []))
      .catch(() => setTabs([]));
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const active = tabs.some((x) => x.id === tab) ? tab : "analyse";
  const select = (id: string) => {
    setTab(id);
    location.hash = id === "analyse" ? "#/medien" : `#/medien/${id}`;
  };
  if (tabs.length <= 1) return <MediaAnalyseTab sessions={sessions} />;
  return (
    <div class="media-hub">
      <MediaTabBar tabs={[...tabs].sort((a, b) => a.order - b.order)} active={active} onSelect={select} />
      {active === "analyse" && <MediaAnalyseTab sessions={sessions} />}
      {active === "player" && <PlayerTab />}
      {active === "youtube" && <YoutubeTab />}
      {active === "streaming" && <StreamingTab tab={tabs.find((x) => x.id === "streaming") ?? { id: "streaming", labelKey: "media.tab_streaming", kind: "embed", order: 40 }} />}
      {active === "games" && <GamesTab />}
    </div>
  );
}

function tabFromHash(): string {
  const m = /^#\/medien\/([a-z0-9-]+)$/.exec(location.hash);
  return m?.[1] ?? "analyse";
}
