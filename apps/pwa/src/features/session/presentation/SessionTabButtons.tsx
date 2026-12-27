
import { t } from "../../../shared/i18n/index.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { TabIcon, type TabIconName } from "./TabIcon.tsx";

import { useProfile } from "../application/use-profile.ts";
import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/**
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
    icon: TabIconName;
    tabs: readonly Tab[];
    show: () => void;
    count?: number;
  }[] = [
    { label: tSession("session.chat_tab"), icon: "chat", tabs: ["chat", "verlauf"], show: showChatTab },
    {
      label: tSession("session.changes"),
      icon: "diff" as TabIconName,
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
  const MORE: { id: Tab; label: string; icon: TabIconName; show: () => void }[] = [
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
      ? [{ id: "umgebung" as Tab, label: tSession("session.environment"), icon: "umgebung" as TabIconName, show: showUmgebungTab }]
      : []),
  ];
  const profile = useProfile() ?? "full";
  if (profile !== "full") {
    const extra = MAIN.splice(profile === "chat" ? 1 : 4);
    MORE.unshift(...extra.map((item) => ({ ...item, id: item.tabs[0]! })));
  }
  const inMore = MORE.some(
    (x) => x.id === activeTab && !MAIN.some((tab) => tab.tabs.includes(x.id)),
  );
  return (
    <>
      {MAIN.map((tab) => {
        const on = tab.tabs.includes(activeTab);
        return (
          <button
            key={tab.label}
            type="button"
            class={on ? "active" : ""}
            title={tab.label}
            aria-current={on ? "page" : undefined}
            onClick={() => {
              setMoreOpen(false);
              if (
                !sessionFrame.openContent({
                  sessionId: session.id,
                  ...(remoteHost(session.hostId)
                    ? { hostId: remoteHost(session.hostId)! }
                    : {}),
                  content: { kind: "session", tab: tab.tabs[0]! },
                })
              )
                tab.show();
            }}
          >
            <TabIcon name={tab.icon} />
            <span class="lb">{tab.label}</span>
            {tab.count ? <span class="tab-count num">{tab.count}</span> : null}
          </button>
        );
      })}
      <span class="subtabs-more-wrap">
        <button
          type="button"
          class={inMore ? "active" : ""}
          title={t("common.more")}
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          aria-current={inMore ? "page" : undefined}
          onClick={() => setMoreOpen((on: boolean) => !on)}
        >
          <TabIcon name="mehr" /* i18n-ignore: Icon-Key */ />
          <span class="lb">
            {inMore
              ? (MORE.find((x) => x.id === activeTab)?.label ?? t("common.more"))
              : t("common.more")}
          </span>
        </button>
        {moreOpen && (
          <div class="subtabs-more" role="menu" aria-label={tSession("session.more_views")}>
            {MORE.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                class={activeTab === item.id ? "active" : ""}
                onClick={() => {
                  setMoreOpen(false);
                  if (
                    !sessionFrame.openContent({
                      sessionId: session.id,
                      ...(remoteHost(session.hostId)
                        ? { hostId: remoteHost(session.hostId)! }
                        : {}),
                      content: { kind: "session", tab: item.id },
                    })
                  )
                    item.show();
                }}
              >
                <TabIcon name={item.icon} />
                <span>{item.label}</span>
              </button>
            ))}
            <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); sessionFrame.shell.openLayer("devices"); }}>
              <TabIcon name="geraete" />
              <span>{t("session.devices")}</span>
            </button>
          </div>
        )}
      </span>
    </>
  );
}
