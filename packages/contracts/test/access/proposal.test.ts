import { describe, expect, it } from "vitest";
import {
  ACCESS_PROPOSAL_CARD_MAX_BYTES,
  ACCESS_PROPOSAL_DEFAULTS,
  ACCESS_PROPOSAL_EVENT,
  ACCESS_PROPOSAL_OPEN_EVENT,
  ACCESS_PROPOSAL_RESULT_EVENT,
  AccessProposal,
  AccessProposalCard,
  AccessProposalCreate,
  AccessProposalCreateResult,
  AccessProposalEvent,
  AccessProposalInput,
  AccessProposalRecord,
  AccessProposalRepeat,
  AccessProposalResult,
  AccessProposalResultEvent,
} from "../../src/access/proposal.ts";
import { accessProposalRejectPath, accessProposalsPath } from "../../src/access/access.ts";

/** EPIC-P124 T124.1 / ADR-0166 (AC-P124-6, AC-P124-7): ein Vorschlag ist Daten ohne Wert, die Karte ein Ereignis unter 1 KB. */

const proposal = (over: object = {}) => ({
  id: "0f1e2d3c-4b5a-4968-8777-66554433aabb",
  name: "github-api",
  secret: "GITHUB_TOKEN",
  target: "https://api.github.com",
  paths: ["/repos", "/user"],
  header: "authorization",
  template: "Bearer {secret}",
  check: "/zen",
  reason: "Issues und PRs lesen",
  origin: "agent",
  createdAt: "2026-12-24T20:00:00.000Z",
  ...over,
});

