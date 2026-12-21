/**
 * P112 T112.77 — Nyx-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { h, type ComponentChildren } from "preact";
import type { ApprovalsFeature } from "../features/approvals/index.ts";
import { createNyxFeature } from "../features/nyx/index.ts";
import { sessionDisplay } from "../features/session/domain/display-state.ts";
import { createNyxHttpClient } from "../features/nyx/infrastructure/api.ts";
import type { NyxDetachProps, PopoutResult, PopoutTarget } from "../features/nyx/application/ports.ts";
import { NyxSprite } from "../features/nyx/presentation/Nyx.tsx";
import { NyxFab } from "../features/stt/presentation/NyxFab.tsx";
import { appHttp } from "../shared/session/http.ts";

export function wireNyxFeature(opts: {
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
  sessionHash: (sessionId: string, hostId?: string | null) => string;
  openPopout: (target: PopoutTarget) => Promise<PopoutResult>;
  DetachButton: (props: NyxDetachProps) => ComponentChildren;
  approvals: ApprovalsFeature;
}): ReturnType<typeof createNyxFeature> {
  const { CardDecision, QuestionForm } = opts.approvals;
  return createNyxFeature({
    api: createNyxHttpClient(appHttp),
    shell: {
      sessionHash: opts.sessionHash,
      registerShortcut: opts.registerShortcut,
    },
    display: sessionDisplay,
    openPopout: opts.openPopout,
    DetachButton: opts.DetachButton,
    approvalsUi: {
      renderCardDecision: (props) => h(CardDecision, { req: props.req as never, onDecided: props.onDecided }),
      renderQuestionForm: (props) => h(QuestionForm, props as never),
    },
  });
}

/** STT-FAB mit Nyx-Sprite — bricht stt→nyx (T112.77). */
export function WiredNyxFab() {
  return h(NyxFab, {
    renderSprite: (p) => h(NyxSprite, { state: p.state, size: p.size }),
  });
}
