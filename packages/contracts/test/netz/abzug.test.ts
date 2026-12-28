import { describe, expect, it } from "vitest";
import { isFleetRoutable, NetzHostAbzug } from "@ancientvoid/contracts";

/** EPIC-P110 T110.7 (ADR-0173 §4): der eigene Abzug eines Hubs für den Home-Hub — und nur dieser Pfad ist für Fleet-Token offen. */
const ABZUG = {
  id: "omarchy",
  label: "omarchy",
  gesammeltUm: "2026-12-28T10:00:00.000Z",
  fehler: null,
  dienste: [{ id: "tot.service", art: "unit", status: "failed", seit: "2026-12-28T09:00:00.000Z", exitCode: null, beendet: null }],
  raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, seit: "2026-12-27T10:00:00.000Z" }],
  stempel: [{ kennung: "heim-lokal", zeit: "2026-12-28T03:30:00.000Z", bytes: 41, inhalt: "stand-7", fehler: null }],
  sollFehltSeit: [{ dienst: "Agent-Bus", seit: "2026-12-28T08:00:00.000Z" }],
};

describe("NetzHostAbzug (EPIC-P110 T110.7)", () => {
  it("trägt das Ist ohne Bewertung; ohne Abzug ist die Zeit null, die Listen leer", () => {
    expect(NetzHostAbzug.parse(ABZUG)).toEqual(ABZUG);
    expect(NetzHostAbzug.parse({ ...ABZUG, gesammeltUm: null, fehler: "noch kein Abzug", dienste: [], raid: [], stempel: [], sollFehltSeit: [] })).toMatchObject({ gesammeltUm: null, fehler: "noch kein Abzug" });
  });

  it("eine Abweichung braucht ihren Zeitpunkt; ein Zustand außerhalb des Vertrags ist kein Abzug", () => {
    expect(NetzHostAbzug.safeParse({ ...ABZUG, sollFehltSeit: [{ dienst: "x" }] }).success).toBe(false);
    expect(NetzHostAbzug.safeParse({ ...ABZUG, dienste: [{ id: "x", art: "dienst", status: "failed" }] }).success).toBe(false);
  });

  it("Fleet-Token dürfen genau diesen Netz-Pfad lesen: nicht den Zustand, nicht die Datenorte", () => {
    expect(isFleetRoutable("/api/netz/abzug")).toBe(true);
    expect(isFleetRoutable("/api/netz/state")).toBe(false);
    expect(isFleetRoutable("/api/netz/dienste")).toBe(false);
    expect(isFleetRoutable("/api/netz/datenorte?klasse=kalt")).toBe(false);
  });
});
