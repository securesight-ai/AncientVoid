import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { createOperationStore } from "../../../src/features/approvals/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { ScanService, type ScanServiceConfig } from "../../../src/features/scan/application/service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import type { ScanBackendDecl } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { createSessionManager, testSessionCollaborators } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/**
 * EPIC-P93 über die echte HTTP-Naht: die Weiche zeigt beide Backends, das Profil
 * je Backend liegt unter `/api/settings` (Policy `settings.manage`) und ist nur
 * bei ARTEX änderbar (AC-P93-7); ein Lauf geht an das Backend, das das Profil
 * bedient. Beide Backends sind injizierte Fakes — kein echter Port nach außen.
 */

const DECK: ScanBackendDecl = {
  id: "deck",
  kind: "deck-http",
  label: "SiLenT-Deck",
  url: "http://deck.fake",
  targets: [{ label: "Test", target: "100.200.300.40", kind: "frei" }],
  profiles: ["quick", "services", "full"],
  enabled: true,
};
const ARTEX: ScanBackendDecl = {
  id: "artex",
  kind: "artex",
  label: "ARTEX",
  url: "http://artex.fake",
  targets: [{ label: "Test", target: "100.200.300.40", kind: "frei" }],
  profiles: ["quick", "services", "full", "mission"],
  pollIntervalMs: 1_000,
  enabled: true,
};

let credFile = "";
let settings = new Map<string, string>();
/** BUG-0323: ARTEX trödelt auf dem Auftragspfad — die Start-Antwort darf das nicht bremsen. */
let trödelMs = 0;

async function build(db: HubDatabase): Promise<{ app: FastifyInstance; sessions: SessionManager; tokens: TokenService; dir: string }> {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-artex-route-"));
  credFile = join(dir, "artex.cred");
  await writeFile(credFile, "ARTEX:geheim\n", "utf8");
  settings = new Map();
  const fs = await import("node:fs/promises");
  const tokens = new TokenService(db);
  const registry = new AdapterRegistry();
  const events = new EventStore(dir);
  const operations = createOperationStore(db);
  const sessions = createSessionManager({
                                        db: db,
                                        events,
                                        collaborators: testSessionCollaborators(db, events, operations),
                                        adapters: registry,
                                        workers: new ProcessRunner(),
                                      });
  const approvals = createApprovalService(db);
  const config: ScanServiceConfig = {
    backendUrl: null,
    credentialsFile: null,
    enabled: true,
    probeIntervalMs: 30_000,
    timeoutMs: 30_000,
    windowHours: 720,
    targets: [],
    tools: [],
    backends: [{ ...DECK }, { ...ARTEX, credentialsFile: credFile }],
  };
  const scan = new ScanService(
    config,
    {
      approvals,
      operations,
      settings: { get: (k: string) => settings.get(k) ?? null, set: (k: string, v: string | null) => (v === null ? settings.delete(k) : settings.set(k, v)) },
      io: {
        readFile: async (path: string) => fs.readFile(path, "utf8").catch(() => null),
        appendFile: async (path: string, data: string) => {
          await fs.appendFile(path, data, "utf8");
        },
        writeFile: async (path: string, data: string) => {
          await fs.mkdir(join(path, ".."), { recursive: true });
          await fs.writeFile(path, data, "utf8");
        },
        now: () => new Date(),
        sha256Hex: (content: string) => createHash("sha256").update(content, "utf8").digest("hex"),
        randomUUID,
        httpGet: async (url: string, init?: RequestInit) => {
        const u = new URL(url);
        if (u.hostname === "deck.fake") {
          if (u.pathname === "/api/health") return Response.json({ ok: true, llm: "kein LLM gesetzt", host: "fake" });
          if (u.pathname === "/api/scan") return Response.json({ code: 0, parsed: { hosts: [{ ip: "100.200.300.40", hostname: null, status: "Up", ports: ["22/tcp:open"] }] }, output: "Nmap done" });
        }
        if (u.hostname === "artex.fake") {
          if (u.pathname === "/api/auth/login") return Response.json({ token: "jwt-1" });
          if (u.pathname === "/api/health") return Response.json({ ok: true, service: "artex", version: "x", build: "x" });
          if (u.pathname === "/api/tasks" && init?.method === "POST") {
            if (trödelMs) await new Promise((r) => setTimeout(r, trödelMs));
            return Response.json({ id: "4711", status: "done" });
          }
          if (u.pathname === "/api/tasks/4711/assets") return Response.json({ ok: true });
          if (u.pathname === "/api/tasks/4711") return Response.json({ id: "4711", status: "done" });
          if (u.pathname === "/api/exploration/findings") return Response.json([{ id: "f-1", vulnclass: "offene Stelle", severity: "high", status: "confirmed", verification_status: "verified", summary: "belegt" }]);
        }
        return Response.json({ error: "not found" }, { status: 404 });
        },
      },
    },
    join(dir, "scan"),
  );
  await scan.load();
  const app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, projectRoots: [dir], approvals, ...(scan ? { scan } : {}) }));
  return { app, sessions, tokens, dir };
}

