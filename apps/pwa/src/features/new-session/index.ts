import type { NewSessionApiPort, NewSessionDraftPort, NewSessionIntakePort, NewSessionKit, NewSessionShell } from "./application/ports.ts";
import { resetNewSession, wireNewSession } from "./application/frame.ts";
import { CreateSession } from "./presentation/CreateSession.tsx";
import { NewSessionModal } from "./presentation/NewSessionModal.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface NewSessionFeatureDeps {
  api: NewSessionApiPort;
  drafts: NewSessionDraftPort;
  intake: NewSessionIntakePort;
  kit: NewSessionKit;
  shell: NewSessionShell;
}

export interface NewSessionFeature {
  CreateSession: typeof CreateSession;
  NewSessionModal: typeof NewSessionModal;
}

export function createNewSessionFeature(deps: NewSessionFeatureDeps): NewSessionFeature {
  resetNewSession();
  wireNewSession({ api: deps.api, drafts: deps.drafts, intake: deps.intake, kit: deps.kit, shell: deps.shell });
  return { CreateSession, NewSessionModal };
}
