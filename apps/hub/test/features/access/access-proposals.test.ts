import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { AccessBrokerRule, AccessNeed, AccessProposalInput } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { AccessProposals, type AccessProposalsOptions } from "../../../src/features/access/application/access-proposals.ts";
import type { AccessSessionEvent } from "../../../src/features/access/application/ports.ts";
import { nameOfTarget } from "../../../src/features/access/domain/proposal.ts";
import { createSqliteProposalStore } from "../../../src/features/access/infrastructure/sqlite-access-store.ts";

/** EPIC-P124 T124.4 / ADR-0166 (AC-P124-5, AC-P124-6, AC-P124-9): Vorschläge je Name und Ziel, Zustand übersteht den Neustart, das Ergebnis beendet die Karte. */

let dir: string;
let db: HubDatabase;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "p124-proposals-"));
  db = new HubDatabase(join(dir, "hub.db"));
});
afterEach(async () => {
  db.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const need: AccessNeed = { access: "api", name: "API_KEY", target: "https://api.github.com", path: "/repos" };
const rule = (name: string, ready = true): AccessBrokerRule => ({ kind: "http", name, target: "http://127.0.0.1:18500", ready });
const input: AccessProposalInput = { name: "github-api", target: "https://api.github.com", paths: ["/repos"], reason: "Issues lesen" };
/** Several proposals in one test need several ids; the first is the one the other tests name. */
const idsFrom = (start: number) => {
  let n = start;
  return () => `0f1e2d3c-4b5a-4968-8777-${(n++).toString(16).padStart(12, "0")}`;
};

function setup(over: Partial<AccessProposalsOptions> = {}) {
  const told: { sessionId: string; event: AccessSessionEvent }[] = [];
  const probes: string[] = [];
  const proposals = new AccessProposals({
    store: createSqliteProposalStore(db),
    entryReady: () => true,
    probe: async (name) => {
      probes.push(name);
      return { ok: true, detail: "HTTP 200" };
    },
    id: () => "0f1e2d3c-4b5a-4968-8777-66554433aabb",
    now: () => new Date("2026-12-25T10:00:00.000Z"),
    ...over,
  });
  const sink = { tell: async (sessionId: string, event: AccessSessionEvent) => void told.push({ sessionId, event }) };
  return { proposals, told, probes, sink };
}

it("AC-P124-9: zwanzig Sessions melden denselben Zugang — ein Vorschlag, eine Karte, die Wiederholungen zählen", () => {
  const { proposals } = setup({ id: idsFrom(0x66554433aabb) });
  const cards = Array.from({ length: 20 }, (_, i) => proposals.cardFor(`s${i + 1}`, need)).filter((outcome) => outcome !== null && "card" in outcome);
  expect(cards).toEqual([
    {
      card: {
        kind: "access.proposal",
        proposalId: "0f1e2d3c-4b5a-4968-8777-66554433aabb",
        name: "github",
        target: "https://api.github.com",
        paths: ["/repos"],
        header: "authorization",
        template: "Bearer {secret}",
        reason: "API-Aufruf einer Session scheitert an der Anmeldung (API_KEY)",
      },
    },
  ]);
  expect(proposals.list()).toMatchObject([{ state: "open", repeats: 20, probe: null, detail: null, sessions: Array.from({ length: 20 }, (_, i) => `s${i + 1}`) }]);
  // Die einundzwanzigste Session erfährt vom offenen Vorschlag — ohne zweite Karte.
  expect(proposals.cardFor("s21", need)).toMatchObject({ record: { state: "open", repeats: 21 } });
  // Ein anderes Ziel ist ein anderer Vorschlag; derselbe Host mit anderem Pfad nicht.
  expect(proposals.cardFor("s1", { ...need, path: "/user" })).toMatchObject({ record: { repeats: 22 } });
  expect(proposals.cardFor("s1", { ...need, target: "https://gitlab.com", path: "/api/v4" })).toMatchObject({ card: { name: "gitlab", paths: ["/api/v4"] } });
  expect(proposals.list()).toHaveLength(2);
});

it("AC-P124-5: ohne Eingabe-Origin, ohne HTTPS-Ziel oder ohne Pfad bleibt es beim alten Hinweis — kein Vorschlag", () => {
  const { proposals } = setup({ entryReady: () => false });
  // Ohne Ziel, ohne Pfadanfang, ohne API: alles kein Vorschlag.
  const { path: _path, ...withoutPath } = need;
  const { target: _target, ...withoutTarget } = need;
  const reported: AccessNeed[] = [need, withoutPath, withoutTarget, { access: "sudo", name: "SUDO_PASSWORD" }];
  for (const one of reported) {
    expect(proposals.cardFor("s1", one), JSON.stringify(one)).toBeNull();
  }
  expect(proposals.entryReady()).toBe(false);
  const ready = setup().proposals;
  expect(ready.cardFor("s1", { access: "api", name: "API_KEY" })).toBeNull();
  expect(ready.cardFor("s1", { access: "ssh", name: "SSH_PASSWORD", target: "https://a.example", path: "/" })).toBeNull();
  expect(ready.list()).toEqual([]);
});

it("erst die Probe beendet die Karte: Regel in Kraft → abgelegt, Ergebnis an jede Session, die gemeldet hat", async () => {
  const { proposals, told, probes, sink } = setup();
  proposals.bind(sink);
  proposals.cardFor("s1", need);
  proposals.cardFor("s2", need);
  // Eine Regel, die noch nicht gilt (oder eine anderer Art), lässt den Vorschlag offen.
  await proposals.reconcile([rule("github", false), { kind: "ssh", name: "github", target: "x", ready: true }]);
  expect(proposals.list()).toMatchObject([{ state: "open", probe: null }]);
  await proposals.reconcile([rule("github")]);
  expect(proposals.list()).toMatchObject([{ state: "stored", probe: { ok: true, detail: "HTTP 200" }, repeats: 2 }]);
  expect(told.map(({ sessionId, event }) => [sessionId, event.type, event.payload.kind, event.payload.state, event.summary])).toEqual([
    ["s1", "system", "access.proposal.result", "stored", "Zugang github ist angelegt, die Probe bestand (HTTP 200)."],
    ["s2", "system", "access.proposal.result", "stored", "Zugang github ist angelegt, die Probe bestand (HTTP 200)."],
  ]);
  // Abgelegt bleibt abgelegt: kein zweiter Lauf, keine zweite Probe.
  await proposals.reconcile([rule("github")]);
  expect(probes).toEqual(["github"]);
  expect(told).toHaveLength(2);
  await expect(proposals.reject(proposals.list()[0]!.id)).resolves.toBeUndefined();
});

it("ablehnen beendet die Karte mit ihrem Namen und Ziel — ohne Probe; was schon endete, bleibt wie es ist", async () => {
  const { proposals, told, sink } = setup();
  proposals.bind(sink);
  proposals.cardFor("s1", need);
  const rejected = await proposals.reject("0f1e2d3c-4b5a-4968-8777-66554433aabb");
  expect(rejected).toMatchObject({ state: "rejected", probe: null, name: "github", target: "https://api.github.com" });
  expect(told.map(({ event }) => [event.payload.kind, event.payload.state, event.summary])).toEqual([["access.proposal.result", "rejected", "Vorschlag github → https://api.github.com abgelehnt."]]);
  expect(await proposals.reject("0f1e2d3c-4b5a-4968-8777-66554433aabb")).toBeUndefined();
  expect(await proposals.reject("11111111-1111-4111-8111-111111111111")).toBeUndefined();
  // Was die Person ablehnte, kommt durch keine Meldung zurück.
  expect(proposals.cardFor("s2", need)).toBeNull();
  expect(proposals.list()).toMatchObject([{ state: "rejected", repeats: 1 }]);
  expect(told).toHaveLength(1);
});

it("AC-P124-6: offene Vorschläge sind nach dem Neustart wieder da, mit Zustand, Wiederholungen und Sessions", async () => {
  setup().proposals.cardFor("s1", need);
  setup().proposals.cardFor("s2", need);
  db.close();
  db = new HubDatabase(join(dir, "hub.db"));

  const after = setup();
  expect(after.proposals.list()).toMatchObject([{ state: "open", repeats: 2, probe: null, sessions: ["s1", "s2"] }]);
  expect(after.proposals.cardFor("s3", need)).toMatchObject({ record: { repeats: 3 } });
  await after.proposals.reconcile([rule("github")]);
  expect(after.proposals.list()).toMatchObject([{ state: "stored", probe: { ok: true, detail: "HTTP 200" } }]);
  db.close();
  db = new HubDatabase(join(dir, "hub.db"));
  // Abgelegt bleibt abgelegt: kein neuer Lauf, keine zweite Probe.
  const last = setup();
  await last.proposals.reconcile([rule("github")]);
  expect(last.probes).toEqual([]);
  expect(last.proposals.list()).toMatchObject([{ state: "stored", repeats: 3 }]);
});

it("ein Ergebnis, das noch keine Session hören konnte, wird gesagt, sobald der Ereignisstrom angebunden ist", async () => {
  const { proposals, told, sink } = setup({ id: idsFrom(1) });
  proposals.cardFor("s1", need);
  proposals.cardFor("s2", need);
  await proposals.reconcile([rule("github")]);
  await proposals.reject((await proposals.propose("s3", input)).record.id);
  expect(told).toEqual([]);
  proposals.bind(sink);
  // In the order things happened: both results of the first proposal, then the agent's card, then its end.
  await expect.poll(() => told.map(({ sessionId, event }) => [sessionId, event.payload.kind, event.payload.state])).toEqual([
    ["s1", "access.proposal.result", "stored"],
    ["s2", "access.proposal.result", "stored"],
    ["s3", "access.proposal", undefined],
    ["s3", "access.proposal.result", "rejected"],
  ]);
});

it("ein Agent schlägt vor: neu wird eine Karte, wiederholt zählt hoch, Abgeschlossenes bleibt — und nie ein Wert", async () => {
  const { proposals, told, sink } = setup();
  proposals.bind(sink);
  const first = await proposals.propose("s1", input);
  expect(first).toMatchObject({ created: true, record: { state: "open", repeats: 1, secret: "GITHUB_API_TOKEN", header: "authorization", template: "Bearer {secret}", check: "/repos", origin: "agent", sessions: ["s1"] } });
  expect(told.map(({ event }) => [event.payload.kind, event.payload.proposalId, event.summary])).toEqual([["access.proposal", "0f1e2d3c-4b5a-4968-8777-66554433aabb", "Zugang fehlt: github-api → https://api.github.com"]]);
  expect(await proposals.propose("s2", input)).toMatchObject({ created: false, record: { repeats: 2, sessions: ["s1", "s2"] } });
  expect(told).toHaveLength(1);
  await proposals.reconcile([rule("github-api")]);
  expect(await proposals.propose("s3", input)).toMatchObject({ created: false, record: { state: "stored", repeats: 2, sessions: ["s1", "s2"] } });
  // Ein Wert ist auch hier kein Feld: er kommt weder in den Datensatz noch in ein Ereignis.
  await expect(proposals.propose("s4", { ...input, value: "Geheim-4711" } as never)).rejects.toThrow();
  expect(JSON.stringify([proposals.list(), told])).not.toContain("Geheim-4711");
});

it("der Name kommt vom Host des Ziels — klein, mit Bindestrichen, ohne Top-Level-Domain und ohne führendes api oder www", () => {
  expect([
    nameOfTarget("https://api.github.com"),
    nameOfTarget("https://api.deepseek.com:8443"),
    nameOfTarget("https://generativelanguage.googleapis.com"),
    nameOfTarget("https://localhost:8191"),
    nameOfTarget("http://127.0.0.1:8191"),
    nameOfTarget("http://[::1]:8191"),
    nameOfTarget("https://API.Example.ORG"),
    nameOfTarget("https://www.example.org"),
  ]).toEqual(["github", "deepseek", "generativelanguage-googleapis", "localhost", "api-127-0-0-1", "api-1", "example", "example"]);
  for (const target of ["https://api.github.com", "https://192.168.1.5:8443", "https://api.x-y.zed"]) {
    expect(nameOfTarget(target)).toMatch(/^[a-z0-9][a-z0-9-]{0,40}$/);
  }
});
