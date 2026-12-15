import type { InferenceSnapshot } from "@ancientvoid/contracts";
import { Meter, Sparkline, StatTile } from "../../../shared/ui/charts/index.tsx";
import { Card } from "../../../shared/ui/index.ts";
import { anteil, byteGroesse, dauer, hatVerlauf, tempo, zahl } from "../domain/inference-format.ts";
import { nurMesswerte, Werte } from "./inference-parts.tsx";
import { tStatistics } from "../i18n.ts";

export function LiveCard({ snap }: { snap: InferenceSnapshot }) {
  return (
    <Card aria-label={tStatistics("statistics.card.live")}>
      <strong>{tStatistics("statistics.card.live")}</strong>
      <p class="inference-hinweis">{tStatistics("statistics.card.liveHint")}</p>
      <Werte
        versteckeLeere
        klassen="inference-werte--zwei"
        paare={[
          [tStatistics("statistics.live.state"), snap.live?.state ?? "—"],
          [tStatistics("statistics.live.phase"), snap.live?.phase ?? "—"],
          [tStatistics("statistics.live.queued"), zahl(snap.live?.queued)],
          [tStatistics("statistics.live.parallel"), zahl(snap.live?.parallel)],
          [tStatistics("statistics.live.waiting"), zahl(snap.live?.waiting)],
          [tStatistics("statistics.live.admitting"), zahl(snap.live?.admitting)],
          // Der größte Slot-Halt ist die Zahl, die erklärt, warum ein Prompt trotz
          // Nachbarschaft trotzdem Vorbehandlung kostet.
          [tStatistics("statistics.live.held"), zahl(snap.live?.heldTokens)],
          [tStatistics("statistics.live.elapsed"), dauer(snap.live?.elapsedS)],
          [tStatistics("statistics.live.read"), zahl(snap.live?.read)],
          [tStatistics("statistics.live.prompt"), zahl(snap.live?.prompt)],
        ]}
      />
    </Card>
  );
}

/**
 * Sekunden-Reihe der Engine. Bewusst getrennt von den Request-Perzentilen:
 * Engine-Mittelwerte über eine Sekunde und pro-Request-Tempo sind verschiedene
 * Messreihen und dürfen nicht vermischt werden.
 */
export function HistoryCard({ snap }: { snap: InferenceSnapshot }) {
  const zeilen = [
    { label: tStatistics("statistics.history.decode"), werte: snap.history.decodeTokS, text: (v: number) => `${tempo(v)} tok/s` },
    { label: tStatistics("statistics.history.prefill"), werte: snap.history.prefillTokS, text: (v: number) => `${tempo(v)} tok/s` },
    { label: tStatistics("statistics.history.ram"), werte: snap.history.ramUsedBytes, text: (v: number) => byteGroesse(v) },
  ]
    .map((z) => ({ ...z, werte: z.werte.filter((v) => Number.isFinite(v)) }))
    .filter((z) => hatVerlauf(z.werte));
  if (zeilen.length === 0) return null;
  return (
    <Card aria-label={tStatistics("statistics.card.history")}>
      <strong>{tStatistics("statistics.card.history")}</strong>
      <p class="inference-hinweis">{tStatistics("statistics.card.historyHint")}</p>
      <div class="stat-tiles">
        {zeilen.map((z) => (
          <StatTile key={z.label} label={z.label} value={z.text(z.werte.at(-1)!)} note={tStatistics("statistics.history.peak", { wert: z.text(Math.max(...z.werte)) })}>
            <Sparkline points={z.werte.map((v, i) => [i * 1000, v] as const)} stepMs={1000} />
          </StatTile>
        ))}
      </div>
    </Card>
  );
}

/**
 * Die Bauart der Engine: Kontext, KV-Format, Experten-Halt. Ohne diese Zeilen ist
 * ein Tempo-Befund nicht interpretierbar (warum Vorbehandlung so läuft wie sie läuft).
 */
