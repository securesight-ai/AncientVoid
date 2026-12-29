import { compactionMeldung, type ChatCompactionView, type VerdichtungsMitte } from "@ancientvoid/contracts";

/**
 * Gemessene Verdichtungsläufe — die Grundlage der Schätzung in der Chat-Fläche.
 *
 * Der Hub merkt jeden Lauf, der an ihm vorbeiläuft, und füllt die Werte einmalig aus den
 * vorhandenen Verläufen. Gelesen wird die Mitte der letzten bis zu zehn Läufe je Harness und
 * Modell; ob die Grundlage trägt, entscheidet die Fläche — Zahlen erfindet sie nicht (N2).
 */
interface VerdichtungsStatement {
  run(...args: unknown[]): unknown;
  all(...args: unknown[]): Record<string, unknown>[];
}

/** Der schmale Zugang zur Datenbank, wie die anderen Feature-Stores ihn bekommen. */
export interface VerdichtungsDb {
  prepare(sql: string): VerdichtungsStatement;
}

export interface LaufSitzung {
  id: string;
  adapter: string;
  model: string | null;
}

export interface LaufEreignis {
  ts: string;
  payload: unknown;
}

/** Wo die alten Verläufe liegen — für das einmalige Nachfüllen beim ersten Blick. */
export interface VerdichtungsQuellen {
  sessions(): readonly LaufSitzung[];
  events(sessionId: string): Promise<readonly LaufEreignis[]>;
}

const MIT_ZEHEN = 10;
/** Unter einer Sekunde ist kein Lauf gemessen, sondern dieselbe Meldung zweimal. */
const MIN_DAUER_SEKUNDEN = 1;
/** Nicht endlos zurückblättern: die ältesten Verläufe tragen zu einer Schätzung nichts bei. */
const NACHFULLEN_SITZUNGEN = 300;
/**
 * Obergrenze für einen glaubhaften Lauf. Gemessen (29.12.2026) ist nichts über 67 Minuten
 * erfolgreich geworden; längere Paare sind verwaiste Beginne, die ein Neustart oder ein Abbruch
 * hinterlassen hat — sie würden die Mitte nach oben ziehen und damit die Anzeige falsch machen.
 */
const MAX_DAUER_SEKUNDEN = 2 * 60 * 60;

function mitte(werte: readonly number[]): number {
  const geordnet = [...werte].sort((a, b) => a - b);
  return geordnet[Math.floor((geordnet.length - 1) / 2)] ?? 0;
}

function erfolgreich(payload: unknown): boolean {
  const feld = (payload ?? {}) as { ok?: unknown; success?: unknown };
  return feld.ok !== false && feld.success !== false;
}

function dauer(begin: string, ende: string): number {
  return (Date.parse(ende) - Date.parse(begin)) / 1000;
}

/** Beginn und Ende im Ereignisstom zu Läufen paaren. */
export function verdichtungslaeufe(events: readonly LaufEreignis[]): { startedAt: string; seconds: number; ok: boolean; harness: string }[] {
  const offen: { startedAt: string; harness: string }[] = [];
  const laeufe: { startedAt: string; seconds: number; ok: boolean; harness: string }[] = [];
  for (const event of events) {
    const meldung = compactionMeldung((event.payload as { kind?: unknown } | undefined)?.kind);
    if (meldung === null) continue;
    if (meldung.phase === "start") {
      offen.push({ startedAt: event.ts, harness: meldung.harness });
      continue;
    }
    // Der neueste Beginn gehört zum Ende: ein verwaister Beginn (Abbruch, Neustart) darf nicht
    // mit einem späten Ende zu Stunden aufgebläht werden.
    const beginn = offen.pop();
    if (beginn === undefined) continue;
    const Sekunden = dauer(beginn.startedAt, event.ts);
    if (!Number.isFinite(Sekunden) || Sekunden < MIN_DAUER_SEKUNDEN || Sekunden > MAX_DAUER_SEKUNDEN) continue;
    laeufe.push({ startedAt: beginn.startedAt, seconds: Sekunden, ok: erfolgreich(event.payload), harness: beginn.harness });
  }
  return laeufe;
}

