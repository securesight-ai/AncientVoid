import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { OverviewClient, OverviewDisplay, OverviewFirstRun, OverviewHashes, OverviewShell } from "./application/ports.ts";
import type { OverviewFrame } from "./application/frame.ts";
import { OverviewFrameContext } from "./application/frame-context.ts";
import { createOverviewFilter } from "./application/filter.ts";
import { createOverviewPrefs } from "./infrastructure/prefs.ts";
import { Dashboard } from "./presentation/Dashboard.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface OverviewFeatureDeps {
  api: OverviewClient;
  hashes: OverviewHashes;
  firstRun: OverviewFirstRun;
  shell: OverviewShell;
  /** Port: Anzeigezustand einer Session — die Regel besitzt session. */
  display: OverviewDisplay;
  frame: Omit<OverviewFrame, "api" | "hashes" | "firstRun" | "shell" | "display" | "prefs" | "filter">;
}

export interface OverviewFeature {
  Dashboard: typeof Dashboard;
  /** Setzt den Statusfilter der Übersicht (z. B. aus der Statusleiste). */
  setFilter: (filter: string) => void;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: OverviewFrame;
}

export function createOverviewFeature(deps: OverviewFeatureDeps): OverviewFeature {
  const filter = createOverviewFilter();
  const frame: OverviewFrame = {
    ...deps.frame,
    api: deps.api,
    hashes: deps.hashes,
    firstRun: deps.firstRun,
    shell: deps.shell,
    display: deps.display,
    prefs: createOverviewPrefs(),
    filter,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(OverviewFrameContext.Provider, { value: frame }, children) as VNode;
  return { Dashboard, setFilter: filter.request, Provider, frame };
}
