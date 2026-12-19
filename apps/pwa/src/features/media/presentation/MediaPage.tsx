import { useEffect, useState } from "preact/hooks";
import type { MediaTab } from "@ancientvoid/contracts";
import { useMediaFrame } from "../application/frame-context.ts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { MediaTabBar } from "./MediaTabBar.tsx";
import { PlayerTab } from "./PlayerTab.tsx";
import { YoutubeTab } from "./YoutubeTab.tsx";
import { StreamingTab } from "./StreamingTab.tsx";
import { GamesTab } from "./GamesTab.tsx";
import { tMedia } from "../i18n.ts";

/**
 * EPIC-P104 (ADR-0147): der Medien-Hub — ein Tab-Container, der aus der
 * Registry rendert. Die Analyse ist keine Tab-Zeile mehr, sie ist eine eigene
 * Seite (Nutzerauftrag 04.12.); der Standardreiter ist der erste Eintrag der
 * Registry. Der aktive Reiter steht in der URL (`#/medien/<id>`), der Standard
 * lässt die URL unbewegt.
 */
export function MediaPage() {
  const mediaFrame = useMediaFrame();
  const [tabs, setTabs] = useState<MediaTab[]>([]);
  const [tab, setTab] = useState(() => tabFromHash());
  useEffect(() => {
    void mediaFrame.player
      .tabs()
      .then((x) => setTabs(Array.isArray(x) ? x : []))
      .catch(() => setTabs([]));
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const sorted = [...tabs].sort((a, b) => a.order - b.order);
  if (!sorted.length) return <EmptyState text={tMedia("media.not_available")} />;
  const defaultId = sorted[0]!.id;
  const active = sorted.some((x) => x.id === tab) ? tab : defaultId;
  const select = (id: string) => {
    setTab(id);
    location.hash = id === defaultId ? "#/medien" : `#/medien/${id}`;
  };
  return (
    <div class="media-hub">
      <MediaTabBar tabs={sorted} active={active} onSelect={select} />
      {active === "player" && <PlayerTab />}
      {active === "youtube" && <YoutubeTab />}
      {active === "streaming" && <StreamingTab tab={sorted.find((x) => x.id === "streaming") ?? { id: "streaming", labelKey: "media.tab_streaming", kind: "embed", order: 40 }} />}
      {active === "games" && <GamesTab />}
    </div>
  );
}

function tabFromHash(): string {
  const m = /^#\/medien\/([a-z0-9-]+)$/.exec(location.hash);
  return m?.[1] ?? "";
}
