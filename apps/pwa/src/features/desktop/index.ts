import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { DesktopClient } from "./application/ports.ts";
import type { DesktopFrame } from "./application/frame.ts";
import { DesktopFrameContext } from "./application/frame-context.ts";
import { DesktopPage } from "./presentation/DesktopPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface DesktopFeatureDeps {
  api: DesktopClient;
}

export interface DesktopFeature {
  DesktopPage: typeof DesktopPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: DesktopFrame;
}

export function createDesktopFeature(deps: DesktopFeatureDeps): DesktopFeature {
  const frame: DesktopFrame = { api: deps.api };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(DesktopFrameContext.Provider, { value: frame }, children) as VNode;
  return { DesktopPage, Provider, frame };
}
