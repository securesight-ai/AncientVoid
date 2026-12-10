import { describe, expect, it } from "vitest";
import { relyingPartiesFrom, resolveRelyingParty } from "../../../src/features/identity/domain/relying-party.ts";

/** ADR-0150: ein Passkey je Zugangsweg — die Relying-Party folgt aus der Adresse, von der die Anfrage kommt. */
describe("Zugangswege → Relying-Parties (ADR-0150)", () => {
  const bisher = { rpName: "AncientVoid", rpId: "hub.tail1234.ts.net", origin: "https://hub.tail1234.ts.net" };

  it("ohne Zugangsweg bleibt es bei der einen Adresse aus webauthn — alte Konfigurationen unverändert", () => {
    expect(relyingPartiesFrom({ ...bisher, accessPaths: [] })).toEqual({
      rpName: "AncientVoid",
      parties: [{ rpId: "hub.tail1234.ts.net", origin: "https://hub.tail1234.ts.net" }],
    });
  });

  it("jeder Zugangsweg bringt seine eigene Adresse mit; rpId ist ohne Angabe der Hostname, Ports bleiben erhalten", () => {
    const cfg = relyingPartiesFrom({
      ...bisher,
      accessPaths: [
        { network: "netbird", url: "https://Hub.Example.org:7443/" },
        { network: "https", url: "https://zuhause.example.org", rpId: "example.org" },
      ],
    });
    expect(cfg.parties).toEqual([
      { rpId: "hub.tail1234.ts.net", origin: "https://hub.tail1234.ts.net" },
      { rpId: "hub.example.org", origin: "https://hub.example.org:7443" },
      { rpId: "example.org", origin: "https://zuhause.example.org" },
    ]);
  });

  it("ein Zugangsweg, der die bisherige Adresse wiederholt, ändert nichts an ihr (erste Nennung gilt)", () => {
    const cfg = relyingPartiesFrom({
      ...bisher,
      accessPaths: [{ network: "tailscale", url: "https://hub.tail1234.ts.net", rpId: "ts.net" }],
    });
    expect(cfg.parties).toEqual([{ rpId: "hub.tail1234.ts.net", origin: "https://hub.tail1234.ts.net" }]);
  });
});

describe("Relying-Party der Anfrage (ADR-0150)", () => {
  const cfg = relyingPartiesFrom({
    rpName: "AncientVoid",
    rpId: "a.example.org",
    origin: "https://a.example.org",
    accessPaths: [{ network: "netbird", url: "https://b.example.org:7443" }],
  });
  const A = { rpId: "a.example.org", origin: "https://a.example.org" };
  const B = { rpId: "b.example.org", origin: "https://b.example.org:7443" };

  it("der Origin-Kopf des Browsers wählt den Weg — auch wenn der Host einen anderen nennt", () => {
    expect(resolveRelyingParty(cfg, { origin: "https://b.example.org:7443", host: "a.example.org" })).toEqual(B);
    expect(resolveRelyingParty(cfg, { origin: "https://a.example.org" })).toEqual(A);
  });

  it("ein fremder Origin bekommt keinen Weg — auch nicht über den Host", () => {
    expect(resolveRelyingParty(cfg, { origin: "https://boese.example.org", host: "b.example.org:7443" })).toBeNull();
  });

  it("GET ohne Origin: der Host nennt den Weg; ein unbekannter Host bekommt keinen", () => {
    expect(resolveRelyingParty(cfg, { host: "b.example.org:7443" })).toEqual(B);
    expect(resolveRelyingParty(cfg, { host: "A.example.org" })).toEqual(A);
    expect(resolveRelyingParty(cfg, { host: "192.0.2.10:7373" })).toBeNull();
    expect(resolveRelyingParty(cfg, {})).toBeNull();
  });

  it("nur eine Adresse konfiguriert: sie gilt für jede Anfrage — Verhalten wie vor ADR-0150", () => {
    const einzel = relyingPartiesFrom({ rpName: "x", rpId: "localhost", origin: "http://localhost:7373", accessPaths: [] });
    const party = { rpId: "localhost", origin: "http://localhost:7373" };
    expect(resolveRelyingParty(einzel, { origin: "https://boese.example.org" })).toEqual(party);
    expect(resolveRelyingParty(einzel, { host: "127.0.0.1:7373" })).toEqual(party);
    expect(resolveRelyingParty(einzel, {})).toEqual(party);
  });
});
