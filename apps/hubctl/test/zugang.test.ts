// EPIC-P124 T124.4: `hubctl zugang vorschlagen` — body wie geparst, jeder Ausgabe-Zweig mit Exit-Code.
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { type AccessProposalCreateResult, type AccessProposalRecord } from "@ancientvoid/contracts";
import { zugangCommand } from "../src/zugang.ts";

process.env.AV_LANG = "de";

type Call = { path: string; method: string | undefined; body: unknown };
let env: NodeJS.ProcessEnv = {};
let calls: Call[] = [];
let answer: unknown = undefined;
let thrown: unknown = undefined;

async function run(...args: string[]): Promise<{ code: number; out: string; err: string }> {
  calls = [];
  const out = new PassThrough();
  const err = new PassThrough();
  const texts = ["", ""];
  out.on("data", (c: Buffer) => (texts[0] += c.toString()));
  err.on("data", (c: Buffer) => (texts[1] += c.toString()));
  const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
    calls.push({ path, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (thrown) throw thrown;
    return answer as T;
  };
  const code = await zugangCommand([...args], { out, err, env, call });
  return { code, out: texts[0]!, err: texts[1]! };
}
afterEach(() => {
  env = {};
  answer = undefined;
  thrown = undefined;
});

const swap = (flag: string, value: string) => [...OK.slice(0, OK.indexOf(flag) + 1), value, ...OK.slice(OK.indexOf(flag) + 2)];
const OK = ["vorschlagen", "s-1", "--art", "http", "--name", "github-api", "--ziel", "https://api.github.com", "--pfad", "/v1", "--grund", "Issues lesen"];

function record(state: AccessProposalRecord["state"], extra: Partial<AccessProposalRecord> = {}): AccessProposalCreateResult {
  return {
    ok: true,
    // stored/rejected heißen: der Vorschlag war schon da (Vertrag: created false).
    created: state === "open",
    record: {
      id: "0f1e2d3c-4b5a-4968-8777-66554433aabb",
      name: "github-api",
      secret: "GITHUB_API_TOKEN",
      target: "https://api.github.com",
      paths: ["/v1"],
      header: "authorization",
      template: "Bearer {secret}",
      check: "/v1",
      reason: "Issues lesen",
      origin: "agent",
      createdAt: "2026-12-25T00:00:00Z",
      state,
      repeats: 1,
      updatedAt: "2026-12-25T00:00:00Z",
      detail: null,
      sessions: ["s-1"],
      probe: null,
      ...extra,
    },
  };
}

describe("hubctl zugang vorschlagen (EPIC-P124 T124.4)", () => {
  it("sendet genau die geparste Eingabe; optionale Felder ohne Angabe bleiben weg", async () => {
    answer = record("open");
    const r = await run(...OK, "--pfad", "/v2", "--header", "x-api-key", "--schablone", "{secret}", "--schluessel", "GH_TOKEN", "--probe", "/v2");
    expect(r.code).toBe(0);
    expect(calls).toEqual([{
      path: "/api/access/proposals",
      method: "POST",
      body: {
        sessionId: "s-1",
        proposal: { name: "github-api", target: "https://api.github.com", paths: ["/v1", "/v2"], reason: "Issues lesen", secret: "GH_TOKEN", header: "x-api-key", template: "{secret}", check: "/v2" },
      },
    }]);
    answer = record("open");
    await run(...OK);
    expect(calls[0]!.body).toEqual({ sessionId: "s-1", proposal: { name: "github-api", target: "https://api.github.com", paths: ["/v1"], reason: "Issues lesen" } });
  });

  it("Pflichtangaben fehlen oder --art passt nicht: Nutzungshinweis, Exit 2, keine Anfrage", async () => {
    for (const drop of ["--name", "--ziel", "--pfad", "--grund"]) {
      const i = OK.indexOf(drop);
      const r = await run(...OK.filter((_, j) => j !== i && j !== i + 1));
      expect(r.code, drop).toBe(2);
      expect(r.err, drop).toContain("hubctl zugang vorschlagen");
      expect(r.out, drop).toBe("");
    }
    const wrong = await run(...swap("--art", "socks"));
    expect(wrong).toMatchObject({ code: 2, out: "", err: expect.stringContaining("--art") });
    for (const args of [["zeigen", ...OK.slice(1)], [...OK, "--farbe", "rot"], [...OK, "--name", "nochmal"], [...OK, "--pfad"]]) {
      expect((await run(...args)).code, args.join(" ")).toBe(2);
    }
    expect(calls).toEqual([]);
  });

  it("ungültige Eingabe nennt das Feld, Exit 2, keine Anfrage", async () => {
    const name = await run(...swap("--name", "GitHub API"));
    expect(name.code).toBe(2);
    expect(name.err).toContain("--name");
    expect(name.err).toContain("GitHub API");
    const ziel = await run(...swap("--ziel", "http://example.com"));
    expect(ziel.err).toContain("--ziel");
    expect(ziel.err).toContain("HTTPS");
    const schablone = await run(...OK, "--schablone", "Bearer");
    expect(schablone.err).toContain("--schablone");
    expect(schablone.err).toContain("{secret}");
    expect(calls).toEqual([]);
  });

  it("neuer Vorschlag: Karte im Chat, Exit 0", async () => {
    answer = record("open");
    const r = await run(...OK);
    expect(r).toMatchObject({ code: 0, err: "" });
    expect(r.out).toContain("Vorschlag liegt im Chat: github-api → https://api.github.com (Pfade: /v1)");
  });

  it("schon offen: keine zweite Karte, Exit 0", async () => {
    answer = { ...record("open"), created: false, record: { ...record("open").record, repeats: 3 } };
    const r = await run(...OK);
    expect(r).toMatchObject({ code: 0 });
    expect(r.out).toContain("Vorschlag schon offen (3-mal gemeldet): github-api → https://api.github.com");
  });

  it("angelegt: mit gelungener Probe und mit gescheiterter Probe, Exit 0", async () => {
    answer = record("stored", { probe: { ok: true, detail: "200" } });
    const good = await run(...OK);
    expect(good).toMatchObject({ code: 0 });
    expect(good.out).toBe("Zugang github-api ist angelegt (Probe: 200).\n");
    answer = record("stored", { probe: { ok: false, detail: "404 auf /v1" } });
    const bad = await run(...OK);
    expect(bad).toMatchObject({ code: 0 });
    expect(bad.out).toBe("Zugang github-api ist angelegt, aber die Probe scheiterte: 404 auf /v1\n");
    answer = record("stored", { probe: null });
    const none = await run(...OK);
    expect(none.code).toBe(0);
    expect(none.out).toContain("aber die Probe scheiterte");
  });

  it("abgelehnt: nicht erneut vorschlagen, Exit 1", async () => {
    answer = record("rejected");
    const r = await run(...OK);
    expect(r).toMatchObject({ code: 1 });
    expect(r.out).toContain("Die Person hat github-api → https://api.github.com abgelehnt");
  });

  it("entry_not_ready nennt den Editor-Weg; andere Fehler stehen im Wortlaut — beide Exit 1", async () => {
    thrown = new Error("400 Bad Request: entry_not_ready");
    const notReady = await run(...OK);
    expect(notReady.code).toBe(1);
    expect(notReady.out).toContain("sudo av-zugang-edit");
    thrown = new Error("404 Not Found: session_not_found");
    const missing = await run(...OK);
    expect(missing).toMatchObject({ code: 1, out: "", err: "404 Not Found: session_not_found\n" });
  });
});

it("schickt nur den Vorschlag über den eigenen Reporter-Pfad", async () => {
  env = { ANCIENTVOID_ACTIVITY_TOKEN: "test" };
  answer = { created: true, state: "open" };
  expect((await run(...OK)).code).toBe(0);
  expect(calls[0]?.path).toBe("/api/sessions/s-1/access-proposal");
  expect(calls[0]?.body).not.toHaveProperty("sessionId");
});
