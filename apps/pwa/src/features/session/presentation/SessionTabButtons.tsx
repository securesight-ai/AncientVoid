
import { t } from "../../../shared/i18n/index.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { TabIcon, type TabIconName } from "./TabIcon.tsx";
import { openLayer } from "../application/shell-kit.ts";
import { sessionHash } from "../application/frame.ts";
import { openWorkspaceContent } from "../application/frame.ts";

import { useViewModel } from "./use-view-model.ts";
import { tSession } from "../i18n.ts";

export function SessionTabButtons(props: { pc: { open: boolean } }) {
  const v = useViewModel();
  const {
    session,
    activeTab,
    setActiveTab,
    moreOpen,
    setMoreOpen,
    showChatTab,
    showVerlaufTab,
    showBerichtTab,
    showDiffTab,
    showSucheTab,
    showCodeTab,
    showUmgebungTab,
    noChanges,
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
    { label: tSession("session.chat_tab"), icon: "chat", tabs: ["chat"], show: showChatTab },
    ...(noChanges
      ? []
      : [
          {
            label: tSession("session.changes"),
            icon: "diff" as TabIconName,
            tabs: ["diff", "bericht"] as Tab[],
            show: showDiffTab,
            count: changed?.files ?? 0,
          },
        ]),
    {
      label: t("session.commands"),
      icon: "datei",
      tabs: ["code", "datei"],
      show: showCodeTab,
    },
  ];
  const MORE: { id: Tab; label: string; icon: TabIconName; show: () => void }[] = [
    ...(noChanges
      ? [{ id: "diff" as Tab, label: tSession("session.changes"), icon: "diff" as TabIconName, show: showDiffTab }]
      : []),
    { id: "verlauf", label: t("session.history"), icon: "verlauf", show: showVerlaufTab },
    { id: "bericht", label: tSession("session.report"), icon: "bericht", show: showBerichtTab },
    {
      id: "datei",
      label: tSession("session.file_tab"),
      icon: "datei",
      show: () => {
        setActiveTab("datei");
        openLayer("files");
      },
    },
    { id: "graph", label: tSession("session.graph_tab"), icon: "graph", show: () => setActiveTab("graph") },
    {
      id: "git",
      label: tSession("session.git_tab"),
      icon: "git",
      show: () => {
        setActiveTab("git");
        location.hash = `${sessionHash(session.id, remoteHost(session.hostId))}/git`;
      },
    },
    {
      id: "forge",
      label: tSession("session.gitlab_tab"),
      icon: "forge",
      show: () => {
        setActiveTab("forge");
        location.hash = `${sessionHash(session.id, remoteHost(session.hostId))}/forge`;
      },
    },
    { id: "suche", label: tSession("session.search"), icon: "suche", show: showSucheTab },
    ...(workspacePossible || props.pc.open || activeTab === "umgebung"
      ? [{ id: "umgebung" as Tab, label: tSession("session.environment"), icon: "umgebung" as TabIconName, show: showUmgebungTab }]
      : []),
  ];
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
                !openWorkspaceContent({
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
                    !openWorkspaceContent({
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
            <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); openLayer("browser"); }}>
              <TabIcon name="browser" />
              <span>{t("session.browser")}</span>
            </button>
            <button type="button" role="menuitem" onClick={() => { setMoreOpen(false); openLayer("devices"); }}>
              <TabIcon name="geraete" />
              <span>{t("session.devices")}</span>
            </button>
          </div>
        )}
      </span>
    </>
  );
}
