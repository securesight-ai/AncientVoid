import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, appendFile, readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ScanService, type ScanServiceConfig } from "../../../src/features/scan/application/service.ts";
import type { ScanBackendDecl } from "@ancientvoid/contracts";

/**
 * EPIC-P93 T93.4: die Weiche im Dienst — zwei Backends, jedes für seinen Zweck.
 *Routing nach Profil, Ziel-Allowliste je Backend (D5), die Einstellung schlägt
 * den Konfigurations-Default (AC-P93-7), und der Journal-Eintrag nennt das
 * Backend. Antworten kommen von einer injizierten fetch, der Dateibaum ist ein
 * echtes temp-Verzeichnis (K7-Ernst).
 */

const DECK: ScanBackendDecl = {
  id: "deck",
  kind: "deck-http",
  label: "SiLenT-Deck",
  url: "http://deck.invalid",
  targets: [{ label: "Deck-Ziel", target: "100.1.1.1", kind: "frei" }, { label: "Beide", target: "100.3.3.3", kind: "frei" }],
  profiles: ["quick", "services", "full"],
  enabled: true,
};
const ARTEX: ScanBackendDecl = {
  id: "artex",
  kind: "artex",
  label: "ARTEX",
  url: "http://artex.invalid",
  targets: [{ label: "ARTEX-Ziel", target: "100.2.2.2", kind: "frei" }, { label: "Beide", target: "100.3.3.3", kind: "frei" }],
  profiles: ["quick", "services", "full", "mission"],
  pollIntervalMs: 5,
  enabled: true,
};

type Log = { host: string; path: string; body: string }[];

let dir: string;
let log: Log;
let settings: Map<string, string>;
let credFile: string;
/** BUG-0323: der Auftrag antwortet verspätet — der Start darf trotzdem sofort kommen. */
let trödelMs = 0;
/** BUG-0324: der Auftrag will nicht enden (Poll ins Leere) bzw. das Deck antwortet spät. */
let nieFertig = false;
let deckTrödelt = 0;

function deps() {
  return {
    settings: { get: (k: string) => settings.get(k) ?? null, set: (k: string, v: string | null) => (v === null ? settings.delete(k) : settings.set(k, v)) },
    io: {
      readFile: async (path: string) => readFile(path, "utf8").catch(() => null),
      appendFile: async (path: string, data: string) => {
        await appendFile(path, data, "utf8");
      },
      writeFile: async (path: string, data: string) => {
        await mkdir(join(path, ".."), { recursive: true });
        await writeFile(path, data, "utf8");
      },
      now: () => new Date(),
      sha256Hex: (content: string) => createHash("sha256").update(content, "utf8").digest("hex"),
      randomUUID,
      httpGet: async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      log.push({ host: u.hostname, path: u.pathname, body: String(init?.body ?? "") });
      if (u.hostname === "deck.invalid") {
        if (u.pathname === "/api/health") return Response.json({ ok: true, llm: "kein LLM gesetzt", host: "fake" });
        if (u.pathname === "/api/scan") {
          if (deckTrödelt) await new Promise((r) => setTimeout(r, deckTrödelt));
          return Response.json({ code: 0, parsed: { hosts: [{ ip: "100.1.1.1", hostname: null, status: "Up", ports: ["22/tcp:open"] }] }, output: "Nmap done" });
        }
      }
      if (u.hostname === "artex.invalid") {
        if (u.pathname === "/api/auth/login") return Response.json({ token: "jwt-1" });
        if (u.pathname === "/api/health") return Response.json({ ok: true, service: "artex", version: "x", build: "x" });
        if (u.pathname === "/api/llm/profiles") return Response.json({ profiles: [{ id: "7", name: "halogen", model: "m" }] });
        if (u.pathname === "/api/tasks" && init?.method === "POST") {
          if (trödelMs) await new Promise((r) => setTimeout(r, trödelMs));
          return Response.json({ id: "4711", status: "done" });
        }
        if (u.pathname === "/api/tasks/4711/assets") return Response.json({ ok: true });
        if (u.pathname === "/api/tasks/4711") return Response.json({ id: "4711", status: nieFertig ? "running" : "done" });
        if (u.pathname === "/api/exploration/findings") return Response.json([{ id: "f-1", vulnclass: "offene Stelle", severity: "medium", status: "confirmed", verification_status: "verified", summary: "belegt" }]);
      }
      return Response.json({ error: "not found" }, { status: 404 });
      },
    },
  };
}

