import { describe, expect, it } from "vitest";
import {
  ArtexCreateTask,
  ArtexFindingsList,
  ArtexHealth,
  ArtexLlmProfilesResponse,
  ArtexLoginResponse,
  ArtexTask,
  artexTaskDone,
  SCAN_FINDINGS_MAX,
  ScanFinding,
  ScanProfile,
  ScanBackendKind,
  ScanBackendDecl,
} from "@ancientvoid/contracts";

/**
 * EPIC-P93 T93.4: Contract-Unit an festgemachten ARTEX-Antworten. Die Fixtures sind
 * die Formen des ARTEX-Stands `16d3a3f5` (server/dto.go, server/server.go,
 * db/config.go), anonymisiert und secret-gescannt. Sie sind die Messlatte für
 * AC-P93-3 (harte Validierung, K5-Kappen werden gemessen) — Formfremdes wird
 * abgewiesen, nicht geraten (PRD §8.5).
 */

// POST /api/auth/login — server/auth.go (`writeJSON(200, {token})`).
const loginFixture = { token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ0.pinned" };

// GET /api/health — server/server.go: ohne Token nur `{ok}`, erst mit Token vollständig.
const healthFixture = { ok: true, service: "artex", version: "16d3a3f", build: "16d3a3f (2026-11-30)" };

// GET /api/llm/profiles — das DTO der HTTP-Schicht (`server/dto.go`): die id als String.
const profilesFixture = {
  profiles: [
    { id: "7", name: "halogen", model: "Qwen3.8-Flash-Next-uncensored", rate_per_second: 0, rate_per_minute: 0, context_window_k: 200, thinking_type: "", reasoning_effort: "" },
  ],
};

// POST /api/tasks → TaskDTO (server/dto.go), hier auf dem Zustand nach dem Anlegen.
const taskFixture = {
  id: "4711",
  exploration_id: 12,
  name: "",
  pinned: false,
  pinned_at: "",
  description: "Hub-Auftrag: Ziel 100.64.0.7 (Profil mission)",
  goal: "Zeige, dass der Login gegen 100.64.0.7 anmeldbar ist, und belege jeden Fund mit Evidence.",
  status: "running",
  created_at: "2026-12-01T09:00:00Z",
  created_unix: 1_796_100_000,
  completed_at: "",
  completed_unix: 0,
  last_activity_unix: 1_796_100_100,
  paused: false,
  queued: false,
  tokens: { input: 0, output: 0 },
  goals_total: 1,
  goals_met: 0,
  in_flight: 1,
  findings: { critical: 0, high: 1, medium: 0, low: 0 },
  llm_profile_ids: [7],
  llm_rotate: false,
  llm_failover_state: "",
  source_task_ids: [],
};

// GET /api/exploration/findings?task=4711 — nacktes Array von FindingDTO (live, BUG-0319).
const findingsFixture = [
    {
      traffic_count: 3,
      evidence_version: 2,
      report_evidence_version: 0,
      report_stale: false,
      poe_level: 2,
      verification_status: "verified",
      verification_note: "",
      counterevidence: "",
      confidence_rationale: "Response echoes the injected marker.",
      id: "f-0001",
      finding_id: "finding-0001",
      vulnclass: "SQL injection",
      name: "Login form reflects injected SQL marker",
      severity: "high",
      status: "confirmed",
      report_state: "none",
      summary: "Der Login spiegelt das Injektionsmarker zurück.",
      evidence: "POST /login user=admin'--",
      ts: "2026-12-01T09:12:00Z",
      assets: [{ id: "a-3", type: "url", label: "100.64.0.7" }],
      task_id: "4711",
      task_description: "Hub-Auftrag: Ziel 100.64.0.7 (Profil mission)",
    },
    {
      id: "f-0002",
      vulnclass: "Verbose error page",
      severity: "low",
      status: "pending",
      verification_status: "unverified",
      summary: "",
      evidence: "",
      ts: "2026-12-01T09:20:00Z",
      task_id: "4711",
    },
];

describe("ARTEX-Antworten (festgemachte Fixtures, Stand 16d3a3f5)", () => {
  it("liest Login, Health und Profile in der festgemachten Form", () => {
    expect(ArtexLoginResponse.parse(loginFixture).token).toBeTruthy();
    expect(ArtexHealth.parse(healthFixture).service).toBe("artex");
    expect(ArtexLlmProfilesResponse.parse(profilesFixture).profiles[0]?.name).toBe("halogen");
    expect(ArtexLlmProfilesResponse.parse(profilesFixture).profiles[0]?.id).toBe(7);
  });

  it("liest Task und Fundeliste in der Form, die ARTEX wirklich sendet", () => {
    expect(ArtexTask.parse(taskFixture).status).toBe("running");
    const liste = ArtexFindingsList.parse(findingsFixture);
    expect(liste).toHaveLength(2);
    expect(liste[0]?.severity).toBe("high");
    expect(liste[0]?.verification_status).toBe("verified");
  });

  it("liest die Profil-id als Zahl, auch wenn ARTEX sie als String schreibt (BUG-0319)", () => {
    // Live gemessen am 30.11.2026 gegen 0.7.1: GET /api/llm/profiles antwortet mit
    // `{"profiles":[{"id":"1",…}]}` — die DTO-Schicht serialisiert int64 als String
    // (`server/dto.go: i64s`). Der Adapter braucht die Zahl für `llm_profile_ids`.
    const live = { profiles: [{ id: "1", name: "halogen", format: "openai", model: "halogen-qwen3.8-flash-next-uncensored-iq4xs" }] };
    expect(ArtexLlmProfilesResponse.parse(live).profiles[0]?.id).toBe(1);
  });

  it("liest die Funde eines Auftrags als nacktes Array — der Task-Zweig paginiert nicht (BUG-0319)", () => {
    // Live gemessen am 30.11.2026: `GET /api/exploration/findings?task=1` antwortet mit
    // einem nackten Array (server.go: Paginierung nur ohne `task`-Parameter, Cap 200).
    const live = [
      { id: "1", finding_id: "1", vulnclass: "sqli", severity: "high", status: "pending", verification_status: "unverified", summary: "Marker im Login.", assets: [{ id: "1", type: "domain", label: "example.com" }], ts: "2026-12-01T09:20:00Z" },
    ];
    expect(ArtexFindingsList.parse(live)).toHaveLength(1);
    expect(ArtexFindingsList.parse(live)[0]?.severity).toBe("high");
  });

  it("kennt `timeout` als abschließenden Zustand — live gemessen, nicht erdacht (BUG-0314)", () => {
    // Echte Antwort von GET /api/tasks/1 einer laufenden ARTEX-Instanz (0.7.1, 30.11.2026):
    // Ein Auftrag, der im Zeit- oder Budget-Limit endet, endet mit `timeout`.
    const liveTimeout = { id: "1", status: "timeout", description: "Smoke-Test der Sandbox-Kette.", goal: "…", end_reason: null, completed_at: "2026-11-30T20:49:12Z" };
    expect(ArtexTask.parse(liveTimeout).status).toBe("timeout");
    expect(artexTaskDone("timeout")).toBe(true);
  });

  it("weist formfremde Antworten ab statt sie zu raten (fail loud)", () => {
    expect(ArtexLoginResponse.safeParse({ token: 7 }).success).toBe(false);
    expect(ArtexHealth.safeParse({ ok: "ja" }).success).toBe(false);
    expect(ArtexTask.safeParse({ id: "1", status: "fertig" }).success).toBe(false);
    expect(ArtexFindingsList.safeParse([{ id: "f", vulnclass: "", severity: "katastrophal", status: "pending" }]).success).toBe(false);
    expect(ArtexFindingsList.safeParse([{ id: 1 }]).success).toBe(false);
  });

  it("nimmt den Task-Payload, den der Adapter selbst schickt", () => {
    const payload = ArtexCreateTask.parse({
      description: "Hub-Auftrag: Ziel 100.64.0.7 (Profil mission)",
      goal: "Zeige, dass der Login gegen 100.64.0.7 anmeldbar ist.",
      llm_profile_ids: [7],
      timeout_seconds: 900,
    });
    expect(payload.llm_profile_ids).toEqual([7]);
    expect(ArtexCreateTask.safeParse({ description: "x", goal: "" }).success).toBe(false);
  });
});

describe("Additive Erweiterung (P93) — Bestehendes bleibt grün", () => {
  it("kennt die Backend-Arten mit Deck als Default", () => {
    expect(ScanBackendKind.parse("artex")).toBe("artex");
    expect(ScanBackendKind.parse("deck-http")).toBe("deck-http");
    expect(ScanBackendKind.safeParse("mcp").success).toBe(false);
    expect(ScanBackendDecl.parse({ id: "deck", label: "Deck", url: "http://127.0.0.1:3020" }).kind).toBe("deck-http");
  });

  it("kennt das neue Profil `mission` und die alten drei", () => {
    expect(ScanProfile.parse("mission")).toBe("mission");
    for (const p of ["quick", "services", "full"]) expect(ScanProfile.parse(p)).toBe(p);
  });

  it("misst die K5-Kappen an der Findings-Liste", () => {
    const fund = { ref: "f-1", severity: "high", vulnclass: "x", confidence: null, asset: null, summary: "y" };
    expect(ScanFinding.parse(fund).severity).toBe("high");
    expect(ScanFinding.safeParse({ ...fund, summary: "z".repeat(1_001) }).success).toBe(false);
    const artexFund = { id: "f-1", vulnclass: "x", severity: "high", status: "pending", summary: "y" };
    const liste = (n: number) => Array.from({ length: n }, (_, i) => ({ ...artexFund, id: `f-${i}` }));
    expect(ArtexFindingsList.safeParse(liste(SCAN_FINDINGS_MAX)).success).toBe(true);
    expect(ArtexFindingsList.safeParse(liste(SCAN_FINDINGS_MAX + 1)).success).toBe(false);
  });

  it("lässt die Backend-Deklaration nur mit Dateireferenz fürs Secret zu (ADR-0011)", () => {
    const zeile = { id: "artex", kind: "artex", label: "ARTEX", url: "http://127.0.0.1:8080", credentialsFile: "~/.config/ancientvoid/artex.cred", llmProfile: "halogen" };
    const deklariert = ScanBackendDecl.parse(zeile);
    expect(deklariert.profiles).toContain("quick");
    expect(ScanBackendDecl.safeParse({ ...zeile, password: "klartext" }).success).toBe(false); // ADR-0011: ein Secret-Feld in der Konfiguration ist laut
    expect(ScanBackendDecl.safeParse({ ...zeile, url: "http://[bad" }).success).toBe(false);
    expect(ScanBackendDecl.safeParse({ ...zeile, profiles: ["mission", "basteln"] }).success).toBe(false);
  });
});
