/**
 * EPIC-P109 T109.2/T109.4: kleiner deterministischer Demo-Zustand für das, was der Demo-Seed
 * nicht liefert oder was die Touren verändern (Freigaben). Rein: Uhr und Aufnahme kommen herein.
 * Alle Texte sind feste Demo-Texte im Stil des Seeds (Allowlist-Prinzip, AC-P109-2).
 */
import type { Recording } from "./recording.ts";
import type { DemoEvent } from "./tour.ts";
import { createDemoSwarms } from "./swarms.ts";
import { createDemoFabric } from "./fabric.ts";

type Status = "pending" | "approved" | "rejected" | "timed_out";

interface DemoApproval {
  id: string;
  sessionId: string;
  class: "write" | "destructive";
  action: string;
  summary: string;
  createdAt: string;
  timeoutAt: string;
  status: Status;
  reasonRequired: boolean;
  reason: string | null;
  decidedAt: string | null;
  decidedByLabel: string | null;
  signature: string | null;
  tool: { name: string; input: string };
  operation: { state: "pending" | "rejected" | "done"; outcome: string | null };
}

interface StateAnswer {
  status: number;
  body: unknown;
}

export interface DemoState {
  /** `undefined` = nicht zuständig, die Aufnahme antwortet. */
  handle(method: string, path: string, query: URLSearchParams, body: string | undefined): StateAnswer | undefined;
}

function sessionIds(recording: Recording): { id: string; title?: string }[] {
  const hit = recording.responses.find((r) => r.method === "GET" && r.path === "/api/sessions" && r.query === "");
  if (!hit) return [];
  try {
    const list = JSON.parse(hit.body) as { id: string; title?: string }[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const SEEDS = [
  {
    match: /migration plan/i,
    action: "file.write",
    summary: "Write docs/config-migration.md (new file, 42 lines)",
    tool: { name: "Write", input: '{"file_path":"docs/config-migration.md","content":"# Config migration\\n\\n1. Read old format\\n2. Map keys\\n3. Write new format\\n"}' },
  },
  {
    match: /login flow/i,
    action: "shell.exec",
    summary: "Run the test suite: npm test",
    tool: { name: "Bash", input: '{"command":"npm test","description":"Run the test suite"}' },
  },
] as const;

export function createDemoState(recording: Recording, now: () => number, onEvent?: (e: DemoEvent) => void): DemoState {
  const sessions = sessionIds(recording);
  const t0 = now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const approvals: DemoApproval[] = SEEDS.map((s, i) => ({
    id: `demo-approval-${i + 1}`,
    sessionId: (sessions.find((x) => s.match.test(x.title ?? "")) ?? sessions[i] ?? { id: "demo-session" }).id,
    class: "write",
    action: s.action,
    summary: s.summary,
    createdAt: iso(t0 - (2 + i) * 60_000),
    timeoutAt: iso(t0 + 28 * 60_000),
    status: "pending",
    reasonRequired: false,
    reason: null,
    decidedAt: null,
    decidedByLabel: null,
    signature: null,
    tool: { ...s.tool },
    operation: { state: "pending", outcome: null },
  }));

  const swarms = createDemoSwarms(sessions.map((s) => s.id), now, onEvent);
  const fabric = createDemoFabric(now, onEvent);

  return {
    handle(method, path, query, body) {
      if (path.startsWith("/api/swarms")) return swarms.handle(method, path, body);
      if (path.startsWith("/api/fabric/")) return fabric.handle(method, path);
      if (method === "GET" && path === "/api/approvals") {
        const status = query.get("status");
        return { status: 200, body: approvals.filter((a) => !status || a.status === status) };
      }
      const decide = /^\/api\/approvals\/([^/]+)\/decide$/.exec(path);
      if (method === "POST" && decide) {
        const a = approvals.find((x) => x.id === decodeURIComponent(decide[1]!));
        if (!a) return { status: 404, body: { error: "not_found" } };
        if (a.status !== "pending") return { status: 409, body: { error: "already_decided" } };
        let input: { decision?: string; reason?: string } = {};
        try {
          input = JSON.parse(body ?? "{}") as typeof input;
        } catch {
          return { status: 400, body: { error: "invalid_json" } };
        }
        if (input.decision !== "approve" && input.decision !== "reject") return { status: 400, body: { error: "invalid_decision" } };
        a.status = input.decision === "approve" ? "approved" : "rejected";
        a.reason = input.reason ?? null;
        a.decidedAt = iso(now());
        a.decidedByLabel = "Demo";
        // Nichts wird ausgeführt: die Demo meldet das Ergebnis nur als Simulation.
        a.operation = input.decision === "approve" ? { state: "done", outcome: "Simulation — in der Demo wird nichts ausgeführt." } : { state: "rejected", outcome: null };
        onEvent?.("approval.decided");
        return { status: 200, body: a };
      }
      return undefined;
    },
  };
}
