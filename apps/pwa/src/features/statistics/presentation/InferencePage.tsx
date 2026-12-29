import { t } from "../../../shared/i18n/index.ts";
import { Card, Chip, EmptyState } from "../../../shared/ui/index.ts";
import { useInference } from "../application/use-inference.ts";
import { alter, anteil, dauer, tempo, zahl } from "../domain/inference-format.ts";
import { EngineCard, HistoryCard, LiveCard, TotalsCard } from "./inference-cards.tsx";
import { Hero } from "./inference-parts.tsx";
import { CacheCard, HardwareCard, HinweiseCard } from "./inference-resources.tsx";
import { PerfCard, ProtocolCard } from "./inference-tables.tsx";
import { ModellFrage } from "./ModellFrage.tsx";
import { tStatistics, tStatisticsDynamic } from "../i18n.ts";
import type { InferencePoolFeld } from "@ancientvoid/contracts";

/**
 * EPIC-P79 T79.4 (ADR-0125): Token-Tempo der Inferenz-Engines.
 *
 * Grundregeln, die diese Seite durchziehen: `null` ist „—“, nie 0 (ADR-0023);
 * Verteilungen zeigen nur Engines, die Einzel-Requests melden (sonst steht der
 * Grund da, nicht eine erfundene Kurve); ganze Blöcke verschwinden, wenn die
 * Quelle nichts meldet; eine fehlgeschlagene Probe bleibt als Fehler sichtbar
 * (K9), und bei ausbleibendem Poll stehen die letzten Werte weiter (K10).
 *
 * EPIC-P131 T131.8 (ADR-0184 Regel 3): Die Modelle des Evo kommen als eigene Quellen mit dem Feld
 * `pool` (Zustand, Grund, Speicher). Die Seite liest nur dieses Feld und die `features` — nie die
 * Engine-Art. Nicht geladen heißt „verfügbar, nicht geladen“ mit Planwert, nicht Helden voller „—“.
 */

const FENSTER = [
  { h: 0.25, key: "15m" },
  { h: 1, key: "1h" },
  { h: 6, key: "6h" },
  { h: 24, key: "24h" },
  { h: 72, key: "72h" },
] as const;

/** Zustände aus dem Vertrag (P118 §3.1) → Textschlüssel. */
type Textschluessel = `statistics.${string}`;
const ZUSTAND_KEY = {
  verfügbar: "statistics.pool.verfuegbar",
  lädt: "statistics.pool.laedt",
  aktiv: "statistics.pool.aktiv",
  wartet: "statistics.pool.wartet",
  gesperrt: "statistics.pool.gesperrt",
} as const satisfies Record<InferencePoolFeld["zustand"], Textschluessel>;
const GRUND_KEY = {
  ram_budget: "statistics.pool.grund.ram_budget",
  speicherdruck: "statistics.pool.grund.speicherdruck",
  start_fehlgeschlagen: "statistics.pool.grund.start_fehlgeschlagen",
  abgestuerzt: "statistics.pool.grund.abgestuerzt",
  unbekannt: "statistics.pool.grund.unbekannt",
} as const satisfies Record<NonNullable<InferencePoolFeld["grund"]>, Textschluessel>;
const zustandText = (pool: InferencePoolFeld): string => tStatisticsDynamic(ZUSTAND_KEY[pool.zustand] ?? "statistics.pool.aktiv");
/** Ein Zeichen je Zustand — am Chip sichtbar, ohne den Namen zu verlängern. */
const zustandZeichen = (pool: InferencePoolFeld | undefined): string =>
  pool?.zustand === "lädt" ? " ⟳" : pool?.zustand === "wartet" ? " …" : pool?.zustand === "gesperrt" ? " ⛔" : "";

const uhr = (iso: string): string => iso.slice(11, 19);

function PoolZustand({ pool }: { pool: InferencePoolFeld }) {
  const grund = pool.grund ? tStatisticsDynamic(GRUND_KEY[pool.grund] ?? "statistics.pool.grund.unbekannt") : null;
  return (
    <p class="inference-hinweis" data-pool-zustand={pool.zustand} role="status">
      <strong>{tStatistics("statistics.pool.zustand")}</strong>: {zustandText(pool)}
      {grund ? ` — ${grund}` : ""}
      {pool.belegtGiB != null ? ` · ${tStatistics("statistics.pool.speicher", { belegt: zahl(pool.belegtGiB, 1), plan: zahl(pool.planGiB) })}` : ""}
      {pool.seit ? ` · ${tStatistics("statistics.pool.seit", { uhr: uhr(pool.seit) })}` : ""}
    </p>
  );
}
/** Nicht geladen: was das Modell ist und was es braucht — keine Karten voller „—“. */
function PoolVerfuegbar({ pool }: { pool: InferencePoolFeld }) {
  return (
    <div class="inference-kacheln">
      <Card aria-label={tStatistics("statistics.pool.zustand")} data-pool-zustand={pool.zustand} role="status">
        <strong>{zustandText(pool)}</strong>
        {pool.planGiB != null ? <p class="inference-hinweis">{tStatistics("statistics.pool.plan", { gib: zahl(pool.planGiB) })}</p> : null}
      </Card>
    </div>
  );
}

