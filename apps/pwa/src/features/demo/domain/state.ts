/**
 * EPIC-P109 T109.2/T109.4: kleiner deterministischer Demo-Zustand für das, was der Demo-Seed
 * nicht liefert oder was die Touren verändern (Freigaben). Rein: Uhr und Aufnahme kommen herein.
 * Alle Texte sind feste Demo-Texte im Stil des Seeds (Allowlist-Prinzip, AC-P109-2).
 * T109.9: die Freigaben tragen die Einschätzung des Gatekeepers, und `?demo=<name>` wählt ein
 * Demo-Szenario — den Ausgangszustand, den die Bild-Doku reproduzierbar ansteuert.
 */
import {
  CreateReviewNoteInput,
  SessionRecord,
  type ApprovalRequest,
  type ReviewNoteView,
  type SessionStatus,
  type ToolAssessment,
} from "@ancientvoid/contracts";
import type { Recording } from "./recording.ts";
import type { DemoEvent } from "./tour.ts";
import { createDemoSwarms } from "./swarms.ts";
import { createDemoFabric } from "./fabric.ts";

interface DemoApproval extends ApprovalRequest {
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
  /** Ändert eine aufgezeichnete Antwort vor der Ausgabe (Demo-Szenario). */
  overlay?(method: string, path: string, body: string): string;
}

/**
 * T109.9: Demo-Szenarien — `?demo=<name>` wählt den Ausgangszustand. Ohne Parameter gilt der
 * Standard: offene Freigaben ohne Karte in „Du bist dran“, also das Ersatz-Banner (G34).
 */
const APPROVAL_SCENARIO = "awaiting-approval";
type DemoScenario = typeof APPROVAL_SCENARIO;
export const readDemoScenario = (search: string): DemoScenario | undefined =>
  new URLSearchParams(search).get("demo") === APPROVAL_SCENARIO ? APPROVAL_SCENARIO : undefined;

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

const MIGRATION_ASSESSMENT: ToolAssessment = {
  toolRisk: "LOCAL_WRITE",
  securityGate: "CLEAN",
  source: "rules",
  confidence: { toolRisk: null, securityGate: null },
  model: null,
  latencyMs: null,
  notes: ["ändert eine Datei"],
};

const SEEDS = [
  {
    match: /migration plan/i,
    action: "file.write",
    summary: "Write docs/config-migration.md (new file, 42 lines)",
    tool: { name: "Write", input: '{"file_path":"docs/config-migration.md","content":"# Config migration\\n\\n1. Read old format\\n2. Map keys\\n3. Write new format\\n"}' },
    assessment: MIGRATION_ASSESSMENT,
  },
  {
    match: /login flow/i,
    action: "shell.exec",
    summary: "Run the test suite: npm test",
    tool: { name: "Bash", input: '{"command":"npm test","description":"Run the test suite"}' },
    assessment: null,
  },
] as const;

