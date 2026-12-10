import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, HubConfig } from "../../src/platform/config.ts";

/** ADR-0087 Nachtrag 2026-11-23: terminals[].shell + terminalAutodetect. */
describe("HubConfig terminals (ADR-0087)", () => {
  it("lokale Ziele dürfen eine Shell (Pfad oder Name) benennen", () => {
    const cfg = HubConfig.parse({
      terminals: [
        { id: "hub", label: "Hub-Host", local: true, shell: "/usr/bin/zsh" },
        { id: "hub2", label: "Zweites", local: true, shell: "fish" },
      ],
    });
    expect(cfg.terminals[0]?.shell).toBe("/usr/bin/zsh");
    expect(cfg.terminals[1]?.shell).toBe("fish");
  });

  it("shell nur für local=true — auf ssh-Zielen ein Parse-Fehler (fail loud)", () => {
    expect(() =>
      HubConfig.parse({ terminals: [{ id: "evo", label: "evo", ssh: "evo", shell: "zsh" }] }),
    ).toThrow(/shell nur für local/);
  });

  it("shell mit Whitespace/Metazeichen wird abgelehnt (wandert in script -c)", () => {
    expect(() =>
      HubConfig.parse({ terminals: [{ id: "hub", label: "H", local: true, shell: "bash; rm -rf /" }] }),
    ).toThrow();
  });

  it("terminalAutodetect: Default an, explizit abschaltbar", () => {
    expect(DEFAULT_CONFIG.terminalAutodetect).toBe(true);
    expect(HubConfig.parse({}).terminalAutodetect).toBe(true);
    expect(HubConfig.parse({ terminalAutodetect: false }).terminalAutodetect).toBe(false);
  });
});

/** ADR-0150: Zugangsweg — eine Adresse, unter der die PWA den Hub erreicht; WebAuthn bindet einen Passkey je Adresse. */
describe("HubConfig server.accessPaths (ADR-0150)", () => {
  it("Voreinstellung leer; jeder Zugangsweg nennt sein Netz und seine Adresse", () => {
    expect(DEFAULT_CONFIG.server.accessPaths).toEqual([]);
    const cfg = HubConfig.parse({
      server: {
        accessPaths: [
          { network: "netbird", url: "https://hub.example.org:7443" },
          { network: "tailscale", url: "https://hub.example.org", rpId: "example.org" },
        ],
      },
    });
    expect(cfg.server.accessPaths).toEqual([
      { network: "netbird", url: "https://hub.example.org:7443" },
      { network: "tailscale", url: "https://hub.example.org", rpId: "example.org" },
    ]);
  });

  it("ein unbekanntes Netz ist ein Parse-Fehler (fail loud)", () => {
    expect(() => HubConfig.parse({ server: { accessPaths: [{ network: "wireguard", url: "https://hub.example.org" }] } })).toThrow();
  });

  it.each([
    ["mit Abfrage", "https://hub.example.org/?token=1"],
    ["mit Anmeldedaten", "https://user:geheim@hub.example.org"],
    ["ohne http(s)", "ftp://hub.example.org"],
    ["gar keine Adresse", "hub.example.org"],
  ])("eine Adresse %s wird abgelehnt", (_grund, url) => {
    expect(() => HubConfig.parse({ server: { accessPaths: [{ network: "https", url }] } })).toThrow();
  });

  it("eine Adresse mit Pfad wird mit Grund abgelehnt: gemeint ist der Origin", () => {
    expect(() => HubConfig.parse({ server: { accessPaths: [{ network: "https", url: "https://hub.example.org/pfad" }] } })).toThrow(/Origin/);
  });

  it("webauthn.origin ohne Schema wird mit Grund abgelehnt: die Relying-Party braucht einen Origin", () => {
    expect(() => HubConfig.parse({ webauthn: { origin: "hub.tail1234.ts.net" } })).toThrow(/Origin/);
  });

  it("webauthn.origin nimmt einen Origin mit Port an und fällt auf die lokale Vorgabe zurück", () => {
    expect(HubConfig.parse({ webauthn: { origin: "https://hub.example.org:7443" } }).webauthn.origin).toBe("https://hub.example.org:7443");
    expect(HubConfig.parse({}).webauthn.origin).toBe("http://localhost:7373");
  });
});