export function EngineCard({ snap }: { snap: InferenceSnapshot }) {
  const e = snap.engine;
  return (
    <Card aria-label={tStatistics("statistics.card.engine")}>
      <strong>{tStatistics("statistics.card.engine")}</strong>
      <p class="inference-hinweis">{tStatistics("statistics.card.engineHint")}</p>
      <Werte
        versteckeLeere
        paare={[
          [tStatistics("statistics.engine.context"), `${zahl(e.context)} / ${zahl(e.maxContext)}`],
          [tStatistics("statistics.engine.kvQuant"), e.kvQuant ?? "—"],
          [tStatistics("statistics.engine.kvResident"), e.kvResident == null ? "—" : e.kvResident ? tStatistics("statistics.engine.kvJa") : tStatistics("statistics.engine.kvNein")],
          [tStatistics("statistics.engine.experts"), e.expertSlots == null ? "—" : `${zahl(e.expertSlots)} / ${zahl(e.expertsTotal)}`],
          [tStatistics("statistics.engine.expertCache"), e.expertCacheMib == null ? "—" : `${zahl(e.expertCacheMib)} MiB`],
          [tStatistics("statistics.engine.arena"), e.arenaMib == null ? "—" : `${zahl(e.arenaMib)} MiB`],
          [tStatistics("statistics.engine.batch"), zahl(e.batchSlots)],
          [tStatistics("statistics.engine.drafting"), e.drafting ?? "—"],
          [tStatistics("statistics.engine.spec"), zahl(e.spec)],
          [tStatistics("statistics.engine.prefillCap"), zahl(e.prefillCap)],
          [tStatistics("statistics.engine.pool"), zahl(e.poolWorkers)],
          [tStatistics("statistics.engine.pcieFrac"), anteil(e.pcieFrac)],
          [tStatistics("statistics.engine.convCache"), e.conversationCacheMib == null ? "—" : `${zahl(e.conversationCacheMib)} MiB`],
        ]}
      />
    </Card>
  );
}

export function TotalsCard({ snap }: { snap: InferenceSnapshot }) {
  const f = snap.totals?.window;
  const zeilen = nurMesswerte([
    [tStatistics("statistics.totals.requests"), zahl(snap.totals?.requests)],
    [tStatistics("statistics.totals.prompt"), zahl(snap.totals?.prompt)],
    [tStatistics("statistics.totals.read"), zahl(snap.totals?.read)],
    [tStatistics("statistics.totals.reused"), zahl(snap.totals?.reused)],
    [tStatistics("statistics.totals.output"), zahl(snap.totals?.output)],
    [tStatistics("statistics.totals.reuse"), anteil(snap.totals?.reuseShare)],
    [tStatistics("statistics.totals.prefill"), `${tempo(snap.totals?.avgPrefillTokS)} tok/s`],
    [tStatistics("statistics.totals.decode"), `${tempo(snap.totals?.avgDecodeTokS)} tok/s`],
    [tStatistics("statistics.totals.draft"), anteil(snap.totals?.draftAcceptShare)],
    [tStatistics("statistics.totals.expert"), anteil(snap.totals?.expertHitRate)],
  ]);
  if (zeilen.length === 0 && !f) return null;
  return (
    <Card aria-label={tStatistics("statistics.card.totals")}>
      <strong>{tStatistics("statistics.card.totals")}</strong>
      <p class="inference-hinweis">{tStatistics("statistics.card.totalsHint")}</p>
      <Werte paare={zeilen} />
      {f && (
        <p class="inference-hinweis">
          {tStatistics("statistics.window.hint", {
            sekunden: zahl(f.seconds, 1),
            gelesen: zahl(f.read),
            prefill: `${tempo(f.prefillTokS)} tok/s`,
            decode: `${tempo(f.decodeTokS)} tok/s`,
          })}
        </p>
      )}
    </Card>
  );
}
