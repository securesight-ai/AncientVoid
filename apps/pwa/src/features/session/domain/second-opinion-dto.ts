/**
 * EPIC-P117 T117.12 / ADR-0155 §3 — die Zweitmeinung in der PWA: Formen des Hubs (Kopie der Verträge,
 * PWA liest nur) und die reinen Regeln der Oberfläche. Was der Hub nicht kennt oder was unlesbar ist,
 * bleibt sichtbar („unbekannt", „Status unklar"), nichts wird gedroppt.
 */

export type SecondOpinionState = "vorbereitet" | "gestartet" | "fertig" | "fehlgeschlagen" | "abgebrochen";

export type SecondOpinionSubject = { seq: number } | { baseRef: string; headSha: string };

/** Die Absicht eines Auftrags, wie sie an der Quelle im Journal steht; null = das Journal trägt sie nicht. */
interface SecondOpinionRequestDto {
  requestId: string;
  sourceSessionId: string;
  kind: "message" | "diff";
  subject: SecondOpinionSubject;
  adapter: string;
  model: string | null;
  blind: boolean;
  contentHash: string;
  actor: string;
  createdAt: string;
}

export interface SecondOpinionLinkDto {
  requestId: string;
  state: SecondOpinionState;
  request: SecondOpinionRequestDto | null;
  targetSessionId: string | null;
  result: { blobRef?: string; seq?: number; bytes: number } | null;
  reason: string | null;
  late: number;
}

export interface SecondOpinionProjectionDto {
  requests: readonly SecondOpinionLinkDto[];
  unknown: number;
  unreadable: number;
}

/** Was der Mensch wählt — derselbe Wunsch für Vorschau und Versand (die Freigabe deckt genau ihn). */
export interface SecondOpinionWunsch {
  requestId: string;
  kind: "message" | "diff";
  subject: SecondOpinionSubject;
  adapter: string;
  model: string | null;
  blind: boolean;
  /** Gewählte Zusatzteile (Epic §3.3.1) — hier: eine Ergänzung in eigenen Worten, unter dem Hash der Freigabe. */
  chosen?: SecondOpinionChosenDto[];
}

interface SecondOpinionChosenDto {
  name: string;
  label: string;
  ref: string;
  text: string;
}

/** Zeitpunkt, Fehler und Zähler des letzten gelesenen Stands einer Quelle. */
export interface SecondOpinionMeta {
  fetchedAt: string | null;
  error: string | null;
  unknown: number;
  unreadable: number;
}

/** Der beobachtbare Stand einer Quelle (Hafen, gehalten in der Infrastruktur): Abos wie ein External Store. */
export interface SecondOpinionStand {
  /** Die Aufträge — gleiche Referenz, solange sie sich nicht ändern (K2). */
  getLinks(): readonly SecondOpinionLinkDto[];
  getMeta(): SecondOpinionMeta;
  subscribe(cb: () => void): () => void;
  /** Neu lesen — nach einem Versand oder Abbruch; ein laufender Auftrag hält sich selbst frisch. */
  refresh(): Promise<void>;
}

export interface SecondOpinionPreviewDto {
  prompt: string;
  bytes: number;
  parts: Array<{ name: string; bytes: number }>;
  missing: Array<{ what: string; ref: string }>;
  consent: string;
  expiresAt: string;
}

export interface SecondOpinionSendDto {
  request: SecondOpinionRequestDto | null;
  state: SecondOpinionState;
  duplicate?: true;
  targetSessionId?: string;
}

const OPEN: ReadonlySet<string> = new Set<SecondOpinionState>(["vorbereitet", "gestartet"]);

/** Ein Auftrag, auf den noch etwas kommt — die Karte hält ihn frisch, der Abbruch ist möglich. */
export function secondOpinionOpen(link: Pick<SecondOpinionLinkDto, "state">): boolean {
  return OPEN.has(link.state);
}

/**
 * Die Aufträge, die eine Nachricht (`seq` bis `endSeq`) zur Auswahl haben — in der Reihenfolge ihres ersten Ereignisses.
 * BUG-0471: gewählt wurde an einem Abschnitt; seitdem steht die ganze Nachricht als eine Zeile, und ihre Karte bleibt an ihr.
 */
export function secondOpinionAtMessage(links: readonly SecondOpinionLinkDto[], seq: number, endSeq?: number): SecondOpinionLinkDto[] {
  return links.filter(
    (link) =>
      link.request?.kind === "message" && "seq" in link.request.subject && link.request.subject.seq >= seq && link.request.subject.seq <= (endSeq ?? seq),
  );
}

/** Die Aufträge, die einen Diff-Stand der Quelle zur Auswahl haben — welcher Stand, steht im Antrag. */
export function secondOpinionAtDiff(links: readonly SecondOpinionLinkDto[]): SecondOpinionLinkDto[] {
  return links.filter((link) => link.request?.kind === "diff");
}

/** Text einer Ablehnung des Hubs — der Grund aus `detail`/`message`, sonst die Meldung; `status` 0, wenn keiner da ist. */
export function secondOpinionRefusal(err: unknown): { status: number; text: string } {
  const e = err as { status?: unknown; message?: unknown; detail?: unknown; code?: unknown } | null;
  const text = typeof e?.detail === "string" && e.detail.trim() ? e.detail : typeof e?.message === "string" ? e.message : String(err);
  return { status: typeof e?.status === "number" ? e.status : 0, text };
}
