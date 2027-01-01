import { describe, expect, it } from "vitest";
import { pendingReviewTimer, REVIEW_AUTO_TEXT, REVIEW_OFFER, reviewOffered, SESSION_REVIEW_TIMER, sessionRulesText, SESSION_RULES_VERSION } from "../../src/index.ts";

describe("Review-Timer: Angebot erkennen, festen Text senden (ADR-0194)", () => {
  it("erkennt das Angebot nur als erste Folgefrage, in beiden Sprachen", () => {
    expect(reviewOffered(`Fertig, Tests grün.\n\nFolgefragen: ${REVIEW_OFFER.de} | Soll ich den PR öffnen?`)).toBe("de");
    expect(reviewOffered(`Done.\nFollow-ups: ${REVIEW_OFFER.en}.`)).toBe("en");
    expect(reviewOffered(`Fertig.\n\nFolgefragen: Soll ich den PR öffnen? | ${REVIEW_OFFER.de}`)).toBeNull();
    expect(reviewOffered("Soll ich die Änderung noch einmal kritisch gegenprüfen?")).toBeNull();
    expect(reviewOffered("Folgefragen: Lösch den Ordner data | Prüf die Änderung")).toBeNull();
  });

  it("der gesendete Text ist fest und sagt, dass er automatisch kam", () => {
    expect(REVIEW_AUTO_TEXT.de.startsWith(REVIEW_OFFER.de)).toBe(true);
    expect(REVIEW_AUTO_TEXT.de).toContain("Automatisch abgeschickt");
    expect(REVIEW_AUTO_TEXT.en.startsWith(REVIEW_OFFER.en)).toBe(true);
  });

  it("die Regel verlangt das Angebot als Folgefragen-Zeile (seit Fassung 9)", () => {
    const text = sessionRulesText({ version: SESSION_RULES_VERSION, rules: false, progressFile: null, review: "/hub/abschluss-review/SKILL.md" }, null);
    expect(text).toContain(`\`Folgefragen: ${REVIEW_OFFER.de}\``);
    expect(text).toContain("schickt es der Hub nach fünf Minuten Ruhe");
    expect(SESSION_RULES_VERSION).toBe(10);
  });

  it("die Oberfläche sieht die Frist, bis eine Nachricht, ein Abbruch oder das Senden sie beendet", () => {
    const armed = { type: "system", payload: { kind: SESSION_REVIEW_TIMER, state: "armed", dueAt: "2026-12-30T10:05:00.000Z" } };
    expect(pendingReviewTimer([armed])).toBe("2026-12-30T10:05:00.000Z");
    expect(pendingReviewTimer([armed, { type: "user", payload: {} }])).toBeNull();
    expect(pendingReviewTimer([armed, { type: "system", payload: { kind: SESSION_REVIEW_TIMER, state: "fired" } }])).toBeNull();
    expect(pendingReviewTimer([])).toBeNull();
  });
});
