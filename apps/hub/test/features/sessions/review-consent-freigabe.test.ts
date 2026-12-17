import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { consentClaimsText, consentRumpf, consentStaleReason, liesConsent, type SecondOpinionClaims } from "../../../src/features/sessions/domain/second-opinion-consent.ts";
import { createHmacConsent, sha256Hex } from "../../../src/features/sessions/infrastructure/second-opinion-crypto.ts";

const ANSPRUECHE: SecondOpinionClaims = {
  actor: "pixel-9",
  requestId: "9f0c3d2e-1b4a-4c5d-8e6f-708192a3b4c5",
  sourceSessionId: "quelle-1",
  kind: "message",
  subject: { seq: 4 },
  adapter: "claude",
  model: "opus",
  blind: true,
  contentHash: "a".repeat(64),
};
const MAC = (rumpf: string): string => createHmac("sha256", Buffer.alloc(32, 7)).update(rumpf, "utf8").digest("hex");
const token = (claims: SecondOpinionClaims = ANSPRUECHE, ablauf = 1_800_000_000_000): string => `${consentRumpf(ablauf, claims)}.${MAC(consentRumpf(ablauf, claims))}`;
const schluessel = Buffer.alloc(32, 7);
const jetzt = 1_800_000_000_000 - 60_000;

describe("kanonischer Text und Zerlegen der Freigabe (EPIC-P117 T117.9, ADR-0155 §3)", () => {
  it("der Text nennt die neun Ansprüche in fester Reihenfolge, den Bezug in fester Ordnung", () => {
    expect(consentClaimsText(ANSPRUECHE)).toBe(
      '{"actor":"pixel-9","requestId":"9f0c3d2e-1b4a-4c5d-8e6f-708192a3b4c5","sourceSessionId":"quelle-1","kind":"message","subject":{"seq":4},"adapter":"claude","model":"opus","blind":true,"contentHash":"' + "a".repeat(64) + '"}',
    );
    expect(consentRumpf(1_800_000_000_000, { ...ANSPRUECHE, model: null, subject: { headSha: "r2", baseRef: "main" }, kind: "diff" })).toBe(
      'v1.1800000000000.{"actor":"pixel-9","requestId":"9f0c3d2e-1b4a-4c5d-8e6f-708192a3b4c5","sourceSessionId":"quelle-1","kind":"diff","subject":{"baseRef":"main","headSha":"r2"},"adapter":"claude","model":null,"blind":true,"contentHash":"' + "a".repeat(64) + '"}',
    );
  });

  it("liest Rumpf, Ablauf und Ansprüche eines Tokens — der MAC bleibt der Infrastruktur", () => {
    const gelesen = liesConsent(token());
    expect(gelesen).toEqual({ rumpf: consentRumpf(1_800_000_000_000, ANSPRUECHE), expiresAtMs: 1_800_000_000_000, claims: ANSPRUECHE });
    // Punkte in einem Anspruch (Modellname, Diff-Stand) verwechseln keinen Trenner.
    expect(liesConsent(token({ ...ANSPRUECHE, model: "gpt-4.1-mini", subject: { baseRef: "release/1.2", headSha: "31172f3.1" }, kind: "diff" }))?.claims).toMatchObject({ model: "gpt-4.1-mini" });
  });

  it("was keine Freigabe des Hubs ist: null — nie ein Fehler, nie ein halber Anspruch", () => {
    for (const kaputt of [undefined, null, 42, "", "v1", ".", `v1.1800000000000.{}`, `x.1.{}.${MAC("x.1.{}")}`, `${consentRumpf(1, ANSPRUECHE)}.zu-kurz`, `${consentRumpf(1, ANSPRUECHE)}.${"g".repeat(64)}`, `${consentRumpf(1, ANSPRUECHE)}.${"a".repeat(63)}`, `${consentRumpf(1, ANSPRUECHE)}.${"a".repeat(64)}x`, "v1.zahl.{}.x", `v2.1800000000000.${consentClaimsText(ANSPRUECHE)}.${MAC("x")}`]) {
      expect(liesConsent(kaputt), String(kaputt)).toBeNull();
    }
    // Über der Ereignisgrenze (K5) ist kein Token.
    expect(liesConsent(`v1.1.${JSON.stringify({ ...ANSPRUECHE, actor: "x".repeat(5000) })}.${MAC("x")}`)).toBeNull();
  });

  it("nur der kanonische Text zählt: umsortierte Felder oder ein Bezug mit beiden Formen sind keine Freigabe", () => {
    const umsortiert = `{"requestId":${JSON.stringify(ANSPRUECHE.requestId)},"actor":"pixel-9","sourceSessionId":"quelle-1","kind":"message","subject":{"seq":4},"adapter":"claude","model":"opus","blind":true,"contentHash":"${"a".repeat(64)}"}`;
    expect(liesConsent(`v1.1800000000000.${umsortiert}.${MAC(`v1.1800000000000.${umsortiert}`)}`)).toBeNull();
    for (const falsch of [
      { ...ANSPRUECHE, subject: { seq: 4, baseRef: "main", headSha: "r1" } },
      { ...ANSPRUECHE, kind: "diff" },
      { ...ANSPRUECHE, blind: "true" },
      { ...ANSPRUECHE, model: 7 },
      { ...ANSPRUECHE, subject: { seq: -1 } },
      { ...ANSPRUECHE, subject: { baseRef: "", headSha: "r1" } },
    ]) {
      const text = JSON.stringify(falsch);
      expect(liesConsent(`v1.1800000000000.${text}.${MAC(`v1.1800000000000.${text}`)}`), text).toBeNull();
    }
  });
});