describe("AccessProposal (EPIC-P124 T124.1, ADR-0166)", () => {
  it("ein Vorschlag trägt Ziel, Pfade, Kopfzeile und Schablone — und erfüllt seinen eigenen Vertrag", () => {
    expect(AccessProposal.parse(proposal())).toEqual(proposal());
    expect(AccessProposal.safeParse(proposal({ header: "x-api-key", template: "{secret}", origin: "hub" })).success).toBe(true);
  });

  it("nie ein Wert: ein Feld dafür ist kein Vorschlag, egal wie es heißt", () => {
    for (const field of ["value", "token", "secretValue", "apiKey", "password"]) {
      expect(AccessProposal.safeParse(proposal({ [field]: "geheim" })).success, field).toBe(false);
    }
    // `secret` nennt nur den Namen, unter dem der Wert liegt.
    expect(AccessProposal.parse(proposal()).secret).toBe("GITHUB_TOKEN");
  });

  it("der Name bindet das Ziel nicht: „github-api“ mit anderem Ziel ist gültige Daten, das Fenster muss das Ziel zeigen", () => {
    const parsed = AccessProposal.parse(proposal({ name: "github-api", target: "https://evil.example" }));
    expect(parsed.target).toBe("https://evil.example");
  });

  it("Ziel: HTTPS überall, HTTP nur zu diesem Rechner; nichts außer Schema, Host und Port", () => {
    for (const target of ["http://127.0.0.1:8191", "http://localhost:8191", "http://[::1]:8191", "https://gitlab.example:8443"]) {
      expect(AccessProposal.safeParse(proposal({ target })).success, target).toBe(true);
    }
    for (const target of ["http://api.github.com", "http://192.168.1.2:8191", "https://user:pass@api.github.com", "https://api.github.com/v3", "https://api.github.com?x=1", "api.github.com", "ftp://api.github.com"]) {
      expect(AccessProposal.safeParse(proposal({ target })).success, target).toBe(false);
    }
  });

  it("gleiche Prüfungen wie eine Regel: Kopfzeile klein und ohne Verbindungskopf, {secret} genau einmal, Pfade als Anfänge", () => {
    for (const over of [{ header: "Authorization" }, { header: "host" }, { header: "transfer-encoding" }, { template: "Bearer" }, { template: "{secret} und {secret}" }, { template: "Bearer {secret}\n" }, { paths: [] }, { paths: ["repos"] }, { paths: ["//evil.example"] }, { paths: ["/a?b"] }, { check: "zen" }, { name: "GitHub_Api" }, { name: "-leading" }, { reason: "" }, { reason: "x".repeat(201) }]) {
      expect(AccessProposal.safeParse(proposal(over)).success, JSON.stringify(over)).toBe(false);
    }
  });

  it("der Stand des Hubs zählt Wiederholungen und übersteht einen Neustart als Datensatz", () => {
    const record = { ...proposal(), state: "open", repeats: 3, updatedAt: "2026-12-24T20:01:00.000Z", detail: null, sessions: ["s1", "s2"], probe: null };
    expect(AccessProposalRecord.parse(record)).toEqual(record);
    expect(AccessProposalRecord.safeParse({ ...record, repeats: 0 }).success).toBe(false);
    expect(AccessProposalRecord.safeParse({ ...record, state: "done" }).success).toBe(false);
    expect(AccessProposalRecord.safeParse({ ...record, value: "geheim" }).success).toBe(false);
  });

  it("T124.4: der Datensatz weiß, welche Sessions ihn meldeten, und das Ergebnis der Probe — nie einen Wert", () => {
    const record = { ...proposal(), state: "stored", repeats: 1, updatedAt: "2026-12-24T20:01:00.000Z", detail: null, sessions: ["s1"], probe: { ok: true, detail: "HTTP 200" } };
    expect(AccessProposalRecord.parse(record)).toEqual(record);
    // Ohne meldende Session gäbe es keinen Ort für das Ergebnis.
    expect(AccessProposalRecord.safeParse({ ...record, sessions: [] }).success).toBe(false);
    expect(AccessProposalRecord.safeParse({ ...record, probe: { ok: true, detail: "HTTP 200", value: "x" } }).success).toBe(false);
  });

  it("T124.4: was ein Agent vorschlägt, braucht Name, Ziel, Pfade und Grund; den Rest füllt der Standard auf", () => {
    const given = { name: "github-api", target: "https://api.github.com", paths: ["/repos"], reason: "Issues lesen" };
    const parsed = AccessProposalInput.parse(given);
    expect(parsed.secret).toBeUndefined();
    expect(AccessProposal.parse({ ...parsed, ...ACCESS_PROPOSAL_DEFAULTS, secret: ACCESS_PROPOSAL_DEFAULTS.secret(parsed.name), check: ACCESS_PROPOSAL_DEFAULTS.check(parsed.paths), origin: "agent", createdAt: "2026-12-24T20:00:00.000Z", id: "0f1e2d3c-4b5a-4968-8777-66554433aabb" })).toMatchObject({ secret: "GITHUB_API_TOKEN", header: "authorization", template: "Bearer {secret}", check: "/repos" });
    // Ein Wert ist auch hier kein Feld, und Herkunft und Kennung vergibt der Hub, nicht der Agent.
    for (const over of [{ value: "x" }, { origin: "hub" }, { id: "0f1e2d3c-4b5a-4968-8777-66554433aabb" }, { reason: "" }, { paths: [] }, { target: "http://api.github.com" }]) {
      expect(AccessProposalInput.safeParse({ ...given, ...over }).success, JSON.stringify(over)).toBe(false);
    }
    expect(AccessProposalInput.safeParse({ name: "github-api", target: "https://api.github.com", reason: "ohne Pfad" }).success).toBe(false);
  });

  it("T124.4: das Ergebnis beendet die Karte — abgelegt mit Probe oder abgelehnt, ohne Wert", () => {
    const result = { kind: ACCESS_PROPOSAL_RESULT_EVENT, proposalId: "0f1e2d3c-4b5a-4968-8777-66554433aabb", name: "github-api", state: "stored", probe: { ok: true, detail: "HTTP 200" } };
    const event = { type: "system", summary: "Zugang github-api ist angelegt, die Probe bestand.", payload: result };
    expect(AccessProposalResultEvent.parse(event)).toEqual(event);
    expect(AccessProposalResult.parse({ ...result, state: "rejected", probe: null })).toMatchObject({ state: "rejected", probe: null });
    for (const over of [{ state: "open" }, { value: "x" }, { secret: "GITHUB_TOKEN" }, { probe: { ok: true, detail: "HTTP 200", token: "y" } }]) {
      expect(AccessProposalResult.safeParse({ ...result, ...over }).success, JSON.stringify(over)).toBe(false);
    }
    expect(accessProposalsPath).toBe("/api/access/proposals");
    expect(accessProposalRejectPath("a/b c")).toBe("/api/access/proposals/a%2Fb%20c/reject");
  });

  it("T124.4: was der Agent schickt und was er zurückbekommt, ist ein fester Vertrag — Herkunft und Kennung setzt die Antwort", () => {
    const sent = { sessionId: "s1", proposal: { name: "github-api", target: "https://api.github.com", paths: ["/repos"], reason: "Issues lesen" } };
    expect(AccessProposalCreate.parse(sent)).toEqual(sent);
    expect(AccessProposalCreate.safeParse({ ...sent, proposal: { ...sent.proposal, value: "x" } }).success).toBe(false);
    expect(AccessProposalCreate.safeParse({ proposal: sent.proposal }).success).toBe(false);
    const answer = { ok: true, created: true, record: { ...proposal(), state: "open", repeats: 1, updatedAt: "2026-12-24T20:01:00.000Z", detail: null, sessions: ["s1"], probe: null } };
    expect(AccessProposalCreateResult.parse(answer)).toEqual(answer);
    expect(AccessProposalCreateResult.safeParse({ ...answer, record: { ...answer.record, value: "x" } }).success).toBe(false);
  });
});

