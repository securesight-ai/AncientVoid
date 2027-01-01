import { ApprovalRequest, SessionStatus } from "@ancientvoid/contracts";
import { describe, expect, it } from "vitest";
import { fixtureDecision, findLeaks, normalizeText, type Recording, type Secrets } from "../../../src/features/demo/domain/recording.ts";
import { createDemoRouter, shiftTimestamps } from "../../../src/features/demo/domain/router.ts";
import { createDemoState } from "../../../src/features/demo/domain/state.ts";

const ORIGIN = "https://ancientvoid.example";
const T_REC = Date.parse("2026-12-01T10:00:00.000Z");

const recording: Recording = {
  version: 1,
  recordedAt: new Date(T_REC).toISOString(),
  source: "test",
  responses: [
    { method: "GET", path: "/api/sessions", query: "", status: 200, type: "application/json", body: JSON.stringify([{ id: "s-1", status: "working", title: "Draft a migration plan for the config format", updatedAt: "2026-12-01T09:59:00.000Z" }, { id: "s-2", title: "Refactor the login flow and add tests" }]), base64: false },
    { method: "GET", path: "/api/fleet", query: "", status: 200, type: "application/json", body: '{"hosts":[],"sessions":[{"id":"s-1","status":"working"}]}', base64: false },
    { method: "GET", path: "/api/sessions/s-1", query: "", status: 200, type: "application/json", body: '{"id":"s-1","status":"working"}', base64: false },
    { method: "GET", path: "/api/search/all", query: "?q=a", status: 200, type: "application/json", body: '{"q":"a"}', base64: false },
    { method: "GET", path: "/api/search/all", query: "?q=b", status: 200, type: "application/json", body: '{"q":"b"}', base64: false },
    { method: "GET", path: "/api/logo", query: "", status: 200, type: "image/png", body: "AAEC", base64: true },
  ],
  sockets: { "/api/events/s-1/tail": ['{"type":"events","events":[]}'] },
};

const router = (now = T_REC) => createDemoRouter(recording, ORIGIN, () => now, createDemoState(recording, () => now));
const answer = (d: ReturnType<ReturnType<typeof router>["route"]>) => {
  if (d.kind !== "answer") throw new Error("erwartet Demo-Antwort");
  return d.answer;
};

describe("Demo-Router (EPIC-P109, AC-P109-1)", () => {
  it("weist fremde Ursprünge mit 501 demo_unavailable und Warnung ab", () => {
    const a = answer(router().route("GET", "https://evil.example/api/sessions"));
    expect(a.status).toBe(501);
    expect(JSON.parse(a.body)).toEqual({ error: "demo_unavailable" });
    expect(a.warn).toMatch(/fremder Ursprung/);
  });

  it("beantwortet unbekannte Pfade und falsche Methoden mit 501 und Warnung", () => {
    expect(answer(router().route("GET", "/api/nope")).status).toBe(501);
    // T109.4: POST /api/sessions wird vom Demo-Zustand bedient — ohne Body 400, nicht 501.
    expect(answer(router().route("POST", "/api/sessions")).status).toBe(400);
    expect(answer(router().route("POST", "/api/sessions", '{"project":"/demo"}')).status).toBe(201);
  });

  it("lässt statische Dateien des eigenen Ursprungs durch", () => {
    expect(router().route("GET", `${ORIGIN}/play/app/ancientvoid/version.json`).kind).toBe("static");
  });

  it("trifft Query exakt, sonst die erste Aufnahme des Pfads", () => {
    expect(answer(router().route("GET", "/api/search/all?q=b")).body).toBe('{"q":"b"}');
    expect(answer(router().route("GET", "/api/search/all?q=zzz")).body).toBe('{"q":"a"}');
  });

  it("verschiebt Zeitstempel um die Zeit seit der Aufnahme, Binärinhalt bleibt unberührt", () => {
    const later = router(T_REC + 86_400_000);
    expect(answer(later.route("GET", "/api/sessions")).body).toContain('"2026-12-02T09:59:00.000Z"');
    expect(answer(later.route("GET", "/api/logo")).body).toBe("AAEC");
    expect(shiftTimestamps('"x"', 5)).toBe('"x"');
  });

  it("gibt Tickets ohne Hub aus und spielt nur aufgezeichnete Sockets ab", () => {
    expect(JSON.parse(answer(router().route("POST", "/api/events/s-1/tail-ticket")).body)).toEqual({ ticket: "demo" });
    expect(router().socketFrames(`${ORIGIN.replace("https", "wss")}/api/events/s-1/tail?ticket=demo`)).toHaveLength(1);
    expect(router().socketFrames(`${ORIGIN.replace("https", "wss")}/api/terminal/stream`)).toBeUndefined();
    expect(router().socketFrames("wss://evil.example/api/events/s-1/tail")).toBeUndefined();
  });
});

