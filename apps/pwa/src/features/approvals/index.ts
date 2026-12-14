import type { ApprovalsClient, ApprovalsTtsPort } from "./application/ports.ts";
import { resetApprovals, wireApprovals } from "./application/frame.ts";
import { ApprovalCard } from "./presentation/ApprovalCard.tsx";
import { ApprovalQueuePane } from "./presentation/ApprovalQueuePane.tsx";
import { CardDecision } from "./presentation/CardDecision.tsx";
import { QuestionForm } from "./presentation/QuestionForm.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ApprovalsFeatureDeps {
  api: ApprovalsClient;
  tts: ApprovalsTtsPort;
}

export interface ApprovalsFeature {
  ApprovalQueuePane: typeof ApprovalQueuePane;
  ApprovalCard: typeof ApprovalCard;
  CardDecision: typeof CardDecision;
  QuestionForm: typeof QuestionForm;
}

export function createApprovalsFeature(deps: ApprovalsFeatureDeps): ApprovalsFeature {
  resetApprovals();
  wireApprovals({
    api: deps.api,
    tts: deps.tts,
  });
  return { ApprovalQueuePane, ApprovalCard, CardDecision, QuestionForm };
}
