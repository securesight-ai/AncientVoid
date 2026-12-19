import type { NewSessionApiPort, NewSessionDraftPort, NewSessionIntakePort, NewSessionKit, NewSessionShell } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { NewSessionFrame } from "./application/frame.ts";
import { NewSessionFrameContext } from "./application/frame-context.ts";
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
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: NewSessionFrame;
}

export function createNewSessionFeature(deps: NewSessionFeatureDeps): NewSessionFeature {
  const frame: NewSessionFrame = { api: deps.api, drafts: deps.drafts, intake: deps.intake, kit: deps.kit, shell: deps.shell };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(NewSessionFrameContext.Provider, { value: frame }, children) as VNode;
  return { CreateSession, NewSessionModal, Provider, frame };
}