export interface VerdichtungsLaeufe {
  /** Für jedes gespeicherte Ereignis einer Sitzung — der Hub ruft es beim Anhängen auf. */
  notiz(sitzung: LaufSitzung, events: readonly LaufEreignis[]): void;
  /** Die Aggregat-Antwort für die Fläche; füllt beim ersten Blick die alten Verläufe nach. */
  ansicht(): Promise<ChatCompactionView>;
}

export function createVerdichtungsLaeufe(db: VerdichtungsDb, quellen: VerdichtungsQuellen): VerdichtungsLaeufe {
  // Ein Lauf, der gerade läuft, ist nur bis zu seinem Ende gemerkt; ein Neustart verwirft ihn.
  const offen = new Map<string, { startedAt: string; harness: string }>();
  let gefuellt = false;

  function speichern(sitzung: LaufSitzung, lauf: { startedAt: string; seconds: number; ok: boolean; harness: string }): void {
    db.prepare(
      "INSERT OR IGNORE INTO compaction_runs (session_id, started_at, harness, adapter, model, seconds, ok, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(sitzung.id, lauf.startedAt, lauf.harness, sitzung.adapter, sitzung.model ?? "", lauf.seconds, lauf.ok ? 1 : 0, new Date().toISOString());
  }

  async function nachfuellen(): Promise<void> {
    if (gefuellt) return;
    gefuellt = true;
    for (const sitzung of quellen.sessions().slice(0, NACHFULLEN_SITZUNGEN)) {
      const events = await quellen.events(sitzung.id).catch(() => [] as readonly LaufEreignis[]);
      for (const lauf of verdichtungslaeufe(events)) speichern(sitzung, lauf);
    }
  }

  return {
    notiz(sitzung, events) {
      for (const event of events) {
        const meldung = compactionMeldung((event.payload as { kind?: unknown } | undefined)?.kind);
        if (meldung === null) continue;
        if (meldung.phase === "start") {
          offen.set(sitzung.id, { startedAt: event.ts, harness: meldung.harness });
          continue;
        }
        const beginn = offen.get(sitzung.id);
        offen.delete(sitzung.id);
        if (beginn === undefined) continue;
        const Sekunden = dauer(beginn.startedAt, event.ts);
        if (!Number.isFinite(Sekunden) || Sekunden < MIN_DAUER_SEKUNDEN || Sekunden > MAX_DAUER_SEKUNDEN) continue;
        speichern(sitzung, { startedAt: beginn.startedAt, seconds: Sekunden, ok: erfolgreich(event.payload), harness: beginn.harness });
      }
    },

    async ansicht() {
      await nachfuellen();
      const zeilen = db.prepare("SELECT adapter, model, seconds FROM compaction_runs ORDER BY started_at DESC LIMIT 2000").all();
      const gruppen = new Map<string, { adapter: string; model: string; werte: number[] }>();
      for (const zeile of zeilen) {
        const adapter = String(zeile.adapter ?? "");
        const model = String(zeile.model ?? "");
        const gruppe = gruppen.get(`${adapter} ${model}`) ?? { adapter, model, werte: [] };
        if (gruppe.werte.length < MIT_ZEHEN) gruppe.werte.push(Number(zeile.seconds));
        gruppen.set(`${adapter} ${model}`, gruppe);
      }
      const grundlagen: VerdichtungsMitte[] = [...gruppen.values()].map((gruppe) => ({
        adapter: gruppe.adapter,
        model: gruppe.model,
        medianSeconds: Math.round(mitte(gruppe.werte)),
        laufen: gruppe.werte.length,
      }));
      return { gesamt: grundlagen.reduce((sum, m) => sum + m.laufen, 0), grundlagen };
    },
  };
}