describe("Demo-Zustand: Freigaben (EPIC-P109 T109.2/T109.4)", () => {
  it("liefert für die Bild-Doku vertragsgültige Einschätzungen und passende Session-Zustände", () => {
    const r = createDemoRouter(recording, ORIGIN, () => T_REC, createDemoState(recording, () => T_REC, undefined, "awaiting-approval"));
    const pending = ApprovalRequest.array().parse(JSON.parse(answer(r.route("GET", "/api/approvals?status=pending")).body));
    expect(pending[0]?.assessment).toMatchObject({
      toolRisk: "LOCAL_WRITE",
      securityGate: "CLEAN",
      source: "rules",
      notes: ["ändert eine Datei"],
    });
    const sessions = () => JSON.parse(answer(r.route("GET", "/api/sessions")).body) as { id: string; status: unknown }[];
    expect(SessionStatus.parse(sessions().find((s) => s.id === pending[0]?.sessionId)?.status)).toBe("waiting_approval");
    expect(JSON.parse(answer(r.route("GET", "/api/fleet")).body)).toEqual({
      hosts: [],
      sessions: [{ id: "s-1", status: "waiting_approval" }],
    });
    expect(JSON.parse(answer(r.route("GET", "/api/sessions/s-1")).body)).toEqual({ id: "s-1", status: "waiting_approval" });
    expect(JSON.parse(answer(router().route("GET", "/api/fleet")).body).sessions[0].status).toBe("working");
    expect(answer(r.route("POST", `/api/approvals/${pending[0]!.id}/decide`, '{"decision":"approve"}')).status).toBe(200);
    expect(sessions().find((s) => s.id === pending[0]?.sessionId)?.status).toBe("working");
  });

  it("zeigt zwei offene Freigaben an echten Seed-Sessions und entscheidet sie", () => {
    const r = router();
    const list = JSON.parse(answer(r.route("GET", "/api/approvals?status=pending")).body) as { id: string; sessionId: string }[];
    expect(list.map((a) => a.sessionId)).toEqual(["s-1", "s-2"]);
    const decided = answer(r.route("POST", `/api/approvals/${list[0]!.id}/decide`, '{"decision":"approve"}'));
    expect(JSON.parse(decided.body)).toMatchObject({ status: "approved", operation: { state: "done" } });
    expect(answer(r.route("POST", `/api/approvals/${list[0]!.id}/decide`, '{"decision":"reject"}')).status).toBe(409);
    expect(JSON.parse(answer(r.route("GET", "/api/approvals?status=pending")).body)).toHaveLength(1);
    expect(answer(r.route("POST", `/api/approvals/${list[1]!.id}/decide`, '{"decision":"maybe"}')).status).toBe(400);
  });
});

describe("Aufnahme: Normalisierung und Leck-Prüfung (AC-P109-2)", () => {
  const s: Secrets = { token: "avt_secretsecret123", origin: "http://127.0.0.1:4567", wsOrigin: "ws://127.0.0.1:4567", dataDir: "/tmp/ancientvoid-demo-record-x1", repoRoot: "/srv/work/AncientVoid", home: "/srv/work", hostname: "workstation7" };

  it("ersetzt Token, Ursprung, Pfade und Hostnamen durch Demo-Werte", () => {
    const raw = `{"t":"avt_secretsecret123","u":"http://127.0.0.1:4567/api/x","p":"/srv/work/AncientVoid/a.ts","d":"/tmp/ancientvoid-demo-record-x1/db","h":"workstation7","o":"avt_otherotherother"}`;
    const out = normalizeText(raw, s);
    expect(out).toBe('{"t":"demo","u":"/api/x","p":"/demo/repo/a.ts","d":"/demo/data/db","h":"demo-host","o":"demo"}');
    expect(findLeaks(out, { ...s, user: "alice" })).toEqual([]);
  });

  it("entscheidet ohne Text ab, wenn ein Fund bleibt — dann schreibt demo-record nichts (BUG-0528)", () => {
    // Präparierte Aufnahme: ein Körper, den die Normalisierung nicht erreicht hat.
    const aufnahme = (body: string): Recording => ({
      version: 1, recordedAt: "2026-12-02T10:00:00.000Z", source: "scripts/demo-seed.ts",
      responses: [{ method: "GET", path: "/api/sessions", query: "", status: 200, type: "application/json", body, base64: false }],
      sockets: {},
    });
    const dirty = fixtureDecision(aufnahme('{"note":"/home/alice/privat","owner":"alice"}'), { ...s, user: "alice" });
    expect(dirty.ok).toBe(false);
    if (!dirty.ok) expect(dirty.leaks.join("\n")).toMatch(/pfad: \/home\/alice/);
    // Hinweis am Rande: `/demo/home/…` gilt dem Detektor als Fund (er kennt jedes `/home/`), deshalb ein Datenpfad.
    const clean = fixtureDecision(aufnahme('{"note":"/demo/data/x"}'), { ...s, user: "alice" });
    expect(clean.ok).toBe(true);
    if (clean.ok) {
      expect(clean.text.endsWith("\n")).toBe(true);
      expect(JSON.parse(clean.text)).toEqual(aufnahme('{"note":"/demo/data/x"}'));
    }
  });

  it("meldet verbliebene Lecks statt sie durchzulassen", () => {
    const leaks = findLeaks('{"a":"/home/alice/x","b":"alice","c":"workstation7","d":"avt_secretsecret123"}', { ...s, user: "alice" });
    expect(leaks.join("\n")).toMatch(/pfad: \/home\/alice/);
    expect(leaks.join("\n")).toMatch(/nutzer: alice/);
    expect(leaks.join("\n")).toMatch(/hostname: workstation7/);
    expect(leaks.join("\n")).toMatch(/token/);
  });
});