export function InferencePage() {
  const { quellen, snap, auswahl, fensterH, stale, selectQuelle, selectFenster } = useInference();

  if (!quellen) return (
    <div class="inference status-page">
      <ModellFrage />
      <EmptyState text={tStatistics("statistics.empty.loading")} />
    </div>
  );
  if (quellen.quellen.length === 0) return (
    <div class="inference status-page">
      <ModellFrage />
      <EmptyState text={tStatistics("statistics.empty.noEngines")} />
    </div>
  );

  const alt = alter(snap?.sampledAt ?? null);
  const nichtGeladen = snap?.pool?.zustand === "verfügbar";
  return (
    <div class="inference status-page">
      <div class="inference-kopf">
        <div>
          <strong>{tStatistics("statistics.inference.title")}</strong>
          <p class="inference-hinweis">{tStatistics("statistics.inference.hint")}</p>
        </div>
        <div class="inference-quellen" role="group" aria-label={t("common.inference")}>
          {quellen.quellen.map((q) => (
            <Chip
              active={q.id === auswahl}
              tone={q.status.ok ? undefined : "err"}
              class={q.pool?.zustand === "verfügbar" ? "inference-chip--verfuegbar" : undefined}
              title={q.pool ? zustandText(q.pool) : undefined}
              onClick={() => selectQuelle(q.id)}
            >
              {q.label}
              {q.status.ok ? zustandZeichen(q.pool) : " ✕"}
            </Chip>
          ))}
        </div>
        <div class="inference-fenster" role="group" aria-label={tStatistics("statistics.fenster")}>
          {FENSTER.map((f) => (
            <Chip
              active={fensterH === f.h}
              title={tStatistics("statistics.fenster.hint")}
              onClick={() => selectFenster(f.h)}
            >
              {tStatisticsDynamic(`statistics.fenster.${f.key}`)}
            </Chip>
          ))}
        </div>
      </div>
      <ModellFrage />

      {stale && <p role="status" class="inference-fehler">{tStatistics("statistics.inference.stale")}</p>}
      {!snap && <EmptyState text={tStatistics("statistics.empty.noSnapshot")} />}
      {snap && (
        <>
          {!snap.status.ok && (
            <p role="status" class="inference-fehler">
              {tStatistics("statistics.probeFailed", { error: snap.status.error })}
            </p>
          )}
          {snap.pool && <PoolZustand pool={snap.pool} />}
          {nichtGeladen ? (
            <PoolVerfuegbar pool={snap.pool!} />
          ) : (
            <>
              <dl class="inference-hero">
                <Hero
                  wert={tempo(snap.live?.decodeTokS ?? snap.totals?.window?.decodeTokS)}
                  einheit="tok/s"
                  label={tStatistics("statistics.hero.decode")}
                  unterzeile={snap.live?.decodeTokS == null ? tStatistics("statistics.hero.idle") : undefined}
                />
                <Hero
                  wert={tempo(snap.live?.prefillTokS ?? snap.totals?.window?.prefillTokS)}
                  einheit="tok/s"
                  label={tStatistics("statistics.hero.prefill")}
                  unterzeile={snap.live?.prefillTokS == null ? tStatistics("statistics.hero.idle") : undefined}
                />
                <Hero wert={dauer(snap.live?.ttftS)} einheit="" label={tStatistics("statistics.hero.ttft")} unterzeile={tStatistics("statistics.hero.ttftLetzte")} />
                <Hero
                  wert={zahl(snap.totals?.output)}
                  einheit=""
                  label={tStatistics("statistics.hero.output")}
                  unterzeile={`${tStatistics("statistics.hero.requests", { n: zahl(snap.totals?.requests) })} · ${tStatistics("statistics.hero.reuse", { pct: anteil(snap.totals?.reuseShare) })}`}
                />
              </dl>
              <p class="inference-hinweis">
                {tStatistics("statistics.fenster")} {fensterH} h
                {alt != null ? ` · ${alt < 2 ? tStatistics("statistics.alt.frisch") : tStatistics("statistics.alt.s", { s: alt })}` : ""}
                {snap.engine.model ? ` · ${snap.engine.model}` : ""}
                {snap.engine.version ? ` ${snap.engine.version}` : ""}
              </p>

              <div class="inference-kacheln">
                <LiveCard snap={snap} />
                <HistoryCard snap={snap} />
                <TotalsCard snap={snap} />
                <PerfCard snap={snap} />
                {snap.cache && <CacheCard snap={snap} />}
                {snap.hardware && <HardwareCard snap={snap} />}
                <EngineCard snap={snap} />
                <ProtocolCard snap={snap} />
              </div>
            </>
          )}
          {snap.hinweise.length > 0 && <HinweiseCard hinweise={snap.hinweise} />}
        </>
      )}
    </div>
  );
}
