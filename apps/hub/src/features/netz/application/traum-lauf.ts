/**
 * EPIC-P110 T110.11–T110.13: der tägliche Traumlauf. Er legt für jedes Vorhaben außerhalb der Allowlist eine
 * Freigabe an und führt selbst höchstens die Allowlist aus. Jeder Lauf hat seine eigene Kennung
 * `traum-<Datum>`, unter der seine Freigaben stehen; was lief, steht im Protokoll.
 */
import type { PaketCheckUpdate, PaketCheck, NetzTraeumeReport } from "@ancientvoid/contracts";
import { berichtNotiz, freigabeKlasse, freigabePlan, laufFaellig, traumVorhaben, type TraumFix, type TraumVorhaben } from "../domain/traum-fix.ts";
import type { NetzAbzugPort } from "./ports.ts";
import type { NetzTraumReader } from "./traum.ts";

/** So lange wartet eine Freigabe: danach gilt ebenfalls die Ruhefrist. */
const FRIST_MS = 86_400_000;
/** Höchstens so viele neue Freigaben je Lauf — der Rest steht im Bericht und kommt in späteren Läufen. */
const MAX_FREIGABEN = 10;
/** Nach einem Nein oder Ablauf fragt der Traumlauf eine Woche nicht wieder dasselbe. */
const RUHE_MS = 7 * 86_400_000;
const PRUEF_TAKT_MS = 15 * 60_000;

type TraumZustand = "offen" | "laeuft" | "erledigt" | "gescheitert";

export interface TraumAktion {
  readonly id: string;
  readonly datum: string;
  readonly ts: number;
  readonly art: TraumFix["art"];
  readonly ziel: string;
  /** `allowlist` oder `freigabe`. */
  readonly ausloeser: "allowlist" | "freigabe";
  readonly zustand: TraumZustand;
  readonly ausgabe: string;
}

export interface TraumStore {
  letztesDatum(): string | null;
  laufEintragen(datum: string, ts: number, befunde: number): void;
  laeufe(grenze: number): readonly { datum: string; ts: number; befunde: number }[];
  /** Legt eine Aktion an oder schreibt ihren Zustand fort. */
  aktion(eintrag: TraumAktion): void;
  findeAktion(id: string): TraumAktion | null;
  /** Die jüngste Aktion zu diesem Vorhaben. */
  letzte(art: TraumFix["art"], ziel: string): TraumAktion | null;
  aktionen(grenze: number): readonly TraumAktion[];
}

/** Die Freigabe-Warteschlange des Hubs hinter einem schmalen Port; die Composition bindet sie. */
export interface TraumFreigaben {
  anlegen(sessionId: string, klasse: "write" | "destructive", plan: string, fristMs: number, fix: TraumFix): string;
  status(id: string): string | null;
  /** Nimmt die freigegebene Operation genau einmal an: ihr Fix, oder null, wenn sie nicht (mehr) wartet. */
  uebernehmen(id: string): TraumFix | null;
  abschliessen(id: string, gelungen: boolean, ergebnis: string): void;
}

export interface TraumAusfuehrer {
  /** Führt den Fix aus; wirft nicht. */
  ausfuehren(fix: TraumFix): Promise<{ ok: boolean; ausgabe: string }>;
}

export interface TraumLaufDeps {
  pakete?: { modelle(): Promise<string[]>; tick(now: Date): Promise<void>; read(): PaketCheck; save(update: PaketCheckUpdate): Promise<PaketCheck> } | undefined;
  hostId: string;
  sollUnits: ReadonlySet<string>;
  reader: NetzTraumReader;
  abzug: NetzAbzugPort;
  store: TraumStore;
  freigaben: TraumFreigaben;
  ausfuehrer: TraumAusfuehrer;
  /** null = kein Ordner eingestellt; der Lauf steht nur im Hub. */
  notiz: ((datum: string, text: string) => Promise<void>) | null;
  /** Aus: Auch die Allowlist läuft nicht selbsttätig, sie steht nur im Bericht. */
  autofix: boolean;
  stunde: number;
  alarme(host: string): Parameters<typeof traumVorhaben>[0]["alarme"];
  now(): Date;
  logger: { warn(message: string, fields?: Record<string, unknown>): void };
}

export interface TraumLauf {
  start(): void;
  stop(): void;
  /** Führt den Lauf aus, wenn er fällig ist. Wirft nicht. */
  tick(): Promise<void>;
  /** Die Entscheidung „ja“ zu einer Freigabe: führt den Fix einmal aus, im Hintergrund. */
  freigegeben(id: string): { ok: boolean; detail?: string };
  /** Wartet auf laufende Fixes (Tests, geordnetes Ende). */
  abwarten(): Promise<void>;
  traeume(): NetzTraeumeReport;
}

