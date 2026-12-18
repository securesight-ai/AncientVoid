import type { Http } from "../../shared/session/http.ts";
import { h, type ComponentProps, type FunctionComponent } from "preact";
import type { LoopCatalog, LoopsClient } from "./application/ports.ts";
import { applyLoopSpec, isOnboarding, loopBlocker } from "./domain/loop-form.ts";
import { deriveLoopView, loopPaused } from "./domain/loop-view.ts";
import { createLoopsClientFor } from "./infrastructure/api.ts";
import { LoopBadge } from "./presentation/LoopBadge.tsx";
import { LoopPanel } from "./presentation/LoopPanel.tsx";
import { LoopPicker } from "./presentation/LoopPicker.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface LoopsFeatureDeps {
  http: Http;
  /** Modell-Katalog je Host (gehört den Adaptern, nicht den Loops). */
  catalogFor: (hostId: string | null) => LoopCatalog;
}

export function createLoopsFeature(deps: LoopsFeatureDeps) {
  // Ein Client je Host: die Effekte hängen an seiner Identität.
  const loopsClientFor = createLoopsClientFor(deps.http);
  const clients = new Map<string | null, LoopsClient & LoopCatalog>();
  const clientFor = (hostId: string | null) => {
    let client = clients.get(hostId);
    if (!client) {
      client = { ...loopsClientFor(hostId), adapterModels: (id) => deps.catalogFor(hostId).adapterModels(id) };
      clients.set(hostId, client);
    }
    return client;
  };
  const HostPanel: FunctionComponent<Omit<ComponentProps<typeof LoopPanel>, "client">> = (props) =>
    h(LoopPanel, { ...props, client: clientFor(props.hostId ?? null) });
  const HostPicker: FunctionComponent<Omit<ComponentProps<typeof LoopPicker>, "api"> & { hostId: string | null }> = ({ hostId, ...props }) =>
    h(LoopPicker, { ...props, api: clientFor(hostId) });
  return { LoopBadge, LoopPanel: HostPanel, LoopPicker: HostPicker, deriveLoopView, loopPaused, applyLoopSpec, isOnboarding, loopBlocker };
}
