/** P112 T112.126 — Frame des Moduls new-session: injizierte Ports. Die Instanz entsteht in `createNewSessionFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { NewSessionApiPort, NewSessionDraftPort, NewSessionIntakePort, NewSessionKit, NewSessionShell } from "./ports.ts";
export type NewSessionFrame = {
  api: NewSessionApiPort;
  drafts: NewSessionDraftPort;
  intake: NewSessionIntakePort;
  kit: NewSessionKit;
  shell: NewSessionShell;
};