export function createTraumLauf(deps: TraumLaufDeps): TraumLauf {
  let timer: ReturnType<typeof setInterval> | null = null;
  let laeuft = false;
  const offene = new Set<Promise<void>>();
  const meldung = (error: unknown): string => (error instanceof Error ? error.message : String(error)).slice(0, 200);

  async function ausfuehren(eintrag: TraumAktion, fix: TraumFix): Promise<boolean> {
    deps.store.aktion({ ...eintrag, zustand: "laeuft" });
    const { ok, ausgabe } = await deps.ausfuehrer.ausfuehren(fix);
    deps.store.aktion({ ...eintrag, zustand: ok ? "erledigt" : "gescheitert", ausgabe: ausgabe.slice(0, 8000) });
    return ok;
  }

  /** Schon gefragt und unbeantwortet, gerade am Laufen oder vor Kurzem abgelehnt: nicht noch einmal. */
  function ruht(v: TraumVorhaben, jetztMs: number): boolean {
    const alt = deps.store.letzte(v.fix.art, v.ziel);
    if (!alt) return false;
    if (alt.zustand === "laeuft") return true;
    if (alt.ausloeser !== "freigabe" || alt.zustand !== "offen") return false;
    const status = deps.freigaben.status(alt.id);
    return status === "pending" || ((status === "rejected" || status === "timed_out") && jetztMs - alt.ts < RUHE_MS);
  }

  async function lauf(datum: string): Promise<void> {
    const jetztMs = deps.now().getTime();
    const bericht = deps.reader.report();
    const sicht = deps.abzug.host(deps.hostId);
    const vorhaben = traumVorhaben({
      host: deps.hostId,
      alarme: deps.alarme(deps.hostId),
      dienste: sicht.fehler === null ? sicht.dienste.filter((d) => d.status === "failed" && deps.sollUnits.has(d.id)) : [],
      nacht: deps.abzug.nacht(deps.hostId),
    });
    let freigaben = 0;
    let ausgefuehrt = 0;
    for (const v of vorhaben) {
      if (ruht(v, jetztMs)) continue;
      const basis = { datum, ts: jetztMs, art: v.fix.art, ziel: v.ziel, ausgabe: "" };
      if (v.auto) {
        if (!deps.autofix) continue;
        await ausfuehren({ ...basis, id: `${datum}:${v.fix.art}:${v.ziel}`, ausloeser: "allowlist", zustand: "offen" }, v.fix);
        ausgefuehrt++;
      } else if (freigaben < MAX_FREIGABEN) {
        const id = deps.freigaben.anlegen(`traum-${datum}`, freigabeKlasse(v.fix), freigabePlan(v.fix, deps.hostId), FRIST_MS, v.fix);
        deps.store.aktion({ ...basis, id, ausloeser: "freigabe", zustand: "offen" });
        freigaben++;
      }
    }
    deps.store.laufEintragen(datum, jetztMs, bericht.befunde.length);
    await deps.notiz?.(datum, berichtNotiz(datum, bericht.befunde, freigaben, ausgefuehrt, bericht.ohneNachtlauf));
  }

  async function tick(): Promise<void> {
    if (laeuft) return;

    laeuft = true;
    try {
      const datum = laufFaellig(deps.now(), deps.stunde, deps.store.letztesDatum());
      if (datum) await lauf(datum);
    } catch (error) {
      deps.logger.warn("netz dream run failed", { error: meldung(error) });
    }
    try {
      await deps.pakete?.tick(deps.now());
    } catch (error) {
      deps.logger.warn("Paketprüfung fehlgeschlagen", { error: meldung(error) });
    } finally {
      laeuft = false;
    }
  }

  return {
    start() {
      // Nicht sofort: nach einem Start steht der erste Abzug noch aus.
      timer ??= setInterval(() => void tick(), PRUEF_TAKT_MS);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    tick,
    freigegeben(id) {
      const eintrag = deps.store.findeAktion(id);
      const fix = eintrag ? deps.freigaben.uebernehmen(id) : null;
      if (!eintrag || !fix) return { ok: false, detail: "kein wartender Fix zu dieser Freigabe" };
      const laufend = ausfuehren(eintrag, fix)
        .then((ok) => deps.freigaben.abschliessen(id, ok, ok ? "Fix ausgeführt" : "Fix gescheitert, siehe Protokoll"))
        .catch((error) => deps.logger.warn("netz dream fix failed", { id, error: meldung(error) }))
        .finally(() => offene.delete(laufend));
      offene.add(laufend);
      return { ok: true };
    },
    abwarten: async () => void (await Promise.all(offene)),
    traeume: () => ({
      laeufe: deps.store.laeufe(30).map((l) => ({ datum: l.datum, zeit: new Date(l.ts).toISOString(), befunde: l.befunde })),
      aktionen: deps.store.aktionen(100).map((a) => ({
        datum: a.datum,
        zeit: new Date(a.ts).toISOString(),
        art: a.art,
        ziel: a.ziel,
        ausloeser: a.ausloeser,
        // Eine unbeantwortete Freigabe zeigt, was aus ihr wurde (abgelehnt, abgelaufen).
        zustand: a.ausloeser === "freigabe" && a.zustand === "offen" ? (deps.freigaben.status(a.id) ?? "offen") : a.zustand,
        ausgabe: a.ausgabe,
      })),
    }),
  };
}