let db: HubDatabase;
let app: FastifyInstance;
let sessions: SessionManager;
let tokens: TokenService;
let dir: string;
let human: string;

interface Body {
  configured?: boolean;
  state?: string;
  error?: string;
  backends?: { id: string; kind: string; state: string; profiles: string[]; llmProfile?: string | null }[];
  job?: { id: string; state: string; backend?: string | null; summary?: { hosts: number; findings?: number} };
  parsed?: { parsed?: { findings?: { severity: string }[] } };
}

async function call(method: "GET" | "PUT" | "POST", url: string, payload?: unknown) {
  const res = await app.inject({ method, url, headers: { authorization: `Bearer ${human}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
  return { status: res.statusCode, body: res.json() as Body };
}

beforeEach(async () => {
  trödelMs = 0;
  db = new HubDatabase(":memory:");
  const built = await build(db);
  app = built.app;
  sessions = built.sessions;
  tokens = built.tokens;
  dir = built.dir;
  human = tokens.issue("pixel").token;
});

afterEach(async () => {
  await sessions.shutdown();
  await app.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("Pentest mit zwei Backends (/api/pentest, /api/settings/pentest)", () => {
  it("der Status nennt beide Backends (K9, K10)", async () => {
    const res = await call("GET", "/api/pentest/status");
    expect(res.status).toBe(200);
    expect(res.body.backends?.map((b) => b.kind).sort()).toEqual(["artex", "deck-http"]);
    expect(res.body.backends?.every((b) => b.state === "ok")).toBe(true);
  });

  it("die Ziel-Lesewege zeigen die Weiche (Profile je Backend)", async () => {
    const res = await call("GET", "/api/pentest/targets");
    const artex = res.body.backends?.find((b) => b.kind === "artex");
    expect(artex?.profiles).toContain("mission");
    expect(res.body.backends?.find((b) => b.kind === "deck-http")?.profiles).not.toContain("mission");
  });

  it("AC-P93-7: das Profil je Backend ist lesbar und bei ARTEX änderbar", async () => {
    const vor = await call("GET", "/api/settings/pentest");
    expect(vor.status).toBe(200);
    const nach = await call("PUT", "/api/settings/pentest", { backend: "artex", llmProfile: "schnell-denker" });
    expect(nach.status).toBe(200);
    expect(nach.body.backends?.find((b) => b.id === "artex")?.llmProfile).toBe("schnell-denker");
    expect(settings.get("pentest.backend.artex.llmProfile")).toBe("schnell-denker");
  });

  it("AC-P93-7: beim Deck ist das Profil nicht änderbar — das ist laut", async () => {
    const res = await call("PUT", "/api/settings/pentest", { backend: "deck", llmProfile: "x" });
    expect(res.status).toBe(422);
    expect(settings.size).toBe(0);
  });

  it("ein unbekanntes Backend in der Einstellung wird laut abgelehnt", async () => {
    const res = await call("PUT", "/api/settings/pentest", { backend: "unbekannt", llmProfile: "x" });
    expect(res.status).toBe(422);
  });

  it("ein mission-Lauf geht an ARTEX und zeigt die Funde im Journal", async () => {
    const res = await call("POST", "/api/pentest/scan", { target: "100.200.300.40", profile: "mission", goal: "Zeige, dass der Login anmeldbar ist, und belege jeden Fund mit Evidence." });
    expect(res.status).toBe(202);
    expect(res.body.job?.state).toBe("running");
    await expect.poll(async () => (await call("GET", `/api/pentest/jobs/${res.body.job?.id}`)).body.job?.state, { timeout: 4_000 }).toBe("done");
    const detail = await call("GET", `/api/pentest/jobs/${res.body.job?.id}`);
    expect(detail.body.job?.backend).toBe("ARTEX");
    expect(detail.body.parsed?.parsed?.findings?.[0]?.severity).toBe("high");
  });

  it("der Start antwortet sofort, das Ergebnis kommt über die Detail-Route (BUG-0323)", async () => {
    trödelMs = 500;
    const start = Date.now();
    const res = await call("POST", "/api/pentest/scan", { target: "100.200.300.40", profile: "mission", goal: "Zeige, dass der Start sofort antwortet, und belege jeden Fund mit Evidence." });
    expect(res.status).toBe(202);
    expect(Date.now() - start).toBeLessThan(350);
    expect(res.body.job?.state).toBe("running");
    await expect.poll(async () => (await call("GET", `/api/pentest/jobs/${res.body.job?.id}`)).body.job?.state, { timeout: 4_000 }).toBe("done");
    const detail = await call("GET", `/api/pentest/jobs/${res.body.job?.id}`);
    expect(detail.body.parsed?.parsed?.findings?.[0]?.severity).toBe("high");
  });

  it("ein quick-Lauf geht an das Deck (Routing nach Profil)", async () => {
    const res = await call("POST", "/api/pentest/scan", { target: "100.200.300.40", profile: "quick" });
    expect(res.status).toBe(202);
    expect(res.body.job?.state).toBe("running");
    await expect.poll(async () => (await call("GET", `/api/pentest/jobs/${res.body.job?.id}`)).body.job?.summary?.hosts, { timeout: 4_000 }).toBe(1);
  });
});
