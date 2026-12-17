import type { SecondOpinionRequest, SecondOpinionSubject } from "@ancientvoid/contracts";

/**
 * EPIC-P117 T117.9 / ADR-0155 §3 „Freigabe“: woran die Freigabe einer Zweitmeinung
 * gebunden ist — rein. Das Token trägt seine Ansprüche als kanonischen JSON-Text und
 * einen MAC darüber (HMAC-SHA256 mit dem Schlüssel des Hub-Laufs — Infrastruktur,
 * `second-opinion-crypto.ts`). Hier stehen der kanonische Text, das Zerlegen eines
 * Tokens und der Grund, warum eine Freigabe beim Versand nicht mehr trägt.
 *
 * Form: `v1.<Ablauf in ms>.<kanonischer JSON-Text>.<MAC als 64 Hex-Zeichen>`. Signiert
 * ist alles vor dem letzten Punkt — der Ablauf steht mit im MAC, sonst ließe sich eine
 * Freigabe verlängern. Nach einem Hub-Neustart passt kein Token mehr: gewollt.
 */

/** Was die Freigabe bindet: die Absicht des Auftrags ohne `createdAt`. */
export type SecondOpinionClaims = Omit<SecondOpinionRequest, "createdAt">;

/**
 * Gründe, warum eine Freigabe beim Versand nicht trägt — jeder ergibt null Aufrufe.
 * `invalid`: gefälscht, verstümmelt oder von einem früheren Hub-Lauf.
 */
export type ConsentStaleReason =
  | "revision_changed"
  | "target_changed"
  | "content_changed"
  | "secret_found"
  | "expired"
  | "actor_mismatch"
  | "request_mismatch"
  | "invalid";

/** Was der Versand nennt und mit der Freigabe vergleicht: die Ansprüche ohne Inhalts-Hash — der kommt vom neu gebauten Entwurf. */
export type SecondOpinionAnfrage = Omit<SecondOpinionClaims, "contentHash">;

/** Der Bezug in fester Ordnung — `seq` vor `{ baseRef, headSha }`, nie die Reihenfolge eines Eingangs. */
export function bezugText(subject: SecondOpinionSubject): string {
  return "seq" in subject ? `{"seq":${subject.seq}}` : `{"baseRef":${JSON.stringify(subject.baseRef)},"headSha":${JSON.stringify(subject.headSha)}}`;
}

/** Kanonischer JSON-Text der neun Ansprüche in fester Reihenfolge. */
export function consentClaimsText(claims: SecondOpinionClaims): string {
  return (
    `{"actor":${JSON.stringify(claims.actor)},"requestId":${JSON.stringify(claims.requestId)}` +
    `,"sourceSessionId":${JSON.stringify(claims.sourceSessionId)},"kind":${JSON.stringify(claims.kind)}` +
    `,"subject":${bezugText(claims.subject)},"adapter":${JSON.stringify(claims.adapter)}` +
    `,"model":${JSON.stringify(claims.model)},"blind":${claims.blind},"contentHash":${JSON.stringify(claims.contentHash)}}`
  );
}

/** Der signierte Rumpf eines Tokens. */
export function consentRumpf(expiresAtMs: number, claims: SecondOpinionClaims): string {
  return `v1.${expiresAtMs}.${consentClaimsText(claims)}`;
}

export interface ConsentGelesen {
  /** Alles vor dem letzten Punkt — darüber läuft der MAC. */
  rumpf: string;
  expiresAtMs: number;
  claims: SecondOpinionClaims;
}

const IST_ART: ReadonlySet<string> = new Set<string>(["message", "diff"]);

function sindAnsprueche(value: unknown): value is SecondOpinionClaims {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Record<string, unknown>;
  const subject = c.subject as Record<string, unknown> | undefined;
  const bezugSeq = typeof subject?.seq === "number" && Number.isInteger(subject.seq) && subject.seq >= 0;
  const bezugDiff = typeof subject?.baseRef === "string" && subject.baseRef !== "" && typeof subject?.headSha === "string" && subject.headSha !== "";
  return (
    typeof c.actor === "string" &&
    typeof c.requestId === "string" &&
    typeof c.sourceSessionId === "string" &&
    typeof c.kind === "string" &&
    IST_ART.has(c.kind) &&
    (bezugSeq !== bezugDiff) &&
    (c.kind === "message") === bezugSeq &&
    typeof c.adapter === "string" &&
    (c.model === null || typeof c.model === "string") &&
    typeof c.blind === "boolean" &&
    typeof c.contentHash === "string"
  );
}

/**
 * Zerlegt ein Token und prüft nur Form und kanonische Schreibweise — der MAC ist
 * Sache der Infrastruktur. Ein Eingang über der Ereignisgrenze (K5) ist keins.
 */
export function liesConsent(token: unknown): ConsentGelesen | null {
  if (typeof token !== "string" || token.length === 0 || token.length > 4096) return null;
  const letzter = token.lastIndexOf(".");
  if (letzter <= 0) return null;
  const rumpf = token.slice(0, letzter);
  const mac = token.slice(letzter + 1);
  if (!/^[0-9a-f]{64}$/.test(mac)) return null;
  const erst = rumpf.indexOf(".");
  if (erst <= 0 || rumpf.slice(0, erst) !== "v1") return null;
  const text = rumpf.slice(erst + 1);
  const ablauf = /^[0-9]{1,15}\./.exec(text)?.[0];
  if (!ablauf) return null;
  let ansprueche: unknown;
  try {
    ansprueche = JSON.parse(text.slice(ablauf.length));
  } catch {
    return null;
  }
  if (!sindAnsprueche(ansprueche)) return null;
  // Nur der kanonische Text ist eine Freigabe des Hubs — umsortierte Felder hat nie einer signiert.
  if (consentClaimsText(ansprueche) !== text.slice(ablauf.length)) return null;
  return { rumpf, expiresAtMs: Number(ablauf.slice(0, -1)), claims: ansprueche };
}

/**
 * Warum die geprüften Ansprüche nicht zu dem passen, was jetzt versendet werden soll.
 * null: alles trägt — dann entscheidet der neu gebaute Entwurf (Scan, Inhalts-Hash).
 */
export function consentStaleReason(claims: SecondOpinionClaims, expiresAtMs: number, aktuell: SecondOpinionAnfrage, nowMs: number): ConsentStaleReason | null {
  if (nowMs > expiresAtMs) return "expired";
  if (claims.requestId !== aktuell.requestId || claims.sourceSessionId !== aktuell.sourceSessionId) return "request_mismatch";
  if (claims.actor !== aktuell.actor) return "actor_mismatch";
  if (claims.adapter !== aktuell.adapter || claims.model !== aktuell.model) return "target_changed";
  // Die Quellrevision ist der Bezug: eine andere Nachricht oder ein anderer Diff-Stand.
  if (claims.kind !== aktuell.kind || bezugText(claims.subject) !== bezugText(aktuell.subject)) return "revision_changed";
  if (claims.blind !== aktuell.blind) return "content_changed";
  return null;
}
