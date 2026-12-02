import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLoopConnector } from "../src/index.ts";
import { readFileSync } from "node:fs";
import { confirmHumanGo, hasTargetFile, listTargets, readRequirement } from "../src/plan.ts";
import { sameBlockReason } from "../src/dark.ts";

/** ADR-0142: die Ziele eines Projekts kommen aus seinen Dokumenten — Epics mit Aufgaben, Bugs, ADRs, PRD. */
describe("listTargets / readRequirement (ADR-0142)", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ralph-targets-"));
    for (const d of ["epics", "bugs", "docs/adr"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(
      join(dir, "epics", "EPIC-P96-beispiel.md"),
      [
        "# EPIC-P96 — Dark Fabric: Beispiel",
        "",
        "- [x] **T96.0** Epic anlegen.",
        "- [ ] **T96.1** ADR-Entwurf und Ist-Analyse. Keine Runtime. **Loop:** `ralph-hub` · **AC:** AC-P96-1/2/5 · **Deps:** Go",
        "  - [ ] **Unterzeile** zählt nicht",
        "",
        "- **AC-P96-1 (Autonomie):** Nach Root-Start beendet Single Factory ein Feature ohne Human-Gate.",
        "- **AC-P96-2 (Delegation):** Child überschreitet weder Repo noch Rechte noch Budget.",
        "- **AC-P96-5 (Abnahme):** Manipuliertes bleibt unfreigegeben.",
        "- **AC-P96-7:** Genannt wird sie nicht.",
      ].join("\n"),
    );
    writeFileSync(join(dir, "epics", "README.md"), "# Epics — Index\n");
    writeFileSync(join(dir, "epics", "2026-09-12-PRD-Beispiel.md"), "# PRD Beispiel\n\nDas Produkt.\n");
    writeFileSync(join(dir, "bugs", "bug-0334-offen.md"), "---\nstatus: open\n---\n\n# BUG-0334 — Offener Fehler\n\nText.\n");
    writeFileSync(join(dir, "bugs", "bug-0010-fertig.md"), "---\nstatus: done\n---\n\n# BUG-0010 — Erledigter Fehler\n");
    writeFileSync(join(dir, "bugs", "template.md"), "# Vorlage\n");
    writeFileSync(join(dir, "docs", "adr", "0141-ein-adr.md"), "# ADR-0141 — Ein ADR\n\nStatus: angenommen\n\n## Entscheidung\n\nText.\n");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("BUG-0338: confirmHumanGo setzt Menschen-Go-Haken und Statuszeile", () => {
    writeFileSync(
      join(dir, "epics", "EPIC-P99-go.md"),
      [
        "# EPIC-P99 — Go-Fixture",
        "**Status:** Planungsentwurf; Umsetzung braucht ausdrückliches Go",
        "",
        "- [ ] Menschliches Go zur Implementierung",
        "- [ ] **T99.1** ADR",
      ].join("\n"),
    );
    expect(confirmHumanGo(dir, "EPIC-P99")).toBe(true);
    const text = readFileSync(join(dir, "epics", "EPIC-P99-go.md"), "utf8");
    expect(text).toContain("- [x] Menschliches Go zur Implementierung");
    expect(text).toContain("Umsetzung freigegeben (Dark-Lauf = Go)");
    expect(confirmHumanGo(dir, "EPIC-P99")).toBe(false);
  });

  it("BUG-0338: sameBlockReason erkennt denselben Block trotz REPAIR-Anhang", () => {
    expect(sameBlockReason("Ziel blocked: kein Go", "Ziel blocked: kein Go · REPAIR-1 …")).toBe(true);
    expect(sameBlockReason("Ziel blocked: kein Go", "CI rot: verify")).toBe(false);
  });

  it("listet Epics mit ihren Aufgaben, Bugs, ADRs und die PRD — erledigte mit done", () => {
    const targets = listTargets(dir);
    expect(targets.map((t) => `${t.kind} ${t.id}${t.done ? " (done)" : ""}`)).toEqual([
      "prd PRD",
      "epic EPIC-P96",
      "task T96.0 (done)",
      "task T96.1",
      "bug BUG-0010 (done)",
      "bug BUG-0334",
      "adr ADR-0141",
    ]);
    expect(targets.find((t) => t.id === "T96.1")).toMatchObject({ kind: "task", path: "epics/EPIC-P96-beispiel.md", label: "EPIC-P96: ADR-Entwurf und Ist-Analyse. Keine Runtime." });
    expect(targets.find((t) => t.id === "ADR-0141")).toMatchObject({ label: "ADR-0141 — Ein ADR", path: "docs/adr/0141-ein-adr.md" });
    expect(targets.find((t) => t.id === "PRD")).toMatchObject({ label: "PRD Beispiel" });
  });

  it("ohne Projekt oder ohne Dokumente: leer, kein Wurf — auch über den Connector", async () => {
    expect(listTargets(join(dir, "gibt-es-nicht"))).toEqual([]);
    expect(await createLoopConnector().listTargets!(join(dir, "gibt-es-nicht"))).toEqual([]);
    expect(createLoopConnector().capabilities().options.find((o) => o.key === "target")).toMatchObject({ kind: "target", required: true });
  });

  it("der Auftrag einer Aufgabe: die Zeile aus ihrem Epic samt der Abnahmekriterien, die sie nennt", () => {
    const text = readRequirement(dir, "T96.1", null)!;
    expect(text).toContain("Aufgabe T96.1 aus EPIC-P96 (EPIC-P96-beispiel.md):");
    expect(text).toContain("ADR-Entwurf und Ist-Analyse. Keine Runtime.");
    expect(text).toContain("- AC-P96-1 (Autonomie): Nach Root-Start beendet Single Factory ein Feature ohne Human-Gate.");
    expect(text).toContain("- AC-P96-2 (Delegation)");
    expect(text).toContain("- AC-P96-5 (Abnahme)");
    expect(text).not.toContain("AC-P96-7");
    expect(readRequirement(dir, "T96.9", null)).toBeNull();
  });

  it("der Auftrag eines ADR: Aufforderung samt Pfad und gekürztem Text; Bug-Datei und Starttext bleiben", () => {
    const adr = readRequirement(dir, "ADR-0141", null)!;
    expect(adr).toContain("Setze ADR-0141 um. Dokument: docs/adr/0141-ein-adr.md");
    expect(adr).toContain("# ADR-0141 — Ein ADR");
    expect(readRequirement(dir, "BUG-0334", null)).toContain("# BUG-0334 — Offener Fehler");
    expect(readRequirement(dir, "export-csv", "Baue den Export")).toBe("Baue den Export");
    expect(readRequirement(dir, "export-csv", null)).toBeNull();
  });

  it("hasTargetFile erkennt auf der Basis auch ADRs (nach Nummer) und die PRD", () => {
    const base = ["epics/README.md", "epics/2026-09-12-PRD-Beispiel.md", "bugs/bug-0334-offen.md", "docs/adr/0141-ein-adr.md"];
    expect(hasTargetFile(base, "ADR-0141")).toBe(true);
    expect(hasTargetFile(base, "adr-141")).toBe(true);
    expect(hasTargetFile(base, "ADR-0140")).toBe(false);
    expect(hasTargetFile(base, "PRD")).toBe(true);
    expect(hasTargetFile(base, "BUG-0334")).toBe(true);
    expect(hasTargetFile(base, "EPIC-P96")).toBe(false);
  });
});
