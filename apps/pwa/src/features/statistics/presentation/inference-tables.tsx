import type { InferencePerfRow, InferenceSnapshot } from "@ancientvoid/contracts";
import { Card } from "../../../shared/ui/index.ts";
import { dauer, tempo, uhrzeit, zahl } from "../domain/inference-format.ts";
import { tStatistics } from "../i18n.ts";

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
            {tStatistics("statistics.perf.peakOhne")} {tempo(zeile.peakRobust)}
            {einheit === "s" ? " s" : ""} · {tStatistics("statistics.perf.ausreisser", { n: zeile.ausreisser })}
          </small>
        ) : null}
      </td>
    </tr>
  );
}

export function PerfCard({ snap }: { snap: InferenceSnapshot }) {
  const perf = snap.perf;
  return (
    <Card aria-label={tStatistics("statistics.card.perf")}>
      <strong>{tStatistics("statistics.card.perf")}</strong>
      {!perf && <p class="inference-hinweis">{tStatistics("statistics.perf.noRequests")}</p>}
      {perf && (
        <>
          <p class="inference-hinweis">{tStatistics("statistics.card.perfHint", { anzahl: snap.requests.length, schwelle: zahl(perf.schwelleGelesen) })}</p>
          <div class="inference-tabelle-umbruch">
            <table class="inference-tabelle">
              <thead>
                <tr>
                  <th>{tStatistics("statistics.perf.decode")}</th>
                  <th>{tStatistics("statistics.schichten.anzahl")}</th>
                  <th class="inference-spalt--zusatz">{tStatistics("statistics.perf.p10")}</th>
                  <th>{tStatistics("statistics.perf.p50")}</th>
                  <th class="inference-spalt--zusatz">{tStatistics("statistics.perf.p90")}</th>
                  <th class="inference-spalt--zusatz">{tStatistics("statistics.perf.mean")}</th>
                  <th>{tStatistics("statistics.perf.peak")}</th>
                </tr>
              </thead>
              <tbody>
                {perf.decode.map((z) => (
                  <PerfRow titel={tStatistics("statistics.perf.decode")} zeile={z} einheit="tok/s" />
                ))}
                {perf.prefill.map((z) => (
                  <PerfRow titel={tStatistics("statistics.perf.prefill")} zeile={z} einheit="tok/s" />
                ))}
                {perf.ttft.map((z) => (
                  <PerfRow titel={tStatistics("statistics.perf.ttft")} zeile={z} einheit="s" />
                ))}
              </tbody>
            </table>
          </div>
          <p class="inference-hinweis">{tStatistics("statistics.schichten.title")} — {tStatistics("statistics.schichten.hint")}</p>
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
              {tStatistics("statistics.asymptote.title")}: {tempo(perf.asymptote.tokS)} {TOKS} · {tStatistics("statistics.asymptote.overhead")}{" "}
              {dauer((perf.asymptote.overheadMs ?? 0) / 1000)} · {tStatistics("statistics.asymptote.guete")}{" "}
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
    <Card aria-label={tStatistics("statistics.card.protocol")}>
      <strong>{tStatistics("statistics.card.protocol")}</strong>
      <p class="inference-hinweis">{tStatistics("statistics.card.protocolHint")}</p>
      {reihen.length === 0 && <p class="inference-hinweis">{tStatistics("statistics.protocol.leer")}</p>}
      {reihen.length > 0 && (
        <div class="inference-tabelle-umbruch">
          <table class="inference-tabelle">
            <thead>
              <tr>
                <th>{tStatistics("statistics.protocol.zeit")}</th>
                <th>{tStatistics("statistics.protocol.read")}</th>
                <th class="inference-spalt--zusatz">{tStatistics("statistics.protocol.prompt")}</th>
                <th>{tStatistics("statistics.protocol.output")}</th>
                <th class="inference-spalt--zusatz">{tStatistics("statistics.protocol.prefill")}</th>
                <th>{tStatistics("statistics.protocol.decode")}</th>
                <th>{tStatistics("statistics.protocol.ttft")}</th>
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
