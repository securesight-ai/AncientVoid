import type { KnowledgeStatus } from "@ancientvoid/contracts";
import { ago } from "./ago.ts";

const STATE_LABEL: Record<KnowledgeStatus["state"], string> = {
  unknown: "nie geprüft",
  ok: "erreichbar",
  unreachable: "nicht erreichbar",
  unauthorized: "Zugang abgelehnt",
  protocol: "Protokollfehler",
  "tool-error": "Fehler der Quelle",
};

export function statusText(s: KnowledgeStatus): { text: string; ok: boolean | null } {
  if (s.state === "unknown") return { text: STATE_LABEL.unknown, ok: null };
  const parts = [STATE_LABEL[s.state], s.detail, s.failures > 1 ? `${s.failures}× in Folge` : null, s.at ? ago(s.at) : null].filter(Boolean);
  return { text: parts.join(" · "), ok: s.state === "ok" };
}
