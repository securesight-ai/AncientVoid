/** P112 T112.126 — Frame des Moduls mockups: injizierte Ports. Die Instanz entsteht in `createMockupsFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { MockupsApiPort, MockupsDevicePort, SendPrompt } from "./ports.ts";
export type MockupsFrame = { api: MockupsApiPort; device: MockupsDevicePort; sendPrompt: SendPrompt };
