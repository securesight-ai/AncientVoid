import type { MockupsApiPort, MockupsDevicePort, SendPrompt } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { MockupsFrame } from "./application/frame.ts";
import { MockupsFrameContext } from "./application/frame-context.ts";
import { MockupsPage } from "./presentation/MockupsPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface MockupsFeatureDeps {
  api: MockupsApiPort;
  device: MockupsDevicePort;
  sendPrompt: SendPrompt;
}

export interface MockupsFeature {
  MockupsPage: typeof MockupsPage;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: MockupsFrame;
}

export function createMockupsFeature(deps: MockupsFeatureDeps): MockupsFeature {
  const frame: MockupsFrame = { api: deps.api, device: deps.device, sendPrompt: deps.sendPrompt };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(MockupsFrameContext.Provider, { value: frame }, children) as VNode;
  return { MockupsPage, Provider, frame };
}
