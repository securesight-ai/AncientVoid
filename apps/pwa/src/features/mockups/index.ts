import type { MockupsApiPort, MockupsDevicePort, SendPrompt } from "./application/ports.ts";
import { resetMockups, wireMockups } from "./application/frame.ts";
import { MockupsPage } from "./presentation/MockupsPage.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface MockupsFeatureDeps {
  api: MockupsApiPort;
  device: MockupsDevicePort;
  sendPrompt: SendPrompt;
}

export interface MockupsFeature {
  MockupsPage: typeof MockupsPage;
}

export function createMockupsFeature(deps: MockupsFeatureDeps): MockupsFeature {
  resetMockups();
  wireMockups({ api: deps.api, device: deps.device, sendPrompt: deps.sendPrompt });
  return { MockupsPage };
}
