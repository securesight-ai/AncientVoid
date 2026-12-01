import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { expect, it } from "vitest";

// Ausgabe-Assertions sind sprachfest — Sprache hier pinnen (EPIC-P61 T61.8).
process.env.AV_LANG = "de";

/** EPIC-P80 (ADR-0118, D6): hubctl scan gegen einen Fake-Hub — dieselbe Route wie die PWA. */

function fakeHub(): Promise<{ url: string; close: () => Promise<void>; requests: { method: string; url: string; body: string }[]; polls: () => number }> {
  const requests: { method: string; url: string; body: string }[] = [];
  let polls = 0;
  const server = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests.push({ method: req.method ?? "GET", url: req.url ?? "", body });
      if (req.method === "POST" && req.url === "/api/pentest/scan") {
        const parsed = JSON.parse(body) as { target: string; profile: string };
        if (parsed.target !== "100.64.0.1" && parsed.target !== "100.64.0.2" && parsed.target !== "100.64.0.3") {
          // D5: Allowlisten-Abbruch bleibt sichtbar — nie still.
          res.statusCode = 422;
          res.end(JSON.stringify({ error: `Ziel „${parsed.target}" steht nicht auf der Allowliste (D5).` }));
          return;
        }
        if (parsed.target === "100.64.0.2") {
          // BUG-0323: der Start antwortet sofort — das Ergebnis kommt erst über die Detail-Route.
          polls = 0;
          res.statusCode = 202;
          res.end(JSON.stringify({ job: { id: "job-poll", target: parsed.target, profile: parsed.profile, state: "running", summary: null } }));
          return;
        }
        if (parsed.target === "100.64.0.3") {
          // BUG-0323 Nachlass: im ersten Poll-Tick fehlt jede Antwort (Netz aus dem Lauf).
          polls = 0;
          res.statusCode = 202;
          res.end(JSON.stringify({ job: { id: "job-netz", target: parsed.target, profile: parsed.profile, state: "running", summary: null } }));
          return;
        }
        res.statusCode = 202;
        res.end(JSON.stringify({ job: { id: "6f6a8f3e-1f5d-4c60-9b4c-7a2f3d1e0b12", target: parsed.target, profile: parsed.profile, state: "done", summary: { hosts: 2, hostsUp: 1, portsOpen: 3, truncated: false } } }));
        return;
      }
      if (req.method === "GET" && (req.url ?? "").startsWith("/api/pentest/jobs/")) {
        polls++;
        if ((req.url ?? "").endsWith("job-netz") && polls === 1) {
          // Der Hub ist in diesem Moment nicht erreichbar — die Verbindung geht ohne Antwort kaputt.
          res.socket?.destroy();
          return;
        }
        res.statusCode = 202;
        res.end(JSON.stringify(polls >= 2
          ? { job: { id: "job-poll", target: "100.64.0.2", profile: "services", state: "done", summary: { hosts: 1, hostsUp: 1, portsOpen: 0, findings: 2, truncated: false } }, parsed: null, output: "Host is up\n", truncated: false }
          : { job: { id: "job-poll", target: "100.64.0.2", profile: "services", state: "running", summary: null }, parsed: null, output: null, truncated: false }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: "unbekannt" }));
    });
  });
  return new Promise((ready) => {
    server.listen(0, "127.0.0.1", () => {
      ready({
        url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
        close: () => new Promise<void>((done, fail) => server.close((err) => (err ? fail(err) : done()))),
        requests,
        polls: () => polls,
      });
    });
  });
}

const run = (hubUrl: string, args: string[]) =>
  promisify(execFile)(process.execPath, [resolve("apps/hubctl/src/cli.ts"), ...args], {
    env: { ...process.env, ANCIENTVOID_URL: hubUrl, ANCIENTVOID_TOKEN: "" },
  });

it("P80: hubctl scan ruft die Scan-Route mit Ziel und Profil auf und zeigt den Job", async () => {
  const hub = await fakeHub();
  try {
    const out = await run(hub.url, ["scan", "100.64.0.1", "--profile", "services"]);
    expect(out.stdout).toContain("done");
    expect(out.stdout).toContain("100.64.0.1");
    expect(out.stdout).toContain("services");
    expect(hub.requests.some((r) => r.method === "POST" && r.url === "/api/pentest/scan")).toBe(true);
  } finally {
    await hub.close();
  }
});

it("P80: Allowlisten-Abbruch bleibt sichtbar — Fehler, nie ein stiller Ausstieg (Fail loud)", async () => {
  const hub = await fakeHub();
  try {
    await expect(run(hub.url, ["scan", "10.0.0.9"])).rejects.toThrow(/422/);
  } finally {
    await hub.close();
  }
});

it("P80: ohne Ziel bleibt es bei der Benutzung-Zeile (Exit 1)", async () => {
  const hub = await fakeHub();
  try {
    await expect(run(hub.url, ["scan"])).rejects.toThrow(/Command failed/);
    expect(hub.requests.some((r) => r.url === "/api/pentest/scan")).toBe(false);
  } finally {
    await hub.close();
  }
});

it("P93: mission mit --goal und --backend landet unverändert im Body der Route (D6)", async () => {
  const hub = await fakeHub();
  try {
    const out = await run(hub.url, ["scan", "100.64.0.1", "--profile", "mission", "--backend", "artex", "--goal", "Login prüfen und belegen"]);
    expect(out.stdout).toContain("done");
    const body = JSON.parse(hub.requests.find((r) => r.url === "/api/pentest/scan")?.body ?? "{}") as Record<string, unknown>;
    expect(body).toMatchObject({ target: "100.64.0.1", profile: "mission", backend: "artex", goal: "Login prüfen und belegen" });
  } finally {
    await hub.close();
  }
});

it("P93: ein unbekanntes Profil bleibt bei der Benutzung-Zeile — die Route ruft es nicht an", async () => {
  const hub = await fakeHub();
  try {
    await expect(run(hub.url, ["scan", "100.64.0.1", "--profile", "Mission"])).rejects.toThrow(/Command failed/);
    expect(hub.requests.some((r) => r.url === "/api/pentest/scan")).toBe(false);
  } finally {
    await hub.close();
  }
});

it("BUG-0323: antwortet der Start mit einem laufenden Job, pollt hubctl ihn bis zum Ende", async () => {
  const hub = await fakeHub();
  try {
    const out = await run(hub.url, ["scan", "100.64.0.2", "--profile", "services"]);
    const gedruckt = JSON.parse(out.stdout.slice(out.stdout.indexOf("{"))) as { job?: { state?: string }; output?: string };
    expect(gedruckt.job?.state).toBe("done");
    expect(gedruckt.output).toContain("Host is up");
    expect(hub.polls()).toBeGreaterThanOrEqual(2);
  } finally {
    await hub.close();
  }
}, 30_000);

it("BUG-0323 (Nachlass): ein ausfallender Poll-Tick wirft den Lesezyklus nicht raus — der nächste bringt das Ergebnis", async () => {
  const hub = await fakeHub();
  try {
    const out = await run(hub.url, ["scan", "100.64.0.3"]);
    const gedruckt = JSON.parse(out.stdout.slice(out.stdout.indexOf("{"))) as { job?: { state?: string }; output?: string };
    expect(gedruckt.job?.state).toBe("done");
    expect(out.stderr).toContain("job-netz");
    expect(out.stderr).toMatch(/erreichbar|reachable/);
  } finally {
    await hub.close();
  }
}, 30_000);
