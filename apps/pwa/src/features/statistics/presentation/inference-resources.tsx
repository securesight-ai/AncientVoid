import type { InferenceSnapshot } from "@ancientvoid/contracts";
import { Meter } from "../../../shared/ui/charts/index.tsx";
import { Card } from "../../../shared/ui/index.ts";
import { anteil, byteGroesse, dauer, tempo, zahl } from "../domain/inference-format.ts";
import { nurMesswerte, Werte } from "./inference-parts.tsx";
import { tStatistics } from "../i18n.ts";

export function CacheCard({ snap }: { snap: InferenceSnapshot }) {
  const c = snap.cache!;
  const zeilen = nurMesswerte([
    [tStatistics("statistics.cache.hitRate"), anteil(c.hitRate)],
    [tStatistics("statistics.cache.tokenHitRate"), anteil(c.tokenHitRate)],
    [tStatistics("statistics.cache.savedTokens"), zahl(c.savedTokens)],
    [tStatistics("statistics.cache.entries"), zahl(c.entries)],
    [tStatistics("statistics.cache.bytes"), byteGroesse(c.bytes)],
    [tStatistics("statistics.cache.evictions"), zahl(c.evictions)],
    [tStatistics("statistics.cache.budgetMib"), c.budgetMib == null ? "—" : `${zahl(c.budgetMib)} MiB`],
    [tStatistics("statistics.cache.parked"), zahl(c.parked)],
    [tStatistics("statistics.cache.restores"), zahl(c.restores)],
    [tStatistics("statistics.cache.refusedTotal"), zahl(c.refusedTotal)],
    [tStatistics("statistics.cache.longestWaitS"), dauer(c.longestWaitS)],
    [tStatistics("statistics.cache.poolBelegung"), anteil(c.poolBelegung)],
  ]);
  if (zeilen.length === 0) return null;
  return (
    <Card aria-label={tStatistics("statistics.card.cache")}>
      <strong>{tStatistics("statistics.card.cache")}</strong>
      <p class="inference-hinweis">{tStatistics("statistics.card.cacheHint")}</p>
      <Werte paare={zeilen} />
    </Card>
  );
}

export function HardwareCard({ snap }: { snap: InferenceSnapshot }) {
  const h = snap.hardware!;
  const vramAnteil = h.vramTotalBytes && h.vramUsedBytes != null ? h.vramUsedBytes / h.vramTotalBytes : null;
  const vram = byteGroesse(h.vramUsedBytes) === "—" && byteGroesse(h.vramTotalBytes) === "—" ? "—" : `${byteGroesse(h.vramUsedBytes)} / ${byteGroesse(h.vramTotalBytes)}`;
  const ram = byteGroesse(h.ramUsedBytes) === "—" ? "—" : `${byteGroesse(h.ramUsedBytes)} / ${byteGroesse(h.ramTotalBytes)}`;
  // „Maximum“ ist zweierlei: was der Slot hergibt und was die Karte könnte. Ist der
  // Slot niedriger als die Karte, steckt der Engpass im Mainboard, nicht in der GPU.
  const pcieAbweichung = [
    h.pcieGenMax == null || (h.pcieGenMax === h.pcieGen && h.pcieWidthMax === h.pcieWidth) ? null : `Slot Gen ${h.pcieGenMax} × ${h.pcieWidthMax ?? "?"}`,
    h.pcieOwnGen == null || h.pcieOwnGen === h.pcieGen ? null : `Karte Gen ${h.pcieOwnGen}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const zeilen = nurMesswerte([
    [tStatistics("statistics.hardware.gpu"), h.gpuName ?? "—"],
    [tStatistics("statistics.hardware.util"), anteil(h.gpuUtil)],
    [tStatistics("statistics.hardware.temp"), h.gpuTempC == null ? "—" : `${zahl(h.gpuTempC)} °C`],
    [tStatistics("statistics.hardware.vram"), vram],
    [tStatistics("statistics.hardware.power"), h.powerW == null ? "—" : `${zahl(h.powerW)} W${h.powerLimitW ? ` / ${zahl(h.powerLimitW)} W` : ""}`],
    [tStatistics("statistics.hardware.pcie"), h.pcieGen == null ? "—" : `Gen ${h.pcieGen} × ${h.pcieWidth ?? "?"}`],
    [tStatistics("statistics.hardware.pcieSlotKarte"), pcieAbweichung || (h.pciePath ? `Deckung ${h.pciePath}` : "—")],
    [tStatistics("statistics.hardware.cpu"), h.cpuName == null ? "—" : `${h.cpuName}${h.cpuCores ? ` · ${zahl(h.cpuCores)} Kerne` : ""}`],
    [tStatistics("statistics.hardware.cpuUtil"), anteil(h.cpuUtil)],
    [tStatistics("statistics.hardware.disk"), h.diskReadMbS == null && h.diskWriteMbS == null ? "—" : `${tempo(h.diskReadMbS)} / ${tempo(h.diskWriteMbS)} MiB/s`],
    [tStatistics("statistics.hardware.ram"), ram],
  ]);
  if (zeilen.length === 0) return null;
  return (
    <Card aria-label={tStatistics("statistics.card.hardware")}>
      <strong>{tStatistics("statistics.card.hardware")}</strong>
      <p class="inference-hinweis">{tStatistics("statistics.card.hardwareHint")}</p>
      <Werte paare={zeilen} />
      {h.gpuUtil != null && <Meter label={tStatistics("statistics.hardware.util")} percent={h.gpuUtil * 100} text={anteil(h.gpuUtil)} />}
      {vramAnteil != null && <Meter label={tStatistics("statistics.hardware.vram")} percent={vramAnteil * 100} text={anteil(vramAnteil)} />}
    </Card>
  );
}

/**
 * Was die Quelle nicht meldet — die Gründe stehen sicht bar im Weg, damit eine
 * fehlende Karte nicht als „0“ oder als Fehler der Seite gelesen wird (K9).
 */
export function HinweiseCard({ hinweise }: { hinweise: string[] }) {
  return (
    <Card aria-label={tStatistics("statistics.card.grenzen")}>
      <strong>{tStatistics("statistics.card.grenzen")}</strong>
      <ul class="inference-hinweis-liste">
        {hinweise.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ul>
    </Card>
  );
}
