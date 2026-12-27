/** Port-Typen für approvals (T112.83) — kein shared/api-Import. */

type ApprovalClass = "read" | "write" | "destructive";
type ApprovalStatus = "pending" | "approved" | "rejected" | "timed_out";

/** T7.2 — spiegelt ToolQuestion (claude AskUserQuestion). */
export interface ToolQuestion {
  question: string;
  header?: string;
  options: { label: string; description?: string }[];
  multiSelect: boolean;
  required?: boolean;
}

export interface ToolAssessment {
  toolRisk: "READ_ONLY" | "LOCAL_WRITE" | "DESTRUCTIVE" | "EXFILTRATION";
  securityGate: "CLEAN" | "WARNING" | "CRITICAL_BLOCK";
  source: "model" | "rules" | "fallback";
  confidence: { toolRisk: number | null; securityGate: number | null };
  model: string | null;
  latencyMs: number | null;
  notes: string[];
}

export interface ApprovalRequest {
  id: string;
  sessionId: string;
  class: ApprovalClass;
  action: string;
  summary: string;
  createdAt: string;
  timeoutAt: string;
  status: ApprovalStatus;
  reasonRequired: boolean;
  reason: string | null;
  decidedAt: string | null;
  decidedByLabel: string | null;
  signature: string | null;
  tool?: { name: string; input: string; questions?: ToolQuestion[] };
  operation?: {
    state: "pending" | "rejected" | "timed_out" | "dispatching" | "done" | "failed" | "uncertain";
    outcome: string | null;
  };
  assessment?: ToolAssessment | null;
}

/** Was die Entscheidung auf der Karte liest — overview und nyx reichen ihre Sicht einer Freigabe durch. */
export type CardDecisionRequest = Pick<ApprovalRequest, "id" | "tool" | "summary" | "timeoutAt" | "assessment">;

/** BUG-0483: ausdrücklich ohne Passkey freigeben — wirksam nur, solange für dieses Gerät und diese Adresse kein Passkey registriert ist. */
export interface DecideOptions {
  withoutPasskey?: true;
}

/** Port: Hub-HTTP für Freigaben (T112.83). */
export interface ApprovalsClient {
  approvals(status?: ApprovalStatus): Promise<ApprovalRequest[]>;
  decideApproval(
    id: string,
    decision: "approve" | "reject",
    reason?: string,
    answers?: Record<string, string>,
    options?: DecideOptions,
  ): Promise<ApprovalRequest>;
  webauthnAssertOptions(approvalId: string): Promise<unknown>;
  decideApprovalBiometric(
    approvalId: string,
    decision: "approve" | "reject",
    response: unknown,
    reason?: string,
  ): Promise<ApprovalRequest>;
  /** BUG-0483: der Passkey dieses Geräts auf dieser Adresse — die Karte kennt ihn, bevor der Mensch klickt. */
  webauthnStatus(): Promise<{ registered: boolean }>;
  webauthnRegisterOptions(): Promise<unknown>;
  webauthnRegisterVerify(response: unknown): Promise<{ ok: boolean }>;
}

export type ApprovalsTtsStatus = {
  available: boolean;
  engine?: string;
  language?: "de" | "en";
  reason?: string;
  checkedMsAgo?: number;
};

/** Port: TTS für Freigabe-Fragen (Kopie shared/tts, T112.83). */
export interface ApprovalsTtsPort {
  ttsStatus(): Promise<ApprovalsTtsStatus>;
  clipToTtsCap(text: string): { text: string; truncated: boolean };
  ttsPlayer: {
    speak(text: string): Promise<{ stop(): void; ended: Promise<"finished" | "stopped"> }>;
    stop(): void;
  };
}
