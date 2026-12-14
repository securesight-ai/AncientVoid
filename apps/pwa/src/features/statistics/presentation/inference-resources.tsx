import { t } from "../../../shared/i18n/index.ts";
import type { InferenceSnapshot } from "@ancientvoid/contracts";
import { Meter } from "../../../shared/ui/charts/index.tsx";
import { Card } from "../../../shared/ui/index.ts";
import { anteil, byteGroesse, dauer, tempo, zahl } from "../domain/inference-format.ts";
import { nurMesswerte, Werte } from "./inference-parts.tsx";

export function CacheCard({ snap }: { snap: InferenceSnapshot }) {
  const c = snap.cache!;
  const zeilen = nurMesswerte([
    [t("inference.cache.hitRate"), anteil(c.hitRate)],
    [t("inference.cache.tokenHitRate"), anteil(c.tokenHitRate)],
    [t("inference.cache.savedTokens"), zahl(c.savedTokens)],
    [t("inference.cache.entries"), zahl(c.entries)],
    [t("inference.cache.bytes"), byteGroesse(c.bytes)],
    [t("inference.cache.evictions"), zahl(c.evictions)],
    [t("inference.cache.budgetMib"), c.budgetMib == null ? "—" : `${zahl(c.budgetMib)} MiB`],
    [t("inference.cache.parked"), zahl(c.parked)],
    [t("inference.cache.restores"), zahl(c.restores)],
    [t("inference.cache.refusedTotal"), zahl(c.refusedTotal)],
    [t("inference.cache.longestWaitS"), dauer(c.longestWaitS)],
    [t("inference.cache.poolBelegung"), anteil(c.poolBelegung)],
  ]);
  if (zeilen.length === 0) return null;
  return (
    <Card aria-label={t("inference.card.cache")}>
      <strong>{t("inference.card.cache")}</strong>
      <p class="inference-hinweis">{t("inference.card.cacheHint")}</p>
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
    [t("inference.hardware.gpu"), h.gpuName ?? "—"],
    [t("inference.hardware.util"), anteil(h.gpuUtil)],
    [t("inference.hardware.temp"), h.gpuTempC == null ? "—" : `${zahl(h.gpuTempC)} °C`],
    [t("inference.hardware.vram"), vram],
    [t("inference.hardware.power"), h.powerW == null ? "—" : `${zahl(h.powerW)} W${h.powerLimitW ? ` / ${zahl(h.powerLimitW)} W` : ""}`],
    [t("inference.hardware.pcie"), h.pcieGen == null ? "—" : `Gen ${h.pcieGen} × ${h.pcieWidth ?? "?"}`],
    [t("inference.hardware.pcieSlotKarte"), pcieAbweichung || (h.pciePath ? `Deckung ${h.pciePath}` : "—")],
    [t("inference.hardware.cpu"), h.cpuName == null ? "—" : `${h.cpuName}${h.cpuCores ? ` · ${zahl(h.cpuCores)} Kerne` : ""}`],
    [t("inference.hardware.cpuUtil"), anteil(h.cpuUtil)],
    [t("inference.hardware.disk"), h.diskReadMbS == null && h.diskWriteMbS == null ? "—" : `${tempo(h.diskReadMbS)} / ${tempo(h.diskWriteMbS)} MiB/s`],
    [t("inference.hardware.ram"), ram],
  ]);
  if (zeilen.length === 0) return null;
  return (
    <Card aria-label={t("inference.card.hardware")}>
      <strong>{t("inference.card.hardware")}</strong>
      <p class="inference-hinweis">{t("inference.card.hardwareHint")}</p>
      <Werte paare={zeilen} />
      {h.gpuUtil != null && <Meter label={t("inference.hardware.util")} percent={h.gpuUtil * 100} text={anteil(h.gpuUtil)} />}
      {vramAnteil != null && <Meter label={t("inference.hardware.vram")} percent={vramAnteil * 100} text={anteil(vramAnteil)} />}
    </Card>
  );
}

/**
 * Was die Quelle nicht meldet — die Gründe stehen sicht bar im Weg, damit eine
 * fehlende Karte nicht als „0“ oder als Fehler der Seite gelesen wird (K9).
 */
export function HinweiseCard({ hinweise }: { hinweise: string[] }) {
  return (
    <Card aria-label={t("inference.card.grenzen")}>
      <strong>{t("inference.card.grenzen")}</strong>
      <ul class="inference-hinweis-liste">
        {hinweise.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ul>
    </Card>
  );
}
