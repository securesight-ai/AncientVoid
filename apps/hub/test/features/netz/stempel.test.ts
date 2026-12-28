/**
 * EPIC-P110 T110.4: Tests für den Backup-Stempel-Sammler.
 */
import { describe, expect, it } from "vitest";
import { liesVaultStempel, parseResticSnapshots, letzterSnapshot } from "../../../src/features/netz/infrastructure/stempel.ts";

describe("liesVaultStempel", () => {
  it("parst einen gültigen ISO 8601-Zeitstempel", () => {
    const zeitStr = "2026-12-16T12:00:00.000Z";
    const zeitMs = liesVaultStempel(zeitStr);
    expect(zeitMs).toBe(Date.parse(zeitStr));
  });

  it("gibt null für einen Hash zurück", () => {
    const zeitMs = liesVaultStempel("abc123def456");
    expect(zeitMs).toBeNull();
  });

  it("gibt null für leeren String zurück", () => {
    const zeitMs = liesVaultStempel("");
    expect(zeitMs).toBeNull();
  });

  it("gibt null für null zurück", () => {
    const zeitMs = liesVaultStempel(null);
    expect(zeitMs).toBeNull();
  });

  it("ignoriert Whitespace", () => {
    const zeitStr = "  2026-12-16T12:00:00.000Z  ";
    const zeitMs = liesVaultStempel(zeitStr);
    expect(zeitMs).toBe(Date.parse("2026-12-16T12:00:00.000Z"));
  });
});

describe("parseResticSnapshots", () => {
  it("parst ein Array von Snapshots", () => {
    const ausgabe = JSON.stringify([
      {
        id: "abc123",
        time: "2026-12-16T12:00:00Z",
        paths: ["/data"],
        hostname: "omarchy",
      },
      {
        id: "def456",
        time: "2026-12-15T12:00:00Z",
        paths: ["/data"],
        hostname: "omarchy",
      },
    ]);
    const snapshots = parseResticSnapshots(ausgabe);
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]).toMatchObject({
      id: "abc123",
      time: "2026-12-16T12:00:00Z",
      paths: ["/data"],
      hostname: "omarchy",
    });
  });

  it("gibt leeres Array bei ungültigem JSON zurück", () => {
    const snapshots = parseResticSnapshots("invalid json");
    expect(snapshots).toEqual([]);
  });

  it("gibt leeres Array bei nicht-Array zurück", () => {
    const snapshots = parseResticSnapshots('{"id": "abc"}');
    expect(snapshots).toEqual([]);
  });

  it("parst Snapshots mit short_id", () => {
    const ausgabe = JSON.stringify([
      {
        short_id: "abc123",
        time: "2026-12-16T12:00:00Z",
        paths: ["/data"],
        hostname: "omarchy",
      },
    ]);
    const snapshots = parseResticSnapshots(ausgabe);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.id).toBe("abc123");
  });
});

describe("letzterSnapshot", () => {
  const snapshots = [
    { id: "1", time: "2026-12-16T12:00:00Z", paths: ["/data"], hostname: "omarchy" },
    { id: "2", time: "2026-12-15T12:00:00Z", paths: ["/data"], hostname: "omarchy" },
    { id: "3", time: "2026-12-14T12:00:00Z", paths: ["/other"], hostname: "omarchy" },
  ];

  it("findet den letzten Snapshot für einen Pfad", () => {
    const letzter = letzterSnapshot(snapshots, "/data");
    expect(letzter?.id).toBe("1");
  });

  it("gibt null zurück, wenn kein Snapshot für den Pfad existiert", () => {
    const letzter = letzterSnapshot(snapshots, "/nonexistent");
    expect(letzter).toBeNull();
  });

  it("sortiert nach Zeit, neuester zuerst", () => {
    const unsortiert = [
      { id: "2", time: "2026-12-15T12:00:00Z", paths: ["/data"], hostname: "omarchy" },
      { id: "1", time: "2026-12-16T12:00:00Z", paths: ["/data"], hostname: "omarchy" },
    ];
    const letzter = letzterSnapshot(unsortiert, "/data");
    expect(letzter?.id).toBe("1");
  });
});