/** EPIC-P110 T110.11/T110.12: Läufe und Protokoll des Traumzyklus in der Hub-Datenbank. */
import type { TraumAktion, TraumStore } from "../application/traum-lauf.ts";
import type { NetzDb } from "./sqlite-netz-store.ts";

const SPALTEN = "id, datum, ts, art, ziel, ausloeser, zustand, ausgabe";

export function createSqliteTraumStore(db: NetzDb): TraumStore {
  const letzterLauf = db.prepare("SELECT datum FROM netz_traum_lauf ORDER BY datum DESC LIMIT 1");
  const laufSchreiben = db.prepare("INSERT OR REPLACE INTO netz_traum_lauf (datum, ts, befunde) VALUES (?, ?, ?)");
  const laeufeLesen = db.prepare("SELECT datum, ts, befunde FROM netz_traum_lauf ORDER BY datum DESC LIMIT ?");
  const aktionSchreiben = db.prepare(`INSERT OR REPLACE INTO netz_traum_aktion (${SPALTEN}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const aktionLesen = db.prepare(`SELECT ${SPALTEN} FROM netz_traum_aktion WHERE id = ?`);
  const letzteLesen = db.prepare(`SELECT ${SPALTEN} FROM netz_traum_aktion WHERE art = ? AND ziel = ? ORDER BY ts DESC LIMIT 1`);
  const aktionenLesen = db.prepare(`SELECT ${SPALTEN} FROM netz_traum_aktion ORDER BY ts DESC, id LIMIT ?`);
  return {
    letztesDatum: () => (letzterLauf.get() as { datum: string } | undefined)?.datum ?? null,
    laufEintragen: (datum, ts, befunde) => void laufSchreiben.run(datum, ts, befunde),
    laeufe: (grenze) => laeufeLesen.all(grenze) as { datum: string; ts: number; befunde: number }[],
    aktion: (a) => void aktionSchreiben.run(a.id, a.datum, a.ts, a.art, a.ziel, a.ausloeser, a.zustand, a.ausgabe),
    findeAktion: (id) => (aktionLesen.get(id) as TraumAktion | undefined) ?? null,
    letzte: (art, ziel) => (letzteLesen.get(art, ziel) as TraumAktion | undefined) ?? null,
    aktionen: (grenze) => aktionenLesen.all(grenze) as TraumAktion[],
  };
}