function config(over: Partial<ScanServiceConfig> = {}): ScanServiceConfig {
  return {
    backendUrl: null,
    credentialsFile: null,
    enabled: true,
    probeIntervalMs: 30_000,
    timeoutMs: 30_000,
    windowHours: 720,
    targets: [],
    tools: [{ tool: "nmap", risky: false }],
    backends: [{ ...DECK, credentialsFile: null }, { ...ARTEX, credentialsFile: credFile }],
    ...over,
  };
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "scan-weiche-"));
  settings = new Map();
  credFile = join(dir, "artex.cred");
  await writeFile(credFile, "ARTEX:geheim\n", "utf8");
  log = [];
  trödelMs = 0;
  nieFertig = false;
  deckTrödelt = 0;
});

afterEach(async () => {
  // Läufer aus früheren Tests können noch ins Verzeichnis schreiben — Retry, kein Wettlauf.
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
});

describe("Die Weiche (EPIC-P93)", () => {
  it("ein Lauf geht an das Backend, das das Profil bedient", async () => {
    const svc = new ScanService(config(), deps(), dir);
    await svc.load();
    const schnell = await svc.scanNow({ target: "100.1.1.1", profile: "quick" }, "mensch");
    expect(schnell.ok).toBe(true);
    expect(log.filter((l) => l.host === "deck.invalid").some((l) => l.path === "/api/scan")).toBe(true);
    log = [];
    const mission = await svc.scanNow({ target: "100.2.2.2", profile: "mission" }, "mensch");
    expect(mission.ok && mission.job.state).toBe("done");
    expect(log.some((l) => l.host === "artex.invalid" && l.path === "/api/tasks")).toBe(true);
    expect(log.some((l) => l.host === "deck.invalid")).toBe(false);
  });

  it("die ausdrückliche Wahl gewinnt, wenn beide das Ziel dürfen (backend-Feld)", async () => {
    const svc = new ScanService(config(), deps(), dir);
    await svc.load();
    await svc.scanNow({ target: "100.3.3.3", profile: "quick", backend: "artex" }, "mensch");
    expect(log.some((l) => l.host === "artex.invalid" && l.path === "/api/tasks")).toBe(true);
    expect(log.some((l) => l.host === "deck.invalid" && l.path === "/api/scan")).toBe(false);
  });

  it("die Einstellung schlägt den Konfigurations-Default (AC-P93-7)", async () => {
    const svc = new ScanService(config({ backends: [{ ...DECK }, { ...ARTEX, credentialsFile: credFile, llmProfile: "halogen" }] }), deps(), dir);
    await svc.load();
    expect(svc.setLlmProfile("artex", "halogen")).toEqual({ ok: true });
    await svc.scanNow({ target: "100.2.2.2", profile: "mission" }, "mensch");
    expect(log.some((l) => l.path === "/api/llm/profiles")).toBe(true);
    expect(JSON.parse(log.find((l) => l.path === "/api/tasks")!.body)).toMatchObject({ llm_profile_ids: [7] });
    settings.set("pentest.backend.artex.llmProfile", "halogen");
    expect(svc.settingsView().find((b) => b.id === "artex")?.llmProfile).toBe("halogen");
    expect(svc.settingsView().find((b) => b.id === "deck")?.editable).toBe(false);
  });

  it("das Deck nimmt kein Profil pro Auftrag an — das ist laut (AC-P93-7)", async () => {
    const svc = new ScanService(config(), deps(), dir);
    await svc.load();
    expect(svc.setLlmProfile("deck", "irgendwas").ok).toBe(false);
    expect(svc.setLlmProfile("unbekannt", "x").ok).toBe(false);
  });

  it("Ziel-Allowliste je Backend (D5): was das eine darf, darf das andere noch nicht", async () => {
    const svc = new ScanService(config(), deps(), dir);
    await svc.load();
    const falsch = await svc.scanNow({ target: "100.1.1.1", profile: "quick", backend: "artex" }, "mensch");
    expect(falsch.ok).toBe(false);
    if (!falsch.ok) expect(falsch.error).toMatch(/Allowliste von ARTEX/);
    expect(log.filter((l) => l.host === "artex.invalid" && l.path === "/api/tasks")).toHaveLength(0);
  });

  it("der Journal-Eintrag nennt das Backend, das den Lauf trug", async () => {
    const svc = new ScanService(config(), deps(), dir);
    await svc.load();
    const gelaufen = await svc.scanNow({ target: "100.2.2.2", profile: "mission" }, "mensch");
    expect(gelaufen.ok && gelaufen.job.backend).toBe("ARTEX");
    expect(gelaufen.ok && gelaufen.job.summary?.findings).toBe(1);
    expect(existsSync(join(dir, "journal.jsonl"))).toBe(true);
  });

  it("der Status nennt beide Backends und ihren Zustand (K9, K10)", async () => {
    const svc = new ScanService(config(), deps(), dir);
    const status = await svc.probe();
    expect(status.configured).toBe(true);
    expect(status.backends.map((b) => b.kind).sort()).toEqual(["artex", "deck-http"]);
    expect(status.backends.every((b) => b.state === "ok")).toBe(true);
    expect(status.backends.find((b) => b.kind === "artex")?.profiles).toContain("mission");
    expect(svc.backendsView().find((b) => b.kind === "artex")?.targets[0]?.target).toBe("100.2.2.2");
    expect(svc.targets().map((t) => t.target).sort()).toEqual(["100.1.1.1", "100.2.2.2", "100.3.3.3"]);
  });

  it("ohne Backend bleibt die Weiche leer und sagt es (K10)", async () => {
    const svc = new ScanService(config({ backends: [] }), deps(), dir);
    const status = await svc.probe();
    expect(status.configured).toBe(false);
    expect(status.backends).toEqual([]);
    const leer = await svc.scanNow({ target: "100.1.1.1", profile: "quick" }, "mensch");
    expect(leer.ok).toBe(false);
  });

  it("der Start antwortet sofort mit dem laufenden Job — der Lauf läuft im Hintergrund fertig (BUG-0323)", async () => {
    trödelMs = 400;
    const svc = new ScanService(config(), deps(), dir);
    await svc.load();
    const start = Date.now();
    const res = await svc.startScan({ target: "100.2.2.2", profile: "mission" }, "mensch");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(Date.now() - start).toBeLessThan(300);
    expect(res.job.state).toBe("running");
    await expect.poll(async () => (await svc.detail(res.job.id))?.job.state, { timeout: 4_000 }).toBe("done");
    const detail = await svc.detail(res.job.id);
    expect(detail?.parsed?.parsed?.findings?.[0]?.severity).toBe("medium");
  });

  it("K7: ein Lauf überlebt den Neuaufbau aus Journal und Snapshot", async () => {
    const svc = new ScanService(config(), deps(), dir);
    await svc.load();
    await svc.scanNow({ target: "100.2.2.2", profile: "mission" }, "mensch");
    const zweiter = new ScanService(config(), deps(), dir);
    await zweiter.load();
    expect(zweiter.jobs().at(-1)?.backend).toBe("ARTEX");
    expect(zweiter.jobs().at(-1)?.state).toBe("done");
  });
});

