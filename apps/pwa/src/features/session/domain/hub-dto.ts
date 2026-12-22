/**
 * DTOs der Flotten-, Adapter-, Freigabe- und Nutzungs-Sicht der Session (T112.104).
 * Kopie aus shared/api.ts (EPIC-P112 T112.104): dieselben Antworten lesen app/ und
 * andere Features aus ihren eigenen Kopien.
 */
import type { RewriteEngine, SkippedEngine } from "@ancientvoid/contracts";

type ApprovalClass = "read" | "write" | "destructive";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "timed_out";

/** T7.2 — lokal für Hub-Antworttypen (PWA-Approvals-Feature hat eigene Ports). */
interface ToolQuestion {
  question: string;
  header?: string;
  options: { label: string; description?: string }[];
  multiSelect: boolean;
  required?: boolean;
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
  /** T7.2: a provider's own tool request or question. */
  tool?: { name: string; input: string; questions?: ToolQuestion[] };
  /** T7.3: what the decision released and what became of it. */
  operation?: { state: "pending" | "rejected" | "timed_out" | "dispatching" | "done" | "failed" | "uncertain"; outcome: string | null };
  /** T7.9: the gatekeeper's label (never a decision). */
  assessment?: ToolAssessment | null;
}

interface ToolAssessment {
  toolRisk: "READ_ONLY" | "LOCAL_WRITE" | "DESTRUCTIVE" | "EXFILTRATION";
  securityGate: "CLEAN" | "WARNING" | "CRITICAL_BLOCK";
  source: "model" | "rules" | "fallback";
  confidence: { toolRisk: number | null; securityGate: number | null };
  model: string | null;
  latencyMs: number | null;
  notes: string[];
}

/** ADR-0017 — one host in the fleet overview. */
export interface FleetHost {
  hostId: string;
  /** Readable host name (own hostname / peer tailnet name). */
  label?: string;
  self: boolean;
  url: string | null;
  state: "reachable" | "stale" | "offline" | "incompatible" | "unauthorized";
  lastSyncAt: string | null;
  detail: string | null;
  sessions: number;
}

type ToolGate = "native" | "sandbox" | "allowlist" | "bypass" | "none";
export interface HarnessFeatures {
  followUp: boolean;
  interrupt: boolean;
  toolGate: ToolGate;
  questions: boolean;
  modelChoice: "start" | "none";
  /** ADR-0033: model changeable after the start. Absent on older hubs. */
  modelSwitch?: boolean;
  /** EPIC-P117 (ADR-0155 §2): a model for exactly one turn, bound by a restart. Absent or "none" = off — the choice is not offered. */
  turnModel?: "none" | "restart";
  /** ADR-0158: die Effort-Stufe ist wählbar (Stufen je Modell im Katalog). */
  effortChoice?: boolean;
  /** ADR-0033: selectable permission modes, provider-specific names. */
  permissionModes?: readonly string[];
  skills: boolean;
  agents: boolean;
  images: boolean;
  files: boolean;
  contextFork: boolean;
  /** ADR-0155 §3 (EPIC-P117): der Adapter liest eine Zweitmeinung isoliert; fehlt, bleibt das Ziel gesperrt. */
  isolatedReview?: boolean;
}

export interface AdapterInfo {
  id: string;
  version: string;
  capabilities: { reasoning: boolean; tools: boolean; cost: boolean; steer: boolean; /** ADR-0085: Zustellung mitten im laufenden Zug zugesagt (Pi). */ midTurnInput?: boolean; /** ADR-0076: "live" = Eingaben laufen mitten im Zug durch. */ promptDelivery?: "live" | "next-turn"; usage: boolean; contextWindowTokens?: number | null; features: HarnessFeatures; /** ADR-0036: external continuation command; absent = none declared. */ resume?: { argv: string[]; ref: "native" | "token"; hub?: true; auto?: true }; /** ADR-0042: slash commands the harness provably executes when driven; absent/empty = none — show that honestly. */ commands?: readonly { name: string; description: string; scope: "start" | "steer" | "both" }[] };
  /** BUG-0061: server-side truth whether "Verbessern" has a one-shot
   * enhancer for this registration. Absent = older hub → the composer's
   * legacy id-set fallback decides. */
  enhance?: boolean;
}

export interface ModelOption {
  id: string;
  label?: string;
  /** ADR-0158: Effort-Stufen, die dieses Modell kennt (schwächste zuerst); fehlt = keine wählbar. */
  efforts?: readonly string[];
  /** ADR-0158: Standard des Anbieters — nur Anzeige. */
  defaultEffort?: string;
}

interface UsageWindow {
  id: string;
  utilization: number;
  resetsAt: string;
}

interface UsageQuota {
  windows: UsageWindow[];
  overageAvailable?: boolean;
  overageBlockedReason?: string;
}

export interface AdapterUsage {
  adapterId: string;
  /** Adapter-type capability (ADR-0004) — false means "verified absent for
   * this adapter", never a guess. */
  supported: boolean;
  /** null: no observation yet (or unsupported) — never a stale/implied 0%. */
  quota: UsageQuota | null;
  observedAt: string | null;
}

export interface EnhanceResult {
  enhanced: string;
  costUsd?: number;
  latencyMs: number;
  /** Absent on hubs before EPIC-P68. */
  engine?: RewriteEngine;
  skipped?: SkippedEngine[];
}
