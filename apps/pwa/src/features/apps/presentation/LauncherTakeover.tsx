import { useState } from "preact/hooks";
import type { DesktopAppKind } from "@ancientvoid/contracts";
import { useAppsFrame } from "../application/frame-context.ts";
import { useLauncher } from "../application/use-apps.ts";
import { takeOverApps } from "../domain/takeover.ts";
import type { AppEntry } from "../domain/types.ts";
import { t, tApps, type AppsI18nKey } from "../i18n.ts";
import { Button, Field, Modal, Switch } from "../../../shared/ui/index.ts";
import { AppIcon } from "./AppIcon.tsx";

const KIND_TEXT: Record<DesktopAppKind, AppsI18nKey> = { webapp: "apps.kind_webapp", app: "apps.kind_app", terminal: "apps.kind_terminal" };
/** Hat der Starter kein Symbol für eine App, steht eines der Liste, das ihre Art nennt. */
const KIND_ICON: Record<DesktopAppKind, string> = { webapp: "browser", app: "code", terminal: "terminal" };

/**
 * EPIC-P125 (AC-P125-5): „Vom Starter übernehmen“ — die Einträge des Starters am Rechner des Hubs, mit
 * Suche, mehrere auf einmal. Es entstehen nur neue Einträge; was schon übernommen ist, bleibt, wie es ist.
 */
export function LauncherTakeover({ entries, onSave, disabled }: { entries: readonly AppEntry[]; onSave: (next: readonly AppEntry[]) => boolean; disabled: boolean }) {
  const frame = useAppsFrame();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>([]);
  // Mit jedem Öffnen liest der Dialog den Starter neu: Er ändert sich ohne AncientVoid.
  const state = useLauncher(open);
  const [query, setQuery] = useState("");
  const apps = state !== null && state !== "failed" && state.available ? state.apps : [];
  const taken = new Set(entries.flatMap((entry) => (entry.kind === "desktop" ? [entry.desktopId] : [])));
  const needle = query.trim().toLowerCase();
  const found = apps.filter((app) => needle === "" || app.name.toLowerCase().includes(needle) || app.id.toLowerCase().includes(needle));
  const title = tApps("apps.launcher_take");
  const iconIds = frame.icons.map((icon) => icon.id);
  const iconOf = (kind: DesktopAppKind): string => (iconIds.includes(KIND_ICON[kind]) ? KIND_ICON[kind] : (iconIds[0] ?? ""));
  const toggle = (id: string, on: boolean): void => setPicked((current) => (on ? [...current, id] : current.filter((pickedId) => pickedId !== id)));

  const show = (): void => {
    setPicked([]);
    setQuery("");
    setOpen(true);
  };
  const take = (): void => {
    const added = takeOverApps(entries, apps, picked, { newId: () => crypto.randomUUID(), iconOf });
    if (onSave([...entries, ...added])) setOpen(false);
  };

  return (
    <>
      <Button onClick={show} disabled={disabled}>{title}</Button>
      <Modal open={open} onClose={() => setOpen(false)} label={title} title={title} testid="launcher-picker">
        <p class="dim">{tApps("apps.launcher_intro")}</p>
        {state === null && <p class="dim" role="status">{t("common.loading")}</p>}
        {state === "failed" && <p class="push-status warn" role="alert">{tApps("apps.launcher_failed")}</p>}
        {state !== null && state !== "failed" && !state.available && <p class="push-status warn" role="alert">{tApps("apps.desktop_unavailable")}</p>}
        {state !== null && state !== "failed" && state.available && (
          <>
            <Field type="search" hideLabel label={tApps("apps.launcher_search")} placeholder={tApps("apps.launcher_search")} value={query} onInput={setQuery} />
            <Button size="sm" onClick={() => setPicked(found.flatMap((app) => (taken.has(app.id) ? [] : [app.id])))}>{tApps("apps.launcher_select_all")}</Button>
            <ul class="launcher-list" data-testid="launcher-list">
              {found.map((app) => (
                <li key={app.id} class="launcher-row" data-desktop-id={app.id}>
                  <span class="launcher-name">
                    <AppIcon desktopId={app.id} icon={iconOf(app.kind)} />
                    <span>
                      {app.name} <span class="dim">· {tApps(KIND_TEXT[app.kind])}{taken.has(app.id) ? ` · ${tApps("apps.launcher_taken")}` : ""}</span>
                    </span>
                  </span>
                  <Switch
                    label={`${app.name} · ${tApps(KIND_TEXT[app.kind])}`}
                    checked={taken.has(app.id) || picked.includes(app.id)}
                    disabled={taken.has(app.id)}
                    onChange={(on) => toggle(app.id, on)}
                  />
                </li>
              ))}
            </ul>
            {found.length === 0 && <p class="dim">{tApps("apps.launcher_none")}</p>}
            <Button variant="primary" disabled={picked.length === 0} onClick={take}>{tApps("apps.launcher_take_n")}</Button>
          </>
        )}
        <Button onClick={() => setOpen(false)}>{tApps("apps.cancel")}</Button>
      </Modal>
    </>
  );
}
