import { planToolName, type ChatQuelleDatei, type ChatQuelleNetz, type ChatQuellen } from "@ancientvoid/contracts";

/**
 * Quellen einer Antwort (Plan Punkt 3). Ausgewertet werden nur die Werkzeugschritte zwischen Frage
 * und Antwort — reine Funktion über den gespeicherten Verlauf, kein zusätzlicher Dateizugriff.
 *
 * Gelernt aus den echten Abläufen: fast alles läuft über die Befehlszeile, und die Werkzeugnamen
 * freier Harnesses sind beliebige Beschreibungen des Modells. Deshalb zählt hier der **befohlene
 * Zugriff** (Abruf, Lesebefehl, Suche) mehr als der Werkzeugname; ein Suchtreffer ist keine Öffnung.
 */
export interface QuellSchritt {
  type: string;
  payload: Record<string, unknown>;
}

const ABRUF_WERKZEUGE = /(webfetch|web_fetch|websearch|fetch|browser|browse|navigate|open_url|view_url|http_get)/i;
const SUCH_WERKZEUGE = /(websearch|web_search|search|google|duckduckgo|brave|serp)/i;
const ABRUF_BEFEHL = /\b(curl|wget|http|https|nyx|w3m|lynx)\b/i;
const LESE_BEFEHL = /\b(cat|sed|awk|head|tail|nl|bat|less|more|rg|grep|ag|jq|yq|open|read|pdftotext)\b/;
const URL_MACHTIG = /https?:\/\/[^\s"'`<>()[\]|{}^\\]+/g;
/** Adressen ohne Schema in einer Befehlszeile (`curl 127.0.0.1:7373/api/health`) — gemeint ist http. */
const ADRESSE_OHNE_SCHEMA = /\b(?:localhost|127\.0\.0\.1|[\w-]+(?:\.[\w-]+)+)(?::\d{2,5})?\/[^\s"';&|)]*/i;
const MARKDOWN_LINK = /\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)/g;
const HOECHSTE = 40;

function textes(payload: Record<string, unknown>): string[] {
  const moeglich = [payload.content, payload.output, payload.result, payload.text, payload.details];
  return moeglich.filter((x): x is string => typeof x === "string");
}

function eingabe(payload: Record<string, unknown>): Record<string, unknown> {
  const feld = payload.input ?? payload.args ?? payload.parameters ?? payload;
  return typeof feld === "object" && feld !== null ? feld as Record<string, unknown> : {};
}

function befehl(von: Record<string, unknown>): string {
  const k = von.command ?? von.cmd ?? von.shell ?? von.script;
  return typeof k === "string" ? k : "";
}

function domains(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Adressfelder einer Werkzeug-Eingabe (`url`, `uri`, `href`, `urls`) — die geöffnete Adresse. */
function adessenAusEingabe(von: Record<string, unknown>): string[] {
  const einzeln = ["url", "uri", "href", "link"].map((f) => von[f]).filter((x): x is string => typeof x === "string" && /^https?:\/\//.test(x));
  const gegeben = von.urls ?? von.links;
  const mehrere: unknown[] = Array.isArray(gegeben) ? gegeben : [];
  return [...new Set([...einzeln, ...mehrere.filter((x): x is string => typeof x === "string" && /^https?:\/\//.test(x))])];
}

function pfadAus(von: Record<string, unknown>): string[] {
  const felder = ["file_path", "filePath", "path", "target_file", "notebook_path", "filename", "abs_path"];
  const treffer = felder.map((f) => von[f]).filter((x): x is string => typeof x === "string" && x.trim() !== "");
  return [...new Set(treffer)];
}

/** Pfade aus einem Lesebefehl: der Dateiname nach dem Befehl, kein Suchbegriff. */
function pfadAusBefehl(befehl: string): string[] {
  const treffer: string[] = [];
  for (const zeile of befehl.split(/[;&|\n]+/)) {
    if (!LESE_BEFEHL.test(zeile)) continue;
    for (const wort of zeile.trim().split(/\s+/).slice(1)) {
      if (!/^[\w.~@/+-]{2,}$/.test(wort) || /^[-–]/.test(wort)) continue;
      if (/\.[A-Za-z0-9]{1,6}$/.test(wort) || wort.startsWith("/") || wort.startsWith("~/") || wort.startsWith("./")) treffer.push(wort);
    }
  }
  return [...new Set(treffer)];
}

function inFreigegeben(pfad: string, wurzeln: readonly string[], sitzungOrdner: string): boolean {
  const absolut = pfad.startsWith("/") ? pfad : `${sitzungOrdner.replace(/\/+$/, "")}/${pfad.replace(/^\.?\//, "")}`;
  return wurzeln.some((w) => absolut.startsWith(w.replace(/\/+$/, "")));
}

/**
 * Quellen aus den Schritten einer Antwort. `wurzeln` sind die freigegebenen Ordner des Hubs:
 * nur was darin liegt, darf die Fläche öffnen — der Rest wird genannt, aber nicht verlinkt.
 */
export function quellenAusSchritten(
  schritte: readonly QuellSchritt[],
  wurzeln: readonly string[],
  sitzungOrdner: string,
): ChatQuellen {
  const netz = new Map<string, ChatQuelleNetz>();
  const dateien = new Map<string, ChatQuelleDatei>();
  const geoeffnet = new Set<string>();
  const aufrufe = new Map<string, string>();
  let gezaehlt = 0;

  for (const schritt of schritte) {
    if (schritt.type !== "tool_use" && schritt.type !== "tool_result") continue;
    gezaehlt += 1;
    const payload = schritt.payload ?? {};
    const name = planToolName(payload);
    const rein = eingabe(payload);
    const befehligt = befehl(rein);
    const texte = textes(payload);

    if (schritt.type === "tool_use") {
      const ruftAb = ABRUF_WERKZEUGE.test(name) || ABRUF_BEFEHL.test(befehligt);
      if (ruftAb) {
        const adessen = [
          ...pfadAus(rein).filter((p) => /^https?:\/\//.test(p)),
          ...(befehligt.match(URL_MACHTIG) ?? []),
          ...(befehligt.match(ADRESSE_OHNE_SCHEMA) ?? []).map((ohne) => `http://${ohne}`),
          ...adessenAusEingabe(rein),
          ...texte.flatMap((t) => t.match(URL_MACHTIG) ?? []),
        ];
        for (const url of adessen) {
          geoeffnet.add(url);
        }
      }
      if (name) aufrufe.set(String(payload.id ?? payload.tool_use_id ?? `${gezaehlt}`), name);
      for (const pfad of [...pfadAus(rein), ...pfadAusBefehl(befehligt)]) {
        if (netz.has(pfad)) continue;
        dateien.set(pfad, { pfad, name: pfad.replace(/\/+$/, "").split("/").pop() ?? pfad, offnenErlaubt: inFreigegeben(pfad, wurzeln, sitzungOrdner) });
      }
    }

    // Suchtreffer: Adressen im Ergebnis eines Suchwerkzeugs — genannt, aber nicht als Öffnung.
    const aufgerufen = schritt.type === "tool_result"
      ? aufrufe.get(String(payload.tool_use_id ?? payload.toolUseId ?? payload.id ?? "")) ?? ""
      : name;
    const sucht = SUCH_WERKZEUGE.test(name) || SUCH_WERKZEUGE.test(aufgerufen) || SUCH_WERKZEUGE.test(befehligt);
    for (const text of texte) {
      for (const url of text.match(URL_MACHTIG) ?? []) {
        if (ABRUF_WERKZEUGE.test(name) || geoeffnet.has(url)) continue;
        if (!netz.has(url)) netz.set(url, { url, domain: domains(url), grund: sucht ? "suchtreffer" : "geoeffnet", titel: "" });
      }
      for (const treffer of text.matchAll(MARKDOWN_LINK)) {
        const [, titel, url] = treffer;
        if (!url) continue;
        netz.set(url, { url, domain: domains(url), grund: sucht ? "suchtreffer" : "geoeffnet", titel: titel ?? "" });
      }
    }
  }

  for (const url of geoeffnet) {
    const vorhanden = netz.get(url);
    netz.set(url, { ...(vorhanden ?? { url, domain: domains(url), titel: "" }), grund: "geoeffnet" });
  }
  for (const url of netz.keys()) dateien.delete(url);

  return {
    netz: [...netz.values()].slice(0, HOECHSTE),
    unterlagen: [...dateien.values()].slice(0, HOECHSTE),
    vollstaendig: false,
    schritte: gezaehlt,
  };
}
