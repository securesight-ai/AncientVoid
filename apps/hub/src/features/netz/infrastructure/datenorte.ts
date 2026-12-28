/**
 * EPIC-P110 T110.6 (ADR-0154 §2): die Soll-Datei `datenorte.yaml` — lesen, kanonisch schreiben und in die
 * Soll-Liste des Berichts überführen. Das Build-Skript (`scripts/netz-datenorte-build.ts`) nimmt dieselben
 * Funktionen: was es schreibt, ist genau die Form, die der Hub liest.
 */
import { readFileSync } from "node:fs";
import { dump, load } from "js-yaml";
import { NetzDatenorte } from "@ancientvoid/contracts";
import type { NetzSoll } from "../application/ports.ts";

/** Die Fassung im Repo, neben diesem Modul — unverändert bis zum nächsten Build aus dem Vault-SSOT. */
export function packagedDatenorte(): NetzDatenorte {
  return liesDatenorte(readFileSync(new URL("./datenorte.yaml", import.meta.url), "utf8"));
}

/** Die Soll-Datei aus Text; eine falsche Form bricht beim Lesen laut, mit Pfad und Grund. */
export function liesDatenorte(text: string): NetzDatenorte {
  const gelesen = NetzDatenorte.safeParse(load(text));
  if (gelesen.success) return gelesen.data;
  throw new Error(`datenorte.yaml: ${gelesen.error.issues.map((issue) => `${issue.path.join(".") || "Datei"}: ${issue.message}`).join("; ")}`);
}

/** Die Reihenfolge der Hosts bleibt, wie sie die Datei nennt — sie ist die Reihenfolge des Berichts. */
const vergleiche = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Listen nach Host und Kennung, Felder in der Folge des Vertrags: nur so entsteht die Datei im Repo. */
export function kanonischeDatenorte(datei: NetzDatenorte): NetzDatenorte {
  const nach = <T>(liste: readonly T[], host: (ein: T) => string, schluessel: (ein: T) => string): T[] =>
    [...liste].sort((a, b) => vergleiche(host(a), host(b)) || vergleiche(schluessel(a), schluessel(b)));
  return {
    stand: datei.stand,
    quelle: datei.quelle,
    hosts: datei.hosts.map((h) => ({ id: h.id, label: h.label, ...(h.warumd === undefined ? {} : { warumd: h.warumd }) })),
    services: nach(datei.services, (s) => s.host, (s) => s.name).map((s) => ({
      host: s.host,
      name: s.name,
      beschreibung: s.beschreibung,
      ...(s.daten === undefined ? {} : { daten: s.daten }),
      pruefung: { ...s.pruefung },
    })),
    backups: nach(datei.backups, (b) => b.host, (b) => b.id).map((b) => ({ id: b.id, host: b.host, taktSec: b.taktSec, pfad: b.pfad, verifizierung: b.verifizierung })),
    dataStores: nach(datei.dataStores, (d) => d.host, (d) => d.id).map((d) => ({
      id: d.id,
      host: d.host,
      klasse: d.klasse,
      pfad: d.pfad,
      zugriff: d.zugriff,
      ...(d.backup === undefined ? {} : { backup: d.backup }),
      ...(d.geraet === undefined ? {} : { geraet: d.geraet }),
    })),
  };
}

/** Die Soll-Datei als Text in kanonischer Form — mit Kopf, der sagt, woher sie kommt und dass sie von Hand bleibt. */
export function schreibeDatenorte(datei: NetzDatenorte): string {
  const kopf = [
    "# EPIC-P110 T110.6 (ADR-0154 §2): die Soll-Datei — was im Netz sein soll, als Daten.",
    "#",
    "# Diese Datei ändert niemand von Hand. Sie entsteht aus der maschinenlesbaren Beilage des Vault-SSOT:",
    "#   node scripts/netz-datenorte-build.ts --ssot <Vault>/20_systems/network/SSOT-Netz.md",
    "# Die Beilage ist dort der einzige Block mit der Sprache `datenorte`; `--check` vergleicht, ohne zu schreiben.",
    "",
  ].join("\n");
  // Eine Zeile je Feld (`lineWidth: -1`): ein Diff zeigt genau die geänderte Angabe.
  return `${kopf}${dump(kanonischeDatenorte(datei), { lineWidth: -1, noRefs: true })}`;
}

/** Die maschinenlesbare Beilage im Vault-SSOT: ihr einziger Block mit der Sprache `datenorte`. */
export function beilage(markdown: string): string {
  const bloecke = [...markdown.matchAll(/```datenorte[ \t]*\r?\n([\s\S]*?)```/g)];
  if (bloecke.length !== 1) throw new Error(`die Beilage braucht genau einen \`\`\`datenorte-Block — gefunden: ${bloecke.length}`);
  return bloecke[0]![1]!;
}

/** Die Soll-Liste des Zustandsberichts: Hosts, Backups mit Takt und Soll-Dienste — der Rest bleibt den Datenorten. */
export function sollAusDatenorte(datei: NetzDatenorte): NetzSoll {
  return {
    stand: datei.stand,
    hosts: datei.hosts.map((h) => ({ id: h.id, label: h.label, ...(h.warumd ? { warumd: h.warumd } : {}) })),
    backups: datei.backups.map((b) => ({ id: b.id, host: b.host, taktSec: b.taktSec })),
    dienste: datei.services.map((s) => ({ host: s.host, name: s.name, beschreibung: s.beschreibung, pruefung: { ...s.pruefung } })),
  };
}

/** Die Soll-Liste aus der Fassung im Repo. */
export function packagedSoll(): NetzSoll {
  return sollAusDatenorte(packagedDatenorte());
}