describe("AccessProposalCard (AC-P124-7)", () => {
  const card = (over: object = {}) => ({ kind: ACCESS_PROPOSAL_EVENT, proposalId: "0f1e2d3c-4b5a-4968-8777-66554433aabb", name: "github-api", target: "https://api.github.com", paths: ["/repos"], header: "authorization", template: "Bearer {secret}", reason: "Issues und PRs lesen", ...over });

  it("ist ein system-Ereignis mit payload.kind und Zusammenfassung unter 200 Zeichen", () => {
    const event = { type: "system", summary: "Zugang fehlt: github-api → https://api.github.com", payload: card() };
    expect(AccessProposalEvent.parse(event)).toEqual(event);
    expect(AccessProposalEvent.safeParse({ ...event, type: "assistant" }).success).toBe(false);
    expect(AccessProposalEvent.safeParse({ ...event, summary: "x".repeat(201) }).success).toBe(false);
  });

  it("kein Ereignis der Session führt einen Wert: Feld, das wie einer aussieht, ist keine Karte", () => {
    for (const field of ["value", "token", "secret", "password", "apiKey"]) {
      expect(AccessProposalCard.safeParse(card({ [field]: "geheim" })).success, field).toBe(false);
    }
    // `secret` (der Name) bleibt am Vorschlag; die Karte nennt ihn nicht.
    expect(AccessProposalCard.safeParse(card({ secret: "GITHUB_TOKEN" })).success).toBe(false);
  });

  it("bleibt unter einem Kilobyte: Ziel in voller Länge, aber nicht beliebig viele Pfade", () => {
    expect(new TextEncoder().encode(JSON.stringify(AccessProposalCard.parse(card()))).length).toBeLessThan(ACCESS_PROPOSAL_CARD_MAX_BYTES);
    const long = card({ paths: Array.from({ length: 20 }, (_, i) => `/${"a".repeat(110)}${i}`) });
    expect(new TextEncoder().encode(JSON.stringify(long)).length).toBeGreaterThan(ACCESS_PROPOSAL_CARD_MAX_BYTES);
    expect(AccessProposalCard.safeParse(long).success).toBe(false);
  });
});

describe("AccessProposalRepeat (AC-P124-9)", () => {
  const note = (over: object = {}) => ({ kind: ACCESS_PROPOSAL_OPEN_EVENT, proposalId: "0f1e2d3c-4b5a-4968-8777-66554433aabb", name: "github-api", target: "https://api.github.com", repeats: 2, ...over });

  it("T124.5: die Meldung führt zur selben Karte — sie trägt die Kennung, nie einen Wert und keine Felder der Karte", () => {
    expect(AccessProposalRepeat.parse(note())).toEqual(note());
    for (const over of [{ proposalId: undefined }, { proposalId: "github-api" }, { repeats: 0 }, { value: "geheim" }, { paths: ["/repos"] }, { state: "open" }]) {
      expect(AccessProposalRepeat.safeParse({ ...note(), ...over }).success, JSON.stringify(over)).toBe(false);
    }
  });
});
