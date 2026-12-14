import { t } from "../../../shared/i18n/index.ts";
import type { InferenceSnapshot } from "@ancientvoid/contracts";
import { Meter, Sparkline, StatTile } from "../../../shared/ui/charts/index.tsx";
import { Card } from "../../../shared/ui/index.ts";
import { anteil, byteGroesse, dauer, hatVerlauf, tempo, zahl } from "../domain/inference-format.ts";
import { nurMesswerte, Werte } from "./inference-parts.tsx";

export function LiveCard({ snap }: { snap: InferenceSnapshot }) {
  return (
    <Card aria-label={t("inference.card.live")}>
      <strong>{t("inference.card.live")}</strong>
      <p class="inference-hinweis">{t("inference.card.liveHint")}</p>
      <Werte
        versteckeLeere
        klassen="inference-werte--zwei"
        paare={[
          [t("inference.live.state"), snap.live?.state ?? "—"],
          [t("inference.live.phase"), snap.live?.phase ?? "—"],
          [t("inference.live.queued"), zahl(snap.live?.queued)],
          [t("inference.live.parallel"), zahl(snap.live?.parallel)],
          [t("inference.live.waiting"), zahl(snap.live?.waiting)],
          [t("inference.live.admitting"), zahl(snap.live?.admitting)],
          // Der größte Slot-Halt ist die Zahl, die erklärt, warum ein Prompt trotz
          // Nachbarschaft trotzdem Vorbehandlung kostet.
          [t("inference.live.held"), zahl(snap.live?.heldTokens)],
          [t("inference.live.elapsed"), dauer(snap.live?.elapsedS)],
          [t("inference.live.read"), zahl(snap.live?.read)],
          [t("inference.live.prompt"), zahl(snap.live?.prompt)],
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
    { label: t("inference.history.decode"), werte: snap.history.decodeTokS, text: (v: number) => `${tempo(v)} tok/s` },
    { label: t("inference.history.prefill"), werte: snap.history.prefillTokS, text: (v: number) => `${tempo(v)} tok/s` },
    { label: t("inference.history.ram"), werte: snap.history.ramUsedBytes, text: (v: number) => byteGroesse(v) },
  ]
    .map((z) => ({ ...z, werte: z.werte.filter((v) => Number.isFinite(v)) }))
    .filter((z) => hatVerlauf(z.werte));
  if (zeilen.length === 0) return null;
  return (
    <Card aria-label={t("inference.card.history")}>
      <strong>{t("inference.card.history")}</strong>
      <p class="inference-hinweis">{t("inference.card.historyHint")}</p>
      <div class="stat-tiles">
        {zeilen.map((z) => (
          <StatTile key={z.label} label={z.label} value={z.text(z.werte.at(-1)!)} note={t("inference.history.peak", { wert: z.text(Math.max(...z.werte)) })}>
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
    <Card aria-label={t("inference.card.engine")}>
      <strong>{t("inference.card.engine")}</strong>
      <p class="inference-hinweis">{t("inference.card.engineHint")}</p>
      <Werte
        versteckeLeere
        paare={[
          [t("inference.engine.context"), `${zahl(e.context)} / ${zahl(e.maxContext)}`],
          [t("inference.engine.kvQuant"), e.kvQuant ?? "—"],
          [t("inference.engine.kvResident"), e.kvResident == null ? "—" : e.kvResident ? t("inference.engine.kvJa") : t("inference.engine.kvNein")],
          [t("inference.engine.experts"), e.expertSlots == null ? "—" : `${zahl(e.expertSlots)} / ${zahl(e.expertsTotal)}`],
          [t("inference.engine.expertCache"), e.expertCacheMib == null ? "—" : `${zahl(e.expertCacheMib)} MiB`],
          [t("inference.engine.arena"), e.arenaMib == null ? "—" : `${zahl(e.arenaMib)} MiB`],
          [t("inference.engine.batch"), zahl(e.batchSlots)],
          [t("inference.engine.drafting"), e.drafting ?? "—"],
          [t("inference.engine.spec"), zahl(e.spec)],
          [t("inference.engine.prefillCap"), zahl(e.prefillCap)],
          [t("inference.engine.pool"), zahl(e.poolWorkers)],
          [t("inference.engine.pcieFrac"), anteil(e.pcieFrac)],
          [t("inference.engine.convCache"), e.conversationCacheMib == null ? "—" : `${zahl(e.conversationCacheMib)} MiB`],
        ]}
      />
    </Card>
  );
}

export function TotalsCard({ snap }: { snap: InferenceSnapshot }) {
  const f = snap.totals?.window;
  const zeilen = nurMesswerte([
    [t("inference.totals.requests"), zahl(snap.totals?.requests)],
    [t("inference.totals.prompt"), zahl(snap.totals?.prompt)],
    [t("inference.totals.read"), zahl(snap.totals?.read)],
    [t("inference.totals.reused"), zahl(snap.totals?.reused)],
    [t("inference.totals.output"), zahl(snap.totals?.output)],
    [t("inference.totals.reuse"), anteil(snap.totals?.reuseShare)],
    [t("inference.totals.prefill"), `${tempo(snap.totals?.avgPrefillTokS)} tok/s`],
    [t("inference.totals.decode"), `${tempo(snap.totals?.avgDecodeTokS)} tok/s`],
    [t("inference.totals.draft"), anteil(snap.totals?.draftAcceptShare)],
    [t("inference.totals.expert"), anteil(snap.totals?.expertHitRate)],
  ]);
  if (zeilen.length === 0 && !f) return null;
  return (
    <Card aria-label={t("inference.card.totals")}>
      <strong>{t("inference.card.totals")}</strong>
      <p class="inference-hinweis">{t("inference.card.totalsHint")}</p>
      <Werte paare={zeilen} />
      {f && (
        <p class="inference-hinweis">
          {t("inference.window.hint", {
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
