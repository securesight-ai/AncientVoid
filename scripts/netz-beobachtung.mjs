#!/usr/bin/env node
/**
 * EPIC-P110 T110.19: prüft am Morgen, ob der Nachtdurchlauf stattfand — das Ziel der Automation
 * „Netz: Nachtlauf beobachten“. Liest die Hub-Datenbank nur und hängt je Aufruf eine Zeile an den Bericht.
 * Ende 0 = gute Nacht, 1 = Befund (die Automation steht dann unter „Braucht dich“).
 *
 *   node scripts/netz-beobachtung.mjs <hub.db> <host> <bericht.jsonl>
 *
 * Ob ein Fund ein Fehlalarm war, entscheidet ein Mensch im Reiter „Träume“.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const zwei = (n) => String(n).padStart(2, "0");
/** Kalendertag in Ortszeit — so führt der Traumlauf sein Datum. */
const tag = (d) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
const NACHT_ALTER_MS = 36 * 3_600_000;

export function beobachte(db, host, jetzt, vorher) {
  const datum = tag(jetzt);
  const gestern = tag(new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() - 1));
  const lauf = db.prepare("SELECT befunde FROM netz_traum_lauf WHERE datum = ?").get(datum);
  const nacht = db.prepare("SELECT ts FROM netz_abzug WHERE host = ? AND modus = 'nacht'").get(host);
  const aktionen = db.prepare("SELECT zustand, COUNT(*) AS n FROM netz_traum_aktion WHERE datum >= ? GROUP BY zustand").all(gestern);
  const zahl = (zustand) => Number(aktionen.find((a) => a.zustand === zustand)?.n ?? 0);
  const gruende = [];
  if (!lauf) gruende.push("kein Traumlauf heute");
  if (!nacht || jetzt.getTime() - Number(nacht.ts) > NACHT_ALTER_MS) gruende.push("nächtliche Reihe des Hosts fehlt oder ist alt");
  if (zahl("gescheitert") > 0) gruende.push(`${zahl("gescheitert")} Fix(es) gescheitert`);
  const ok = gruende.length === 0;
  // Ein zweiter Aufruf am selben Tag zählt die Nacht nicht doppelt.
  const letzte = vorher.findLast((z) => z.datum !== datum);
  return {
    datum,
    ok,
    befunde: lauf ? Number(lauf.befunde) : null,
    offen: zahl("offen"),
    inFolge: ok ? (letzte?.ok && letzte.datum === gestern ? letzte.inFolge + 1 : 1) : 0,
    gruende,
  };
}

function main([dbPfad, host, bericht]) {
  if (!dbPfad || !host || !bericht) {
    console.error("Nutzung: node scripts/netz-beobachtung.mjs <hub.db> <host> <bericht.jsonl>");
    return 2;
  }
  const vorher = existsSync(bericht) ? readFileSync(bericht, "utf8").split("\n").filter(Boolean).map((z) => JSON.parse(z)) : [];
  const db = new DatabaseSync(dbPfad, { readOnly: true });
  try {
    const zeile = beobachte(db, host, new Date(), vorher);
    appendFileSync(bericht, `${JSON.stringify(zeile)}\n`, { mode: 0o600 });
    console.log(JSON.stringify(zeile));
    return zeile.ok ? 0 : 1;
  } finally {
    db.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = main(process.argv.slice(2));
