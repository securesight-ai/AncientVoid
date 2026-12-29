
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { HeadIcon, type HeadIconName } from "./HeadIcon.tsx";

import { useProfile } from "../application/use-profile.ts";
import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/**
 * Ansichten im Kopf: Nur die offene trägt ihren Namen. Schmal (Handy, enge Kachel) bleibt ein Knopf, der die Liste öffnet.
 * EPIC-P119 T119.1 (Nutzerauftrag 19.12.2026): Im vollständigen Profil stehen Chat, Änderungen, Git, Suche und Befehle in
 * der Leiste; „Änderungen“ auch ohne Diff (die Fläche sagt dann in einem Satz, was fehlt). „Mehr“ führt
 * Bericht, Graph, GitLab, Geräte und — nur mit Workspace oder am PC geöffneter Session — Umgebung.
 * Die frühere Ansicht „Datei“ aus „Mehr“ ist in „Befehle“ aufgegangen (der Dateibaum öffnet dort).
 */
export function SessionTabButtons(props: { pc: { open: boolean } }) {
  const sessionFrame = useSessionFrame();
  const v = useViewModel();
  const {
    session,
    activeTab,
    setActiveTab,
    moreOpen,
    setMoreOpen,
    showChatTab,
    showBerichtTab,
    showDiffTab,
    showSucheTab,
    showCodeTab,
    showUmgebungTab,
    changed,
    workspacePossible,
  } = v;
  type Tab = typeof activeTab;
  const MAIN: {
    label: string;
    icon: HeadIconName;
    tabs: readonly Tab[];
    show: () => void;
    count?: number;
  }[] = [
    { label: tSession("session.chat_tab"), icon: "chat", tabs: ["chat", "verlauf"], show: showChatTab },
    {
      label: tSession("session.changes"),
      icon: "diff" as HeadIconName,
      tabs: ["diff", "bericht"] as Tab[],
      show: showDiffTab,
      count: changed?.files ?? 0,
    },
    {
      label: tSession("session.git_tab"),
      icon: "git",
      tabs: ["git"],
      show: () => {
        setActiveTab("git");
        location.hash = `${sessionFrame.sessionHash(session.id, remoteHost(session.hostId))}/git`;
      },
    },
    { label: tSession("session.search"), icon: "suche", tabs: ["suche"], show: showSucheTab },
    { label: t("session.commands"), icon: "terminal", tabs: ["code", "datei"], show: showCodeTab },
  ];
  const MORE: { id: Tab; label: string; icon: HeadIconName; show: () => void }[] = [
    { id: "bericht", label: tSession("session.report"), icon: "bericht", show: showBerichtTab },
    { id: "graph", label: tSession("session.graph_tab"), icon: "graph", show: () => setActiveTab("graph") },
    {
      id: "forge",
      label: tSession("session.gitlab_tab"),
      icon: "forge",
      show: () => {
        setActiveTab("forge");
        location.hash = `${sessionFrame.sessionHash(session.id, remoteHost(session.hostId))}/forge`;
      },
    },
    ...(workspacePossible || props.pc.open || activeTab === "umgebung"
      ? [{ id: "umgebung" as Tab, label: tSession("session.environment"), icon: "umgebung" as HeadIconName, show: showUmgebungTab }]
      : []),
  ];
  const profile = useProfile() ?? "full";
  if (profile !== "full") {
    const extra = MAIN.splice(profile === "chat" ? 1 : 4);
    MORE.unshift(...extra.map((item) => ({ ...item, id: item.tabs[0]! })));
  }
  const [listOpen, setListOpen] = useState(false);
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!listOpen) return;
    const close = (e: PointerEvent): void => {
      if (e.target instanceof Node && !list.current?.contains(e.target)) setListOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [listOpen]);
  const inMore = MORE.some(
    (x) => x.id === activeTab && !MAIN.some((tab) => tab.tabs.includes(x.id)),
  );
  const current = MAIN.find((tab) => tab.tabs.includes(activeTab));
  const go = (tab: Tab, show: () => void): void => {
    setMoreOpen(false);
    setListOpen(false);
    const host = remoteHost(session.hostId);
    if (!sessionFrame.openContent({ sessionId: session.id, ...(host ? { hostId: host } : {}), content: { kind: "session", tab } })) show();
  };
  return (
    <nav class="head-views" ref={list} data-open={listOpen} aria-label={tSession("session.views")}>
      <button class="head-views-now" type="button" aria-haspopup="menu" aria-expanded={listOpen} aria-label={tSession("session.head_views_open")} title={tSession("session.head_views_open")} onClick={() => { setMoreOpen(false); setListOpen((on) => !on); }}>
        <HeadIcon name={inMore ? "mehr" : (current?.icon ?? "chat")} />
        <HeadIcon name="chevron" class="is-small" />
      </button>
      <span class="head-views-list">
        {MAIN.map((tab) => {
          const on = tab.tabs.includes(activeTab);
          return (
            <button key={tab.label} type="button" class={on ? "active" : ""} title={tab.label} aria-current={on ? "page" : undefined} onClick={() => go(tab.tabs[0]!, tab.show)}>
              <HeadIcon name={tab.icon} />
              <span class="lb"><span>{tab.label}</span></span>
              {tab.count ? <span class="tab-count num">{tab.count}</span> : null}
            </button>
          );
        })}
        <span class="subtabs-more-wrap">
          <button type="button" class={inMore ? "active" : ""} title={t("common.more")} aria-haspopup="menu" aria-expanded={moreOpen} aria-current={inMore ? "page" : undefined} onClick={() => setMoreOpen((on: boolean) => !on)}>
            <HeadIcon name="mehr" /* i18n-ignore: Icon-Key */ />
            <span class="lb"><span>{inMore ? (MORE.find((x) => x.id === activeTab)?.label ?? t("common.more")) : t("common.more")}</span></span>
          </button>
          {moreOpen && (
            <div class="head-more" role="menu" aria-label={tSession("session.more_views")}>
              {MORE.map((item) => (
                <button key={item.id} type="button" role="menuitem" class={activeTab === item.id ? "active" : ""} onClick={() => go(item.id, item.show)}>
                  <HeadIcon name={item.icon} />
                  <span>{item.label}</span>
                </button>
              ))}
              <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); setListOpen(false); sessionFrame.shell.openLayer("devices"); }}>
                <HeadIcon name="geraete" />
                <span>{t("session.devices")}</span>
              </button>
            </div>
          )}
        </span>
      </span>
    </nav>
  );
}
