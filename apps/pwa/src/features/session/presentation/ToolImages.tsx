import { useEffect, useRef, useState } from "preact/hooks";
import { useSessionApi } from "../application/use-session-api.ts";
import { bildpfad } from "../domain/tool-image.ts";
import type { ToolImageRef } from "../domain/tool-image.ts";
import { tSession } from "../i18n.ts";

/**
 * Den Vorschau-Block mitten in den sichtbaren Ausschnitt holen. `scrollIntoView`
 * scheitert hier subtil: der Chat-Ausschnitt ist niedrig, oben klebt der
 * Tagesabschnitt, unten das Eingabefeld — mit Randabstanden kann der Browser nie
 * beide Grenzen halten, und die Bildunterschrift verschwand unter dem
 * Eingabefeld (gemessen: Unterschrift y 457 bei Ausschnittende 436). Also selbst
 * rechnen: zentrieren, wenn es passt; sonst oben unter den klebenden Kopf rücken.
 */
function zeigeBlockVollstaendig(block: HTMLElement | null): void {
  if (!block) return;
  let rahmen: HTMLElement | null = block.parentElement;
  while (rahmen && rahmen.scrollHeight <= rahmen.clientHeight + 2) rahmen = rahmen.parentElement;
  if (!rahmen) return;
  const r = rahmen.getBoundingClientRect();
  const b = block.getBoundingClientRect();
  const obenGrenze = r.top + 34; // Platz für den klebenden Tagesabschnitt
  const platz = r.bottom - 8 - obenGrenze;
  // Passt der Block zwischen Kopf und Eingabefeld, oben einhängen; sonst am
  // unteren Rand — die Bildunterschrift ist wichtiger als die dritte Zeile Chips.
  const ziel = b.height <= platz ? obenGrenze : r.bottom - 8 - b.height;
  rahmen.scrollTop += b.top - ziel;
}

/**
 * Dateien, die ein Werkzeug nur im Ausgabe-Text nennt (Shell-Ausgabe mit
 * Dateinamen). Erst Chips, das Bild holt der Hub erst auf Zuruf — eine `ls` mit
 * 30 Namen lädt nicht 30 Bilder.
 */
export function ToolImageScan({ bilder, nichtGezeigt = 0 }: { bilder: ToolImageRef[]; nichtGezeigt?: number }) {
  const [offen, setOffen] = useState<string[]>([]);
  const block = useRef<HTMLDivElement>(null);
  const erster = useRef(true);
  // Chips und Bilder zusammen im Ausschnitt — und **nach** dem Rendern gerechnet:
  // der Klick ändert die Blockhöhe erst im nächsten Tick, eine Rechnung vorher
  // richtet sich an einem Block aus, den es gleich nicht mehr gibt.
  const neuEinhaengen = () => zeigeBlockVollstaendig(block.current);
  useEffect(() => {
    if (erster.current) {
      erster.current = false;
      return;
    }
    neuEinhaengen();
  }, [offen]);
  if (bilder.length === 0) return null;
  const offenSet = new Set(offen);
  const umschalten = (schluessel: string) => {
    setOffen((vorher) => (vorher.includes(schluessel) ? vorher.filter((p) => p !== schluessel) : [...vorher, schluessel]));
  };
  return (
    <div class="tool-image-scan" ref={block}>
      <div class="tool-image-scan-row">
        <span class="tool-image-scan-note dim">{tSession("session.tool_image_note")}</span>
        {bilder.map((bild) => {
          const schluessel = bildpfad(bild);
          const auf = offenSet.has(schluessel);
          return (
            <button
              key={schluessel}
              class="link-btn tool-image-chip"
              aria-expanded={auf}
              onClick={() => umschalten(schluessel)}
            >
              {bild.name} <span class="dim">{auf ? tSession("session.tool_image_hide") : tSession("session.tool_image_show")}</span>
            </button>
          );
        })}
        {nichtGezeigt > 0 ? (
          <span class="tool-image-scan-note dim">{tSession("session.tool_image_more", { count: String(nichtGezeigt) })}</span>
        ) : null}
      </div>
      {offen.length > 0 ? (
        <div class="tool-image-scan-bilder">
          {bilder
            .filter((bild) => offenSet.has(bildpfad(bild)))
            .map((bild) => (
              <ToolImageView key={`vorschau-${bildpfad(bild)}`} image={bild} nachLaden={neuEinhaengen} />
            ))}
        </div>
      ) : null}
    </div>
  );
}

/** Bildvorschau zu einem gelesenen Bild — Bytes vom Hub, Token im Header. */
export function ToolImageView({ image, nachLaden }: { image: ToolImageRef; nachLaden?: () => void }) {
  const api = useSessionApi();
  const [url, setUrl] = useState("");
  const [fehler, setFehler] = useState("");
  const [kaputt, setKaputt] = useState(false);
  useEffect(() => {
    let lebt = true;
    let objectUrl = "";
    setUrl("");
    setFehler("");
    setKaputt(false);
    api
      .toolImageBlobUrl(image.target, image.path)
      .then((u) => {
        objectUrl = u;
        if (lebt) {
          setUrl(u);
          // Byte für Byte wächst der Block erst jetzt — neu einhängen, sonst steht
          // die Bildunterschrift wieder unter dem Eingabefeld.
          nachLaden?.();
        } else URL.revokeObjectURL(u);
      })
      .catch(() => {
        if (lebt) {
          setFehler(tSession("session.tool_image_missing"));
          nachLaden?.();
        }
      });
    return () => {
      lebt = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, image.target, image.path]);
  return (
    <div class="tool-image">
      {url && !kaputt ? (
        <a class="tool-image-link" href={url} target="_blank" rel="noopener" title={tSession("session.tool_image_open")}>
          <img
            src={url}
            alt={image.name}
            loading="lazy"
            decoding="async"
            onError={() => setKaputt(true)}
            onLoad={() => nachLaden?.()}
          />
        </a>
      ) : null}
      <div class="tool-image-meta">
        <span class="dim">{image.name}</span>
        {url ? (
          <a class="link-btn" href={url} target="_blank" rel="noopener">
            {tSession("session.tool_image_open")}
          </a>
        ) : null}
        {fehler ? <span class="dim">{fehler}</span> : null}
        {kaputt ? <span class="dim">{tSession("session.tool_image_kaputt")}</span> : null}
      </div>
    </div>
  );
}
