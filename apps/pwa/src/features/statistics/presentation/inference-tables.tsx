import { t } from "../../../shared/i18n/index.ts";
import type { InferencePerfRow, InferenceSnapshot } from "@ancientvoid/contracts";
import { Card } from "../../../shared/ui/index.ts";
import { dauer, tempo, uhrzeit, zahl } from "../domain/inference-format.ts";

/** Einheiten-Kürzel bleiben außerhalb des JSX-Texts (check-i18n zählt sie sonst als String). */
const TOKS = "tok/s";

function PerfRow({ titel, zeile, einheit }: { titel: string; zeile: InferencePerfRow; einheit: string }) {
  return (
    <tr>
      <td>
        {titel}
        <br />
        <small>{zeile.bereich}</small>
      </td>
      <td>{zahl(zeile.n)}</td>
      <td class="inference-spalt--zusatz">{tempo(zeile.p10)}</td>
      <td>{tempo(zeile.p50)}</td>
      <td class="inference-spalt--zusatz">{tempo(zeile.p90)}</td>
      <td class="inference-spalt--zusatz">{tempo(zeile.mean)}</td>
      <td>
        {tempo(zeile.peak)}
        {einheit === "s" ? " s" : ""}
        {zeile.ausreisser > 0 && zeile.peakRobust != null ? (
          <br />
        ) : null}
        {zeile.ausreisser > 0 && zeile.peakRobust != null ? (
          <small>
            {t("inference.perf.peakOhne")} {tempo(zeile.peakRobust)}
            {einheit === "s" ? " s" : ""} · {t("inference.perf.ausreisser", { n: zeile.ausreisser })}
          </small>
        ) : null}
      </td>
    </tr>
  );
}

export function PerfCard({ snap }: { snap: InferenceSnapshot }) {
  const perf = snap.perf;
  return (
    <Card aria-label={t("inference.card.perf")}>
      <strong>{t("inference.card.perf")}</strong>
      {!perf && <p class="inference-hinweis">{t("inference.perf.noRequests")}</p>}
      {perf && (
        <>
          <p class="inference-hinweis">{t("inference.card.perfHint", { anzahl: snap.requests.length, schwelle: zahl(perf.schwelleGelesen) })}</p>
          <div class="inference-tabelle-umbruch">
            <table class="inference-tabelle">
              <thead>
                <tr>
                  <th>{t("inference.perf.decode")}</th>
                  <th>{t("inference.schichten.anzahl")}</th>
                  <th class="inference-spalt--zusatz">{t("inference.perf.p10")}</th>
                  <th>{t("inference.perf.p50")}</th>
                  <th class="inference-spalt--zusatz">{t("inference.perf.p90")}</th>
                  <th class="inference-spalt--zusatz">{t("inference.perf.mean")}</th>
                  <th>{t("inference.perf.peak")}</th>
                </tr>
              </thead>
              <tbody>
                {perf.decode.map((z) => (
                  <PerfRow titel={t("inference.perf.decode")} zeile={z} einheit="tok/s" />
                ))}
                {perf.prefill.map((z) => (
                  <PerfRow titel={t("inference.perf.prefill")} zeile={z} einheit="tok/s" />
                ))}
                {perf.ttft.map((z) => (
                  <PerfRow titel={t("inference.perf.ttft")} zeile={z} einheit="s" />
                ))}
              </tbody>
            </table>
          </div>
          <p class="inference-hinweis">{t("inference.schichten.title")} — {t("inference.schichten.hint")}</p>
          <div class="inference-tabelle-umbruch">
            <table class="inference-tabelle">
              <tbody>
                {perf.groessenSchichten.map((s) => (
                  <tr>
                    <td>{s.label}</td>
                    <td>{zahl(s.n)}</td>
                    <td>{tempo(s.p50)}</td>
                    <td class="inference-spalt--zusatz">{tempo(s.p90)}</td>
                    <td>{tempo(s.peak)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {perf.asymptote && (
            <p class="inference-hinweis">
              {t("inference.asymptote.title")}: {tempo(perf.asymptote.tokS)} {TOKS} · {t("inference.asymptote.overhead")}{" "}
              {dauer((perf.asymptote.overheadMs ?? 0) / 1000)} · {t("inference.asymptote.guete")}{" "}
              {perf.asymptote.r2 == null ? "—" : zahl(perf.asymptote.r2, 2)}
            </p>
          )}
          {perf.engineHinweis && <p class="inference-hinweis">{perf.engineHinweis}</p>}
        </>
      )}
    </Card>
  );
}

export function ProtocolCard({ snap }: { snap: InferenceSnapshot }) {
  const reihen = [...snap.requests].reverse();
  return (
    <Card aria-label={t("inference.card.protocol")}>
      <strong>{t("inference.card.protocol")}</strong>
      <p class="inference-hinweis">{t("inference.card.protocolHint")}</p>
      {reihen.length === 0 && <p class="inference-hinweis">{t("inference.protocol.leer")}</p>}
      {reihen.length > 0 && (
        <div class="inference-tabelle-umbruch">
          <table class="inference-tabelle">
            <thead>
              <tr>
                <th>{t("inference.protocol.zeit")}</th>
                <th>{t("inference.protocol.read")}</th>
                <th class="inference-spalt--zusatz">{t("inference.protocol.prompt")}</th>
                <th>{t("inference.protocol.output")}</th>
                <th class="inference-spalt--zusatz">{t("inference.protocol.prefill")}</th>
                <th>{t("inference.protocol.decode")}</th>
                <th>{t("inference.protocol.ttft")}</th>
              </tr>
            </thead>
            <tbody>
              {reihen.map((r) => (
                <tr key={r.id}>
                  <td>{uhrzeit(r.at)}</td>
                  <td>{zahl(r.read)}</td>
                  <td class="inference-spalt--zusatz">{zahl(r.prompt)}</td>
                  <td>{zahl(r.output)}</td>
                  <td class="inference-spalt--zusatz">{tempo(r.prefillTokS)}</td>
                  <td>{tempo(r.decodeTokS)}</td>
                  <td>{dauer(r.ttftS)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