describe("warum eine Freigabe nicht mehr trägt (ADR-0155 §3: null Aufrufe)", () => {
  const aktuell = (patch: Partial<SecondOpinionClaims> = {}) => ({ ...ANSPRUECHE, ...patch });

  it("trägt: gleiche Ansprüche innerhalb von zehn Minuten — der Inhalts-Hash entscheidet der Entwurf", () => {
    expect(consentStaleReason(ANSPRUECHE, jetzt + 60_000, aktuell({ contentHash: "b".repeat(64) }), jetzt)).toBeNull();
    expect(consentStaleReason(ANSPRUECHE, jetzt, aktuell(), jetzt)).toBeNull();
  });

  it("benennt den Grund je Abweichung", () => {
    expect(consentStaleReason(ANSPRUECHE, jetzt, aktuell(), jetzt + 1)).toBe("expired");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ requestId: "00000000-0000-4000-8000-000000000000" }), jetzt)).toBe("request_mismatch");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ sourceSessionId: "andere" }), jetzt)).toBe("request_mismatch");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ actor: "tablet" }), jetzt)).toBe("actor_mismatch");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ adapter: "acp" }), jetzt)).toBe("target_changed");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ model: "sonnet" }), jetzt)).toBe("target_changed");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ model: null }), jetzt)).toBe("target_changed");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ subject: { seq: 6 } }), jetzt)).toBe("revision_changed");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ kind: "diff", subject: { baseRef: "main", headSha: "r1" } }), jetzt)).toBe("revision_changed");
    expect(consentStaleReason(ANSPRUECHE, jetzt + 1, aktuell({ blind: false }), jetzt)).toBe("content_changed");
  });
});

describe("HMAC-Freigabe der Zweitmeinung (Infrastruktur, Schlüssel je Hub-Lauf)", () => {
  it("signiert den Rumpf; dieselbe Freigabe ergibt dieselben Ansprüche zurück", () => {
    const freigabe = createHmacConsent(schluessel);
    const token = freigabe.sign(ANSPRUECHE, jetzt + 600_000);
    expect(token).toBe(`${consentRumpf(jetzt + 600_000, ANSPRUECHE)}.${MAC(consentRumpf(jetzt + 600_000, ANSPRUECHE))}`);
    expect(freigabe.verify(token)).toEqual({ claims: ANSPRUECHE, expiresAtMs: jetzt + 600_000 });
    expect(freigabe.verify(freigabe.sign(ANSPRUECHE, jetzt + 600_000))).toEqual({ claims: ANSPRUECHE, expiresAtMs: jetzt + 600_000 });
  });

  it("ein anderer Hub-Lauf, ein geänderter Anspruch oder Ablauf: null — nicht unterscheidbar von gefälscht", () => {
    const freigabe = createHmacConsent(schluessel);
    const token = freigabe.sign(ANSPRUECHE, jetzt + 600_000);
    expect(createHmacConsent(Buffer.alloc(32, 8)).verify(token)).toBeNull();
    expect(freigabe.verify(token.replace('"adapter":"claude"', '"adapter":"acp"'))).toBeNull();
    expect(freigabe.verify(token.replace(`v1.${jetzt + 600_000}.`, `v1.${jetzt + 600_001}.`))).toBeNull();
    expect(freigabe.verify(token.replace(/.$/, (c) => (c === "0" ? "1" : "0")))).toBeNull();
    // Umgekehrt gilt nur der Standard: HMAC-SHA256 über den Rumpf, von außen gerechnet, wird akzeptiert.
    expect(freigabe.verify(`${consentRumpf(jetzt + 600_000, ANSPRUECHE)}.${MAC(consentRumpf(jetzt + 600_000, ANSPRUECHE))}`)).toEqual({ claims: ANSPRUECHE, expiresAtMs: jetzt + 600_000 });
    for (const kaputt of ["", "kein-token", token.toUpperCase(), `${token}.x`]) expect(freigabe.verify(kaputt)).toBeNull();
  });

  it("ein zu kurzer Schlüssel wird abgelehnt, nicht still akzeptiert; sha256 ist der Standard", () => {
    expect(() => createHmacConsent(Buffer.alloc(16))).toThrow(/mindestens 32 Bytes/);
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("ä😀")).toMatch(/^[0-9a-f]{64}$/);
  });
});
