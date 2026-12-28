/**
 * EPIC-P110 T110.10-T110.13: Tests für den Dream-Cycle-Runner.
 */
import { describe, expect, it } from "vitest";
import type { NetzStateReport } from "@ancientvoid/contracts";
import { istInAllowlist, darfAutoAusgefuehrtWerden, warumNichtAuto } from "../../../src/features/netz/application/dream/allowlist.ts";
import { pruefeDisk, pruefeDienste, pruefeSSDPflege } from "../../../src/features/netz/application/dream/pruefereihen.ts";

describe("Allowlist", () => {
  it("kennt erlaubte Befehle", () => {
    expect(istInAllowlist("journalctl --vacuum-size=1G")).not.toBeNull();
    expect(istInAllowlist("rm -rf /tmp/agent-123")).not.toBeNull();
    expect(istInAllowlist("rm -rf /tmp/worktree-456-wt")).not.toBeNull();
  });

  it("kennt nicht erlaubte Befehle", () => {
    expect(istInAllowlist("rm -rf /")).toBeNull();
    expect(istInAllowlist("systemctl restart nginx")).toBeNull();
  });

  it("prüft, ob Befehle automatisch ausgeführt werden dürfen", () => {
    expect(darfAutoAusgefuehrtWerden("journalctl --vacuum-size=1G")).toBe(true);
    expect(darfAutoAusgefuehrtWerden("rm -rf /tmp/agent-123")).toBe(true);
    expect(darfAutoAusgefuehrtWerden("rm -rf /")).toBe(false);
  });

  it("liefert den Grund, warum ein Befehl nicht automatisch ausgeführt werden darf", () => {
    expect(warumNichtAuto("journalctl --vacuum-size=1G")).toBeNull();
    expect(warumNichtAuto("rm -rf /")).toBe("Befehl ist nicht in der Allowlist");
  });
});

describe("Prüfreihen", () => {
  const report: NetzStateReport = {
    generatedAt: new Date().toISOString(),
    hosts: [
      {
        id: "test-host",
        label: "Test Host",
        error: null,
        level: "crit",
        disks: [
          { mount: "/", usedPercent: 95 },
          { mount: "/home", usedPercent: 85 },
        ],
        swapUsedPercent: null,
        backups: [],
        dienste: [
          {
            id: "nginx.service",
            name: "nginx",
            status: "failed",
            seit: null,
            ramMb: null,
            cpuPercent: null,
          },
        ],
        ssdDateien: [
          {
            pfad: "/models/deepseek.gguf",
            groesseBytes: 132 * 1024 * 1024 * 1024,
            lesungenProWoche: 100,
            lesegeschwindigkeitMBs: 2.3,
            lesegeschwindigkeitVor30TagenMBs: 5.8,
            degradationProzent: 60,
            letzterRefresh: null,
          },
        ],
        alarms: [],
        truncated: 0,
      },
    ],
    truncated: 0,
    fehlendeQuellen: [],
  };

  it("pruefeDisk findet zu volle Platten", async () => {
    const ergebnis = await pruefeDisk(report);
    expect(ergebnis.reihe).toBe("disk");
    expect(ergebnis.funde).toHaveLength(2);
    expect(ergebnis.funde[0]?.level).toBe("crit");
    expect(ergebnis.funde[0]?.beschreibung).toContain("95%");
    expect(ergebnis.funde[1]?.level).toBe("warn");
    expect(ergebnis.funde[1]?.beschreibung).toContain("85%");
  });

  it("pruefeDienste findet fehlgeschlagene Dienste", async () => {
    const ergebnis = await pruefeDienste(report);
    expect(ergebnis.reihe).toBe("dienste");
    expect(ergebnis.funde).toHaveLength(1);
    expect(ergebnis.funde[0]?.level).toBe("crit");
    expect(ergebnis.funde[0]?.beschreibung).toContain("nginx");
  });

  it("pruefeSSDPflege findet häufig gelesene Dateien und Degradation", async () => {
    const ergebnis = await pruefeSSDPflege(report);
    expect(ergebnis.reihe).toBe("ssd_pflege");
    expect(ergebnis.funde).toHaveLength(2);
    expect(ergebnis.funde[0]?.beschreibung).toContain("häufig gelesen");
    expect(ergebnis.funde[1]?.beschreibung).toContain("Degradation");
  });
});