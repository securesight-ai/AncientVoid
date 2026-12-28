import { z } from "zod";
import { NetzFehlendeQuellen } from "./netz.ts";

/**
 * EPIC-P110 T110.6 (ADR-0154 §2): die Soll-Datei `datenorte.yaml` — was im Netz sein soll, als Daten. Sie liegt
 * mit Stand im Repo und wird aus der maschinenlesbaren Beilage des Vault-SSOT erzeugt
 * (`scripts/netz-datenorte-build.ts`); von Hand ändert sie niemand, eine Änderung kommt aus dem SSOT.
 */

/** Kennung eines Hosts: klein, Ziffern, Bindestrich — dieselbe Form wie `hostId` und `toHostId`. */
const HOST_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** Schlüssel eines Backups oder Datenorts. */
const SCHLUESSEL = /^[a-z0-9][a-z0-9-]{0,62}$/;
const PFAD = z.string().min(1).max(300);
/** Name einer Unit mit Endung, wie systemd ihn erlaubt: Buchstaben, Ziffern und `:-_.@\` (dazu maskierte). */
const UNIT = /^[A-Za-z0-9:_.@\\-]+\.(?:service|socket|timer|target|path|mount|slice|scope|device|swap|automount)$/;

/** Klasse eines Datenorts: wie schnell ein Verlust weh tut. */
export const NETZ_KLASSEN = ["heiss", "warm", "kalt"] as const;
export type NetzKlasse = (typeof NETZ_KLASSEN)[number];

/** Wie ein Soll-Dienst auf seinem Host erkannt wird (ADR-0173): mindestens eine Angabe. */
export const NetzSollPruefung = z
  .object({
    unit: z.string().regex(UNIT).optional(),
    userUnit: z.string().regex(UNIT).optional(),
    port: z.number().int().min(1).max(65535).optional(),
    container: z.string().min(1).max(120).optional(),
  })
  .refine((p) => Object.values(p).some((angabe) => angabe !== undefined), "ein Soll-Dienst braucht eine Angabe: Unit, Benutzer-Unit, Port oder Container");
export type NetzSollPruefung = z.infer<typeof NetzSollPruefung>;

/** Die Soll-Datei. Listen ohne Eintrag sind ausdrücklich leer — die Datei kennt dann keine Erwartung. */
export const NetzDatenorte = z
  .object({
    /** Tag der Fassung. */
    stand: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    /** Pfad der maschinenlesbaren Beilage im Vault, aus der diese Fassung entstand. */
    quelle: PFAD,
    hosts: z
      .array(
        z.object({
          id: z.string().regex(HOST_ID),
          label: z.string().min(1).max(60),
          /** Pfad der Notiz im Vault, die sagt, warum es diesen Host gibt („Warum“-Link). */
          warumd: PFAD.optional(),
        }),
      )
      .min(1)
      .max(64),
    services: z
      .array(
        z.object({
          host: z.string().regex(HOST_ID),
          name: z.string().min(1).max(120),
          /** Was der Dienst tut; fehlt sie, zeigt die Oberfläche nur den Namen. */
          beschreibung: z.string().max(300).default(""),
          /** Wo die Daten des Dienstes liegen. */
          daten: PFAD.optional(),
          pruefung: NetzSollPruefung,
        }),
      )
      .max(512),
    backups: z
      .array(
        z.object({
          id: z.string().regex(SCHLUESSEL),
          host: z.string().regex(HOST_ID),
          /** Takt in Sekunden; der letzte Erfolg gilt als zu alt nach dem Zweifachen. */
          taktSec: z.number().int().positive(),
          pfad: PFAD,
          /** Wie ein Restore geprüft wird. */
          verifizierung: z.string().max(120).default(""),
        }),
      )
      .max(256),
    dataStores: z
      .array(
        z.object({
          id: z.string().regex(SCHLUESSEL),
          host: z.string().regex(HOST_ID),
          klasse: z.enum(NETZ_KLASSEN),
          pfad: PFAD,
          /** Zugriffsweg: womit oder womit man dort hinkommt. */
          zugriff: z.string().min(1).max(200),
          /** Kennung des Backups, das diesen Ort sichert. */
          backup: z.string().regex(SCHLUESSEL).optional(),
          geraet: z.string().max(120).optional(),
        }),
      )
      .max(256),
  })
  .superRefine((datei, ctx) => {
    // Jede Angabe nennt einen Host der Liste, jedes Backup einen Datenort sichert ein bekanntes Backup, jede Kennung einmal.
    const bekannte = new Set(datei.hosts.map((h) => h.id));
    const meldung = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const hostBekannt = (host: string, path: (string | number)[]) => {
      if (!bekannte.has(host)) meldung(path, `unbekannter Host „${host}“ — die Liste kennt nur ${[...bekannte].join(", ")}`);
    };
    const einmal = (schluessel: string, gesehen: Set<string>, path: (string | number)[], was: string) => {
      if (gesehen.has(schluessel)) meldung(path, `${was} „${schluessel}“ steht zweimal`);
      gesehen.add(schluessel);
    };
    const hosts = new Set<string>();
    datei.hosts.forEach((h, i) => einmal(h.id, hosts, ["hosts", i, "id"], "Host"));
    const backups = new Set<string>();
    datei.backups.forEach((b, i) => {
      hostBekannt(b.host, ["backups", i, "host"]);
      einmal(b.id, backups, ["backups", i, "id"], "Backup");
    });
    datei.services.forEach((s, i) => hostBekannt(s.host, ["services", i, "host"]));
    const orte = new Set<string>();
    datei.dataStores.forEach((d, i) => {
      hostBekannt(d.host, ["dataStores", i, "host"]);
      einmal(d.id, orte, ["dataStores", i, "id"], "Datenort");
      if (d.backup !== undefined && !backups.has(d.backup)) meldung(["dataStores", i, "backup"], `unbekanntes Backup „${d.backup}“`);
    });
  });
