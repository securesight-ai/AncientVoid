import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { announcedActionPorts, announcedPorts } from "../../../src/features/browser/domain/target-guard.ts";
import { BrowserService } from "../../../src/features/browser/infrastructure/browser-service.ts";

/**
 * EPIC-P119 T119.6 (ADR-0156): Der Browser-Arbeitsplatz darf auch die Loopback-Ports öffnen, die ein
 * laufender Befehl der Session in seiner Ausgabe nennt — der eigene Port des Hubs nie.
 */
describe("announcedPorts — Loopback-Adressen in der Ausgabe eines Befehls", () => {
  it("liest Loopback-Literale mit Port, in Reihenfolge, ohne Doppelte; Namen und Fremdes zählen nicht", () => {
    const ausgabe = [
      "  VITE v6.0.0  ready in 412 ms",
      "  ➜  Local:   http://localhost:5173/",
      "  ➜  Network: http://0.0.0.0:5173/",
      "  ➜  http://127.0.0.1:3000/login und wieder http://localhost:5173/",
      "  Docs: https://example.com/http://localhost:9999",
    ].join("\n");
    expect(announcedPorts(ausgabe, 0)).toEqual([5173, 3000]);
    expect(announcedPorts("http://[::1]:8080/ und http://127.0.0.1:80", 0)).toEqual([8080, 80]);
    expect(announcedPorts("http://localhost/ ohne Port, http://127.0.0.1:70000/ zu hoch, http://127.0.0.1:0/", 0)).toEqual([]);
  });

  it("der eigene Port des Hubs zählt nie — die Hub-URL bleibt unerreichbar", () => {
    expect(announcedPorts("Proxy auf http://127.0.0.1:7373/ und App auf http://localhost:5173/", 7373)).toEqual([5173]);
    expect(announcedPorts("http://127.0.0.1:7373/", 7373)).toEqual([]);
  });

  it("nur laufende Befehle melden ihre Ports", () => {
    const laufend = { status: "running", output: "http://localhost:5173/" };
    const beendet = { status: "succeeded", output: "http://localhost:4173/" };
    expect(announcedActionPorts([beendet, laufend, { status: "running", output: "http://127.0.0.1:5173/" }], 0)).toEqual([5173]);
  });
});

describe("BrowserService folgt den Befehlen einer Session", () => {
  it("allowedOrigins führt Workspace-Ports und Ports laufender Befehle — ohne Chromium zu starten", async () => {
    const dir = mkdtempSync(join(tmpdir(), "av-p119-"));
    const svc = new BrowserService({ dataDir: dir, portsFor: async () => [3000], hubPort: 7373 });
    expect((await svc.status("s1")).allowedOrigins).toEqual(["http://127.0.0.1:3000"]);
    svc.followActions({ list: () => [{ status: "running", output: "Local: http://localhost:5173/ · Hub: http://127.0.0.1:7373/" }] });
    expect((await svc.status("s1")).allowedOrigins).toEqual(["http://127.0.0.1:3000", "http://127.0.0.1:5173"]);
    expect((await svc.status("s1")).state).toBe("closed");
  });
});
