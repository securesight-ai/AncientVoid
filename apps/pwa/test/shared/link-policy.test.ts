import { describe, expect, it } from "vitest";
import { linkKlick, linkZiel, type LinkUmgebung } from "../../src/shared/link-policy.ts";

// EPIC-P85 §3.2: die Klassifizierung ist eine reine Funktion, der Weg zum Fenster
// wird durchgereicht (Der Testlauftrog ist Knoten ohne Browser; das DOM Wiring in
// main.tsx ruft genau diese Funktionen — der Weg selbst wird in e2e/specs/link-policy.spec.ts gefahren.)

const OWN = "http://127.0.0.1:7373";

function umgebung(standalone: boolean, fenster: Record<string, unknown> | null = { ok: true }): LinkUmgebung & { aktionen: string[] } {
  const aktionen: string[] = [];
  return {
    aktionen,
    ownOrigin: () => OWN,
    standalone: () => standalone,
    oeffneFenster: (url) => {
      aktionen.push(`fenster:${url}`);
      return fenster;
    },
    inAppNavigieren: (hash) => void aktionen.push(`in-app:${hash}`),
    rueckmeldung: (url) => void aktionen.push(`rueckmeldung:${url}`),
  };
}

describe("EPIC-P85 T85.2: zentrale Link-Klick-Policy", () => {
  it("Regel 1: eigener Hub-Ursprung mit Hash-Route geht in-app — auf allen Pfaden", () => {
    expect(linkZiel(`${OWN}/#/anhang/abc`, OWN, false)).toBe("in-app");
    expect(linkZiel(`${OWN}/#/anhang/abc`, OWN, true)).toBe("in-app");
  });

  it("Regel 2: externer Link im Browser-Tab bleibt beim unveränderten Weg", () => {
    expect(linkZiel("http://localhost:7373/sonstwas", OWN, false)).toBe("neutral");
  });

  it("Regel 3: externer Link installiert geht aufs Fenster — der Weg wird versucht", () => {
    expect(linkZiel("https://example.invalid/pfad", OWN, true)).toBe("fenster");
  });

  it("Regel 4: mailto und Unbekanntes bleiben unverändert", () => {
    expect(linkZiel("mailto:wer@beispiel.de", OWN, true)).toBe("neutral");
    expect(linkZiel("mailto:wer@beispiel.de", OWN, false)).toBe("neutral");
    expect(linkZiel("javascript:alert(1)", OWN, true)).toBe("neutral");
    expect(linkZiel(`${OWN}/api/health`, OWN, false)).toBe("neutral");
  });

  it("in-app-Klick navigiert über die Hash-Route, ohne Fenster", () => {
    const um = umgebung(false);
    expect(linkKlick(`${OWN}/#/anhang/abc`, um)).toBe("in-app");
    expect(um.aktionen).toEqual([`in-app:#/anhang/abc`]);
  });

  it("installierter externer Klick: Fenster weg, wenn es keines gibt — sichtbar, nie still (BUG-0290)", () => {
    const um = umgebung(true, null);
    const url = "https://example.invalid/pfad";
    expect(linkKlick(url, um)).toBe("rueckmeldung");
    expect(um.aktionen).toEqual([`fenster:${url}`, `rueckmeldung:${url}`]);
  });

  it("installierter externer Klick: Fenster gemeldet → kein Fallback nötig", () => {
    const um = umgebung(true);
    const url = "https://example.invalid/pfad";
    expect(linkKlick(url, um)).toBe("geoeffnet");
    expect(um.aktionen).toEqual([`fenster:${url}`]);
    expect(um.aktionen.some((a) => a.startsWith("rueckmeldung"))).toBe(false);
  });

  it("Browser-Tab-Klick wird durchgereicht (naviver Weg, nothing to steal)", () => {
    const um = umgebung(false);
    expect(linkKlick("http://localhost:7373/x", um)).toBe("durchgereicht");
    expect(um.aktionen).toEqual([]);
  });

  it("was die Policy nicht klassifiziert, lässt sie unverändert", () => {
    const um = umgebung(true);
    expect(linkKlick("mailto:a@b.c", um)).toBe("durchgereicht");
    expect(um.aktionen).toEqual([]);
  });
});
