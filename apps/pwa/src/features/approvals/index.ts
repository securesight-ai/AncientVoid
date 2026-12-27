import type { ApprovalsClient, ApprovalsTtsPort } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { ApprovalsFrame } from "./application/frame.ts";
import { ApprovalsFrameContext } from "./application/frame-context.ts";
import { ApprovalCard } from "./presentation/ApprovalCard.tsx";
import { ApprovalQueuePane } from "./presentation/ApprovalQueuePane.tsx";
import { CardDecision } from "./presentation/CardDecision.tsx";
import { QuestionForm } from "./presentation/QuestionForm.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ApprovalsFeatureDeps {
  api: ApprovalsClient;
  tts: ApprovalsTtsPort;
  /** Port: meldet jede Änderung der offenen Anfragen dieses Hubs. */
  onPendingChange: (fn: () => void) => () => void;
}

export interface ApprovalsFeature {
  ApprovalQueuePane: typeof ApprovalQueuePane;
  ApprovalCard: typeof ApprovalCard;
  CardDecision: typeof CardDecision;
  QuestionForm: typeof QuestionForm;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ApprovalsFrame;
}

export function createApprovalsFeature(deps: ApprovalsFeatureDeps): ApprovalsFeature {
  const frame: ApprovalsFrame = {
    api: deps.api,
    tts: deps.tts,
    onPendingChange: deps.onPendingChange,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ApprovalsFrameContext.Provider, { value: frame }, children) as VNode;
  return { ApprovalQueuePane, ApprovalCard, CardDecision, QuestionForm, Provider, frame };
}
