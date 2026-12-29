import type { Http } from "../../shared/session/http.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { NetzFrame } from "./application/frame.ts";
import { NetzFrameContext } from "./application/frame-context.ts";
import { createNetzHttpClient } from "./infrastructure/api.ts";
import { netzStore } from "./infrastructure/netz-store.ts";
import { NetzPage } from "./presentation/NetzPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface NetzFeatureDeps {
  http: Http;
  hashes: NetzFrame["hashes"];
  analysiere: NetzFrame["analysiere"];
}

export interface NetzFeature {
  NetzPage: typeof NetzPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: NetzFrame;
}

export function createNetzFeature(deps: NetzFeatureDeps): NetzFeature {
  const frame: NetzFrame = { api: createNetzHttpClient(deps.http), store: netzStore, hashes: deps.hashes, analysiere: deps.analysiere, jetzt: () => Date.now() };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(NetzFrameContext.Provider, { value: frame }, children) as VNode;
  return { NetzPage, Provider, frame };
}
