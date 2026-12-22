import { t } from "../../../shared/i18n/index.ts";
import { Chip, EmptyState } from "../../../shared/ui/index.ts";
import { useInference } from "../application/use-inference.ts";
import { alter, anteil, dauer, tempo, zahl } from "../domain/inference-format.ts";
import { EngineCard, HistoryCard, LiveCard, TotalsCard } from "./inference-cards.tsx";
import { Hero } from "./inference-parts.tsx";
import { CacheCard, HardwareCard, HinweiseCard } from "./inference-resources.tsx";
import { PerfCard, ProtocolCard } from "./inference-tables.tsx";
import { ModellFrage } from "./ModellFrage.tsx";
import { tStatistics, tStatisticsDynamic } from "../i18n.ts";

/**
 * EPIC-P79 T79.4 (ADR-0125): Token-Tempo der Inferenz-Engines.
 *
 * Grundregeln, die diese Seite durchziehen: `null` ist „—“, nie 0 (ADR-0023);
 * Verteilungen zeigen nur Engines, die Einzel-Requests melden (sonst steht der
 * Grund da, nicht eine erfundene Kurve); ganze Blöcke verschwinden, wenn die
 * Quelle nichts meldet; eine fehlgeschlagene Probe bleibt als Fehler sichtbar
 * (K9), und bei ausbleibendem Poll stehen die letzten Werte weiter (K10).
 */

const FENSTER = [
  { h: 0.25, key: "15m" },
  { h: 1, key: "1h" },
  { h: 6, key: "6h" },
  { h: 24, key: "24h" },
  { h: 72, key: "72h" },
] as const;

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
              onClick={() => selectQuelle(q.id)}
            >
              {q.label}
              {q.status.ok ? "" : " ✕"}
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
            {snap.hinweise.length > 0 && <HinweiseCard hinweise={snap.hinweise} />}
          </div>
        </>
      )}
    </div>
  );
}
