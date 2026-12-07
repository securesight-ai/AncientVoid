import { describe, expect, it } from "vitest";
import { normalizeRoute, parentOrigins, parseInbound, tourMessage } from "../../../src/features/demo/domain/tour.ts";

describe("Tour-Signal: Routen ohne Inhalt (EPIC-P109 T109.6, PM109-4)", () => {
  it("ersetzt IDs und schneidet Pfade, Dateinamen und Query ab", () => {
    expect(normalizeRoute("#/")).toBe("#/");
    expect(normalizeRoute("")).toBe("#/");
    expect(normalizeRoute("#/freigaben")).toBe("#/freigaben");
    expect(normalizeRoute("#/sessions/3985d6cd-f64f-4661-9471-ae9d38ad7a53")).toBe("#/sessions/:id");
    expect(normalizeRoute("#/sessions/3985d6cd-f64f-4661-9471-ae9d38ad7a53/code/src/geheim.ts:L4")).toBe("#/sessions/:id/code");
    expect(normalizeRoute("#/hosts/demo-laptop/sessions/abc123def456")).toBe("#/hosts/:host/sessions");
    expect(normalizeRoute("#/swarms?swarm=Mein%20Plan")).toBe("#/swarms");
    expect(normalizeRoute("#/notizen/datei/Privat/Tagebuch.md")).toBe("#/notizen/datei");
  });

  it("baut Nachrichten nur mit Kennung, Version und Typ", () => {
    expect(tourMessage({ type: "event", name: "approval.decided" })).toEqual({ source: "ancientvoid-demo", v: 1, type: "event", name: "approval.decided" });
  });
});

describe("Tour-Signal: Ursprünge (AC-P109-4)", () => {
  const self = "https://ancientvoid.example";

  it("erlaubt den eigenen Ursprung und nur wohlgeformte konfigurierte", () => {
    expect(parentOrigins(self, undefined)).toEqual([self]);
    expect(parentOrigins(self, " http://127.0.0.1:5181 ,javascript:alert(1),*,https://x.example/pfad")).toEqual([self, "http://127.0.0.1:5181"]);
  });

  it("folgt nur navigate von erlaubten Ursprüngen auf schlichte Routen", () => {
    const ok = { source: "echoes-tour", v: 1, type: "navigate", route: "#/freigaben" };
    expect(parseInbound(ok, self, [self])).toEqual({ route: "#/freigaben" });
    expect(parseInbound(ok, "https://evil.example", [self])).toBeUndefined();
    expect(parseInbound({ ...ok, route: "javascript:alert(1)" }, self, [self])).toBeUndefined();
    expect(parseInbound({ ...ok, route: "#/x?token=1" }, self, [self])).toBeUndefined();
    expect(parseInbound({ ...ok, type: "eval" }, self, [self])).toBeUndefined();
    expect(parseInbound({ ...ok, v: 2 }, self, [self])).toBeUndefined();
    expect(parseInbound("navigate", self, [self])).toBeUndefined();
  });
});