describe("K7 nach Neustart: Läufe werden wieder angefasst (BUG-0324)", () => {
  it("ein ARTEX-Lauf mit Quellenangabe wird nach dem Neustart zu Ende gelesen", async () => {
    nieFertig = true;
    const erster = new ScanService(config(), deps(), dir);
    await erster.load();
    const start = await erster.startScan({ target: "100.2.2.2", profile: "mission" }, "mensch");
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    // Der Auftrag steht bei ARTEX und die Quellenangabe muss im Journal stehen — sonst
    // kann kein Dienst, der neu startet, ihn je wiederfinden.
    await expect.poll(async () => erster.jobs().at(-1)?.sourceRef, { timeout: 4_000 }).toBe("4711");
    nieFertig = false;
    const zweiter = new ScanService(config(), deps(), dir);
    await zweiter.load();
    await expect.poll(async () => zweiter.jobs().at(-1)?.state, { timeout: 4_000 }).toBe("done");
    const letze = zweiter.jobs().at(-1);
    expect(letze?.error ?? "").not.toMatch(/endete nicht/);
    expect(letze?.summary?.findings).toBe(1);
    expect(zweiter.jobs().some((j) => j.error && /endete nicht/.test(j.error))).toBe(false);
  });

  it("ohne Quellenangabe (das Deck) bleibt das Abschreiben der Weg — K7 schreibt redlich", async () => {
    deckTrödelt = 2_000;
    const erster = new ScanService(config(), deps(), dir);
    await erster.load();
    const start = await erster.startScan({ target: "100.1.1.1", profile: "quick" }, "mensch");
    expect(start.ok).toBe(true);
    deckTrödelt = 0;
    const zweiter = new ScanService(config(), deps(), dir);
    await zweiter.load();
    const letze = zweiter.jobs().at(-1);
    expect(letze?.state).toBe("failed");
    expect(letze?.error).toMatch(/endete nicht/);
  });

  it("ist die Leine schon abgelaufen, wird auch mit Quellenangabe nicht wieder angefasst", async () => {
    nieFertig = true;
    const erster = new ScanService(config(), deps(), dir);
    await erster.load();
    const start = await erster.startScan({ target: "100.2.2.2", profile: "mission" }, "mensch");
    expect(start.ok).toBe(true);
    if (!start.ok) return;
    await expect.poll(async () => erster.jobs().at(-1)?.sourceRef, { timeout: 4_000 }).toBe("4711");
    await new Promise((r) => setTimeout(r, 80));
    const zweiter = new ScanService(config({ timeoutMs: 20 }), deps(), dir);
    await zweiter.load();
    const letze = zweiter.jobs().at(-1);
    expect(letze?.state).toBe("failed");
    expect(letze?.error).toMatch(/endete nicht/);
    nieFertig = false;
  });
});