export function createDemoState(recording: Recording, now: () => number, onEvent?: (e: DemoEvent) => void, scenario?: DemoScenario): DemoState {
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
    ...(scenario === APPROVAL_SCENARIO && s.assessment ? { assessment: s.assessment } : {}),
  }));

  const swarms = createDemoSwarms(sessions.map((s) => s.id), now, onEvent);
  const fabric = createDemoFabric(now, onEvent);

  // T109.4: schreibende Aktionen der Touren — nur im Demo-Zustand, begrenzt je Seitenaufruf.
  const MAX_NEW = 5;
  const MAX_TEXT = 2000;
  const created: SessionRecord[] = [];
  const notesBySession = new Map<string, ReviewNoteView[]>();
  const knownSession = (id: string) => sessions.some((s) => s.id === id) || created.some((s) => s.id === id);
  const parseBody = (body: string | undefined): Record<string, unknown> | undefined => {
    try {
      const v = JSON.parse(body ?? "{}") as unknown;
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  };

  const overlay = (method: string, path: string, body: string): string => {
    if (method !== "GET") return body;
    // Die Übersicht verwendet /api/fleet, die Session-Ansicht /api/sessions/:id.
    // `waiting_approval` gilt nur im Bild-Doku-Szenario; neue Sessions erscheinen immer.
    const markWaiting = (session: { id?: string } | null) => {
      if (scenario !== APPROVAL_SCENARIO || !session || !approvals.some((a) => a.sessionId === session.id && a.status === "pending")) return session;
      return { ...session, status: "waiting_approval" satisfies SessionStatus };
    };
    if (path === "/api/fleet") {
      const fleet = JSON.parse(body) as { sessions: { id: string }[] };
      return JSON.stringify({ ...fleet, sessions: [...fleet.sessions.map(markWaiting), ...created] });
    }
    if (path === "/api/sessions") {
      return JSON.stringify([...(JSON.parse(body) as { id: string }[]).map(markWaiting), ...created]);
    }
    if (/^\/api\/sessions\/[^/]+$/.test(path)) {
      return JSON.stringify(markWaiting(JSON.parse(body) as { id: string } | null));
    }
    return body;
  };

  return {
    handle(method, path, query, body) {
      if (path.startsWith("/api/swarms")) return swarms.handle(method, path, body);
      if (path.startsWith("/api/fabric/")) return fabric.handle(method, path);
      if (method === "GET" && path === "/api/approvals") {
        const status = query.get("status");
        return { status: 200, body: approvals.filter((a) => !status || a.status === status) };
      }
      if (method === "POST" && path === "/api/sessions") {
        const input = parseBody(body);
        if (!input) return { status: 400, body: { error: "invalid_json" } };
        if (typeof input.project !== "string" || !input.project.trim()) return { status: 400, body: { error: "invalid_project" } };
        if (input.prompt !== undefined && (typeof input.prompt !== "string" || input.prompt.length > MAX_TEXT)) return { status: 400, body: { error: "invalid_prompt" } };
        if (created.length >= MAX_NEW) return { status: 429, body: { error: "demo_limit" } };
        const record = SessionRecord.parse({
          id: `demo-session-${created.length + 1}`,
          adapter: typeof input.adapter === "string" && input.adapter ? input.adapter : "demo",
          project: input.project,
          worktreeSha: null,
          workspaceMode: "direct",
          model: typeof input.model === "string" ? input.model : null,
          status: "working",
          createdAt: iso(now()),
          budgetUsd: null,
          adapterVersion: "0.1.0",
          updatedAt: iso(now()),
          title: typeof input.title === "string" && input.title ? input.title : typeof input.prompt === "string" && input.prompt ? input.prompt.split("\n")[0]!.slice(0, 80) : null,
        });
        created.push(record);
        onEvent?.("session.created");
        return { status: 201, body: record };
      }
      const detail = /^\/api\/sessions\/([^/]+)$/.exec(path);
      if (method === "GET" && detail) {
        const found = created.find((s) => s.id === decodeURIComponent(detail[1]!));
        if (found) return { status: 200, body: found };
      }
      const steer = /^\/api\/sessions\/([^/]+)\/steer$/.exec(path);
      if (method === "POST" && steer) {
        const id = decodeURIComponent(steer[1]!);
        if (!knownSession(id)) return { status: 404, body: { error: "not_found" } };
        const input = parseBody(body);
        if (!input) return { status: 400, body: { error: "invalid_json" } };
        const text = input.text ?? input.prompt;
        if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT) return { status: 400, body: { error: "invalid_text" } };
        // Nichts wird ausgeführt: die Nachricht gilt als übergeben, der Text bleibt im Demo-Zustand.
        onEvent?.("message.sent");
        return { status: 200, body: { ok: true } };
      }
      const reviews = /^\/api\/sessions\/([^/]+)\/reviews$/.exec(path);
      if (reviews) {
        const id = decodeURIComponent(reviews[1]!);
        if (method === "GET") {
          const items = notesBySession.get(id);
          if (items) return { status: 200, body: { items, journalSkippedLines: 0 } };
        }
        if (method === "POST") {
          if (!knownSession(id)) return { status: 404, body: { error: "not_found" } };
          const parsed = CreateReviewNoteInput.safeParse(parseBody(body));
          if (!parsed.success) return { status: 400, body: { error: "invalid_note" } };
          const items = notesBySession.get(id) ?? [];
          if (items.length >= MAX_NEW) return { status: 429, body: { error: "demo_limit" } };
          const note: ReviewNoteView = {
            id: crypto.randomUUID(),
            sessionId: id,
            basis: { ...parsed.data.basis, headSha: parsed.data.basis.headSha ?? null },
            anchor: parsed.data.anchor,
            text: parsed.data.text,
            status: "open",
            createdAt: iso(now()),
            updatedAt: iso(now()),
            sentAt: null,
            operationId: null,
            sendDetail: null,
            anchorState: "valid",
            staleReason: null,
          };
          items.push(note);
          notesBySession.set(id, items);
          onEvent?.("review.noted");
          return { status: 201, body: { note } };
        }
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
    overlay,
  };
}