export type NetzDatenorte = z.infer<typeof NetzDatenorte>;

/** Was der Ist-Zustand über einen Datenort weiß. */
export const NetzDatenortIst = z.object({
  /** null = der Host hat den Ort nicht gemeldet: kein Stempel unter seiner Kennung. */
  existiert: z.boolean().nullable(),
  bytes: z.number().int().nonnegative().nullable(),
  /** ISO 8601 der letzten Änderung; null = nicht gemeldet. */
  geaendertUm: z.string().nullable(),
  /** Das Backup, das den Ort sichert, mit seinem letzten Erfolg; null = keins genannt oder keins lesbar. */
  backup: z
    .object({
      id: z.string().min(1).max(120),
      pfad: z.string().min(1).max(300),
      taktSec: z.number().int().positive(),
      verifizierung: z.string().max(120),
      lastOk: z.string().nullable(),
    })
    .nullable(),
});
export type NetzDatenortIst = z.infer<typeof NetzDatenortIst>;

/** Ein Datenort der Soll-Datei mit seinem Ist-Zustand. */
export const NetzDatenort = z.object({
  id: z.string().min(1).max(120),
  host: z.string().min(1),
  klasse: z.enum(NETZ_KLASSEN),
  pfad: z.string().min(1).max(300),
  zugriff: z.string().min(1).max(200),
  geraet: z.string().max(120).nullable(),
  /** Pfad der Notiz im Vault, die sagt, warum es den Host gibt. */
  warumd: z.string().min(1).max(300).nullable(),
  ist: NetzDatenortIst,
});
export type NetzDatenort = z.infer<typeof NetzDatenort>;

/**
 * `GET /api/netz/datenorte?klasse=` — Soll × Ist (AC-P110-2). Die Liste steht in dieser eigenen Route; der
 * Zustandsbericht bleibt klein. Menschenfläche wie der Vault: Agenten lesen sie nicht.
 */
export const NetzDatenorteReport = z.object({
  stand: z.string(),
  /** Woher die Fassung kommt; eine Seed ohne Beilage im Vault sagt das hier. */
  quelle: z.string().min(1).max(300),
  /** Die gewählte Klasse; null = alle. */
  klasse: z.enum(NETZ_KLASSEN).nullable(),
  orte: z.array(NetzDatenort).max(256),
  fehlendeQuellen: NetzFehlendeQuellen,
});
export type NetzDatenorteReport = z.infer<typeof NetzDatenorteReport>;
