import { describe, expect, it } from "vitest";
import { NetzDatenorte } from "../../src/netz/datenorte.ts";

/** EPIC-P110 T110.6 (ADR-0154 §2): die Form der Soll-Datei — was gelten darf, und was mit Grund abgelehnt wird. */
const datei = (einfuegen: Record<string, unknown> = {}) => ({
  stand: "2026-12-28",
  quelle: "20_systems/network/SSOT-Netz.md",
  hosts: [{ id: "omarchy", label: "omarchy" }],
  services: [],
  backups: [],
  dataStores: [],
  ...einfuegen,
});

describe("Soll-Datei datenorte (EPIC-P110 T110.6)", () => {
  it("eine leere Erwartung ist gültig: Hosts allein, die Listen ausdrücklich leer — fehlen dürfen sie nicht", () => {
    expect(NetzDatenorte.safeParse(datei({ backups: undefined })).success).toBe(false);
    const gelesen = NetzDatenorte.parse(datei());
    expect(gelesen).toEqual({ stand: "2026-12-28", quelle: "20_systems/network/SSOT-Netz.md", hosts: [{ id: "omarchy", label: "omarchy" }], services: [], backups: [], dataStores: [] });
  });

  it("ohne Host, mit falschem Tag oder falscher Kennung gibt es keine Soll-Datei", () => {
    expect(NetzDatenorte.safeParse(datei({ hosts: [] })).success).toBe(false);
    expect(NetzDatenorte.safeParse(datei({ stand: "28.12.2026" })).success).toBe(false);
    expect(NetzDatenorte.safeParse(datei({ hosts: [{ id: "Omarchy", label: "x" }] })).success).toBe(false);
  });

  it("ein Soll-Dienst braucht eine Angabe; eine Unit mit Endung oder ein Port genügen", () => {
    const service = (pruefung: Record<string, unknown>) => datei({ services: [{ host: "omarchy", name: "Web", pruefung }] });
    expect(NetzDatenorte.safeParse(service({})).success).toBe(false);
    expect(NetzDatenorte.safeParse(service({ unit: "web" })).success).toBe(false);
    expect(NetzDatenorte.safeParse(service({ unit: "web.service" })).success).toBe(true);
    expect(NetzDatenorte.safeParse(service({ port: 18799 })).success).toBe(true);
    expect(NetzDatenorte.safeParse(service({ port: 70000 })).success).toBe(false);
  });

  it("jede Angabe nennt einen Host der Liste, ein Datenort ein bekanntes Backup", () => {
    const fremd = NetzDatenorte.safeParse(datei({ services: [{ host: "nas", name: "x", pruefung: { port: 1 } }] }));
    expect(fremd.success).toBe(false);
    expect(!fremd.success && fremd.error.issues[0]?.message).toBe("unbekannter Host „nas“ — die Liste kennt nur omarchy");

    const ohneBackup = NetzDatenorte.safeParse(datei({ dataStores: [{ id: "vault", host: "omarchy", klasse: "heiss", pfad: "/v", zugriff: "Datei", backup: "nas-nacht" }] }));
    expect(ohneBackup.success).toBe(false);
    expect(!ohneBackup.success && ohneBackup.error.issues[0]?.path).toEqual(["dataStores", 0, "backup"]);

    const klasse = NetzDatenorte.safeParse(datei({ dataStores: [{ id: "vault", host: "omarchy", klasse: "lauwarm", pfad: "/v", zugriff: "Datei" }] }));
    expect(klasse.success).toBe(false);
  });

  it("Hosts, Backups und Datenorte tragen ihre Kennung je einmal", () => {
    const doppelt = NetzDatenorte.safeParse(
      datei({
        hosts: [
          { id: "omarchy", label: "a" },
          { id: "omarchy", label: "b" },
        ],
        backups: [
          { id: "b1", host: "omarchy", taktSec: 60, pfad: "/b" },
          { id: "b1", host: "omarchy", taktSec: 60, pfad: "/c" },
        ],
      }),
    );
    expect(doppelt.success).toBe(false);
    expect(!doppelt.success && doppelt.error.issues.map((issue) => issue.message)).toEqual(["Host „omarchy“ steht zweimal", "Backup „b1“ steht zweimal"]);
  });
});
