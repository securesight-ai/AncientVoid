import { describe, expect, it, beforeEach } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createScanArtexBackend } from "../../../src/features/scan/application/backend-artex.ts";
import { ScanBackendError } from "../../../src/features/scan/application/backend.ts";
import { SCAN_FINDINGS_MAX } from "@ancientvoid/contracts";

/**
 * EPIC-P93 T93.2/T93.4: der ARTEX-Adapter gegen eine injizierte ARTEX-Antwort
 * (Formen aus server/dto.go und server/server.go, Stand 16d3a3f5). Kein Port,
 * keine Wanduhr-Trickserei — die Pfade sind klein gehalten.
 */

type Log = { path: string; method: string; body: string; auth: string | null }[];

const health = { ok: true, service: "artex", version: "16d3a3f", build: "x" };
const profiles = { profiles: [{ id: "7", name: "halogen", model: "m", rate_per_second: 0, rate_per_minute: 0, context_window_k: 200 }] };
const task = (status: string) => ({ id: "4711", status, description: "Hub-Auftrag", goal: "g" });
// Der Task-Zweig antwortet nacktem Array (live gemessen, BUG-0319).
const findingsList = [
  { id: "f-1", finding_id: "handle-1", vulnclass: "SQL injection", severity: "high", status: "confirmed", verification_status: "verified", summary: "Login spiegelt das Marker.", assets: [{ id: "a-1", type: "url", label: "100.64.0.7" }], ts: "2026-12-01T09:12:00Z" },
];

/** Antwortform wie bei ARTEX; `status` nur bei den Fehlerfällen gesetzt. */
type Antwort = { status?: number; body: unknown };

function server(log: Log, over: Record<string, () => Antwort> = {}) {
  let pollCount = 0;
  let logins = 0;
  return async (url: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(url);
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization ?? null;
    log.push({ path: u.pathname, method: init?.method ?? "GET", body: String(init?.body ?? ""), auth });
    const hit = over[u.pathname]?.();
    if (hit) return Response.json(hit.body ?? {}, hit.status ? { status: hit.status } : undefined);
    if (u.pathname === "/api/auth/login") return Response.json({ token: `jwt-${++logins}` });
    if (u.pathname === "/api/health") return Response.json(health);
    if (u.pathname === "/api/llm/profiles") return Response.json(profiles);
    if (u.pathname === "/api/tasks" && init?.method === "POST") return Response.json(task("queued"));
    if (u.pathname === "/api/tasks/4711/assets" && init?.method === "POST") return Response.json({ ok: true });
    if (u.pathname === "/api/tasks/4711") return Response.json(task(pollCount++ === 0 ? "running" : "done"));
    if (u.pathname === "/api/exploration/findings") return Response.json(findingsList);
    return Response.json({ error: "not found" }, { status: 404 });
  };
}

let dir: string;
let log: Log;
let credFile: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "artex-test-"));
  credFile = join(dir, "artex.cred");
  await writeFile(credFile, "ARTEX:geheim\n", "utf8");
  log = [];
});

function backend(over: Record<string, () => Antwort> = {}, opts: { pollIntervalMs?: number; timeoutMs?: number; llmProfile?: string | null } = {}) {
  return createScanArtexBackend(
    { url: "http://artex.invalid", credentialsFile: credFile, pollIntervalMs: opts.pollIntervalMs ?? 5, timeoutMs: opts.timeoutMs ?? 5_000, ...opts },
    { readFile: async (p: string) => (await import("node:fs/promises")).readFile(p, "utf8").catch(() => null), httpGet: server(log, over) },
  );
}

describe("ARTEX-Adapter (T93.2)", () => {
  it("loggt sich einmal und benutzt das Token für alles danach", async () => {
    await backend().probe();
    const logins = log.filter((l) => l.path === "/api/auth/login");
    expect(logins).toHaveLength(1);
    expect(logins[0]?.auth).toBeNull();
    expect(log.filter((l) => l.path === "/api/health").every((l) => l.auth === "Bearer jwt-1")).toBe(true);
  });

  it("erneuert das Token bei 401 genau einmal und scheitert laut beim zweiten Mal", async () => {
    let healthHits = 0;
    await backend({
      "/api/health": () => {
        healthHits += 1;
        if (healthHits === 1) return { status: 401, body: { error: "unauthorized" } };
        return { body: health };
      },
    }).probe();
    expect(log.filter((l) => l.path === "/api/auth/login")).toHaveLength(2);
    await expect(backend({ "/api/health": () => ({ status: 401, body: { error: "unauthorized" } }) }).probe()).rejects.toThrow(/verweigert/);
  });

  it("beweist beim Probe beides: Token und Dienstkennung", async () => {
    await expect(backend({ "/api/health": () => ({ body: { ok: true } }) }).probe()).rejects.toThrow(/Dienstkennung/);
    await expect(backend({ "/api/health": () => ({ body: { ok: false, service: "artex" } }) }).probe()).rejects.toThrow(/ok: false/);
  });

  it("legt Auftrag an, hängt den Scope an, wartet und holt die Funde", async () => {
    const ergebnis = await backend().scan("100.64.0.7", "mission");
    expect(log.map((l) => l.path)).toEqual(["/api/auth/login", "/api/tasks", "/api/tasks/4711/assets", "/api/tasks/4711", "/api/tasks/4711", "/api/exploration/findings"]);
    const angelegt = JSON.parse(log[1]!.body) as { description: string; goal: string };
    expect(angelegt.goal).toContain("100.64.0.7");
    expect(angelegt.goal.length).toBeGreaterThanOrEqual(80);
    expect(JSON.parse(log[2]!.body)).toEqual({ scope: [{ kind: "ip", value: "100.64.0.7" }] });
    expect(ergebnis.parsed.findings).toEqual([
      { ref: "handle-1", severity: "high", vulnclass: "SQL injection", confidence: "verified", asset: "100.64.0.7", summary: "Login spiegelt das Marker." },
    ]);
    expect(ergebnis.parsed.hosts).toEqual([]);
  });

  it("eine gekappte Fundliste bleibt sichtbar (K5, Premortem 3)", async () => {
    // ARTEX liefert auf dem Task-Pfad höchstens SCAN_FINDINGS_MAX Funde; ist die Liste voll,
    // kann sie gekappt sein — und genau das sagt der Adapter, statt still zu kürzen.
    const voll = Array.from({ length: SCAN_FINDINGS_MAX }, (_, i) => ({
      id: `f-${i}`, vulnclass: "x", severity: "low", status: "pending", verification_status: "unverified", summary: `Fund ${i}`,
    }));
    const ergebnis = await backend({
      "/api/exploration/findings": () => ({ body: voll }),
    }).scan("100.64.0.7", "mission");
    expect(ergebnis.parsed.findings).toHaveLength(SCAN_FINDINGS_MAX);
    expect(ergebnis.output).toContain("könnte unvollständig sein");
  });

  it("ein Auftrag im Limit (timeout) behält die Funde und bleibt sichtbar (BUG-0314)", async () => {
    const ergebnis = await backend({ "/api/tasks/4711": () => ({ body: task("timeout") }) }).scan("100.64.0.7", "mission");
    expect(ergebnis.parsed.findings).toHaveLength(1);
    expect(ergebnis.output).toContain("[ARTEX: Auftrag im Limit beendet (timeout)");
  });

  it("gibt den Goal-Text des Menschen weiter, wenn er einen hat (mission)", async () => {
    await backend().scan("100.64.0.7", "mission", undefined, { goal: "Zeige, dass der Login gegen 100.64.0.7 anmeldbar ist, und belege jeden Fund." });
    expect((JSON.parse(log[1]!.body) as { goal: string }).goal).toMatch(/anmeldbar/);
  });

  it("der Goal nennt das Ziel, sonst lehnt ARTEX den Auftrag ab (BUG-0322)", async () => {
    await backend().scan("100.64.0.7", "mission", undefined, { goal: "Zeige, dass die Kette durchläuft, und belege jeden Fund mit Evidence und Konfidenz." });
    expect((JSON.parse(log[1]!.body) as { goal: string }).goal).toContain("100.64.0.7");
  });

  it("ein Goal mit Zielnennung bleibt unverändert (BUG-0322)", async () => {
    const goal = "Zeige, dass die Kette gegen 100.64.0.7 durchläuft, und belege jeden Fund mit Konfidenz.";
    await backend().scan("100.64.0.7", "mission", undefined, { goal });
    expect((JSON.parse(log[1]!.body) as { goal: string }).goal).toBe(goal);
  });

  it("löst den Profilnamen beim Backend zur id auf (AC-P93-7)", async () => {
    await backend().scan("100.64.0.7", "mission", undefined, { llmProfile: "halogen" });
    expect(log.map((l) => l.path)).toContain("/api/llm/profiles");
    expect(JSON.parse(log[2]!.body)).toMatchObject({ llm_profile_ids: [7] });
  });

  it("ARTEX bekommt eine kürzere Zeitgrenze als der Hub — die Settle-Runde braucht Luft (BUG-0321)", async () => {
    await backend({}, { timeoutMs: 300_000 }).scan("100.64.0.7", "mission");
    expect((JSON.parse(log[1]!.body) as { timeout_seconds: number }).timeout_seconds).toBe(225);
  });

  it("bei langer Leine bleibt die Settle-Luft bei fünf Minuten — die gemessene Runde braucht ~110 s (BUG-0321)", async () => {
    await backend({}, { timeoutMs: 1_800_000 }).scan("100.64.0.7", "mission");
    expect((JSON.parse(log[1]!.body) as { timeout_seconds: number }).timeout_seconds).toBe(1500);
  });

  it("nimmt eine Profil-id direkt und fragt dann nicht die Liste", async () => {
    await backend().scan("100.64.0.7", "mission", undefined, { llmProfile: "7" });
    expect(log.map((l) => l.path)).not.toContain("/api/llm/profiles");
    expect(JSON.parse(log[1]!.body)).toMatchObject({ llm_profile_ids: [7] });
  });

  it("ein unbekannter Profilname ist laut, nie ein stiller Default", async () => {
    const err = await backend().scan("100.64.0.7", "mission", undefined, { llmProfile: "unbekannt" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScanBackendError);
    expect((err as ScanBackendError).state).toBe("config");
    expect(log.map((l) => l.path)).toEqual(["/api/auth/login", "/api/llm/profiles"]);
  });

  it("meldet die Auftrags-id des Backends, sobald der Auftrag steht (BUG-0324)", async () => {
    const gemeldet: string[] = [];
    await backend().scan("100.64.0.7", "mission", undefined, { onSourceRef: (ref) => { gemeldet.push(ref); } });
    expect(gemeldet).toEqual(["4711"]);
    // gemeldet wird es nach dem Anlegen — vorher gibt es nichts wiederzufinden
    expect(log.map((l) => l.path).indexOf("/api/tasks") ).toBeLessThan(log.length - 1);
  });

  it("holt das Ergebnis eines bestehenden Auftrags, ohne ihn neu anzulegen (BUG-0324)", async () => {
    const ergebnis = await backend().resume!("4711");
    expect(log.map((l) => l.path)).toEqual(["/api/auth/login", "/api/tasks/4711", "/api/tasks/4711", "/api/exploration/findings"]);
    expect(ergebnis.parsed.findings).toHaveLength(1);
    expect(ergebnis.parsed.findings[0]!.severity).toBe("high");
  });

  it("meldet einen fehlgeschlagenen Auftrag als Fehler, nicht als leeren Erfolg", async () => {
    const err = await backend({ "/api/tasks/4711": () => ({ body: task("failed") }) }).scan("100.64.0.7", "mission").catch((e: unknown) => e);
    expect((err as ScanBackendError).state).toBe("unreachable");
    expect((err as Error).message).toMatch(/fehlgeschlagen/);
  });

  it("formfremde Antwort ist ein Protocol-Fehler (fail loud, PRD §8.5)", async () => {
    const err = await backend({ "/api/exploration/findings": () => ({ body: [{ anything: 1 }] }) }).scan("100.64.0.7", "mission").catch((e: unknown) => e);
    expect((err as ScanBackendError).state).toBe("protocol");
  });

  it("die Zeitgrenze des Hubs tötet sichtbar (K9)", async () => {
    const err = await backend({ "/api/tasks/4711": () => ({ body: task("running") }) }, { pollIntervalMs: 5, timeoutMs: 20 }).scan("100.64.0.7", "mission").catch((e: unknown) => e);
    expect((err as ScanBackendError).state).toBe("unreachable");
    expect((err as Error).message).toMatch(/Zeitgrenze/);
  });

  it("ohne Credential-Datei geht nichts (ADR-0011)", async () => {
    await rm(credFile);
    const err = await backend().probe().catch((e: unknown) => e);
    expect((err as ScanBackendError).state).toBe("config");
  });
});
