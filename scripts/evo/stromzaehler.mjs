// Der Stromzähler (EPIC-P131 T131.5, ADR-0184 §6): misst an den bereits zeilenweise zerlegten Stücken
// einer Antwort, was die Seite je Antwort braucht — Zeit bis zum ersten Stück, Zahl der Stücke, Dauer,
// Schluss und die `usage` der Engine, wo sie sie meldet. Er puffert nicht, ändert den Strom nicht und
// kennt den Pool nicht: Jede Weiterleitung kann ihn nutzen (Stufe 2 der Stufenleiter).
//
// Ein „Stück“ ist ein SSE-Stück mit Inhalt: Text, Denken (`reasoning_content`) oder ein Werkzeugaufruf.
// Leere Stücke (nur `finish_reason`, nur `usage`, `[DONE]`) zählen nicht. Stücke sind keine Token: Heißt
// die Einheit „Stücke/s“, meldet die Engine keinen Token-Zähler (ADR-0184 §6, AC-P131-21).

const inhalt = (v) => typeof v === "string" && v.length > 0;
const zahl = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Sieht ein Stück Inhalt, Schluss oder usage nach; null, wenn es keine Daten trägt. */
function sieh(j, z, jetzt) {
  const wahl = j?.choices?.[0];
  const delta = wahl?.delta ?? wahl?.message;
  if (delta) {
    const hat =
      inhalt(delta.content) ||
      inhalt(delta.reasoning_content) ||
      inhalt(delta.reasoning) ||
      (Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) ||
      delta.function_call != null;
    if (hat) {
      z.stuecke++;
      if (z.tFirst == null) z.tFirst = jetzt();
    }
  }
  if (typeof wahl?.finish_reason === "string") z.finish = wahl.finish_reason;
  if (j.usage && typeof j.usage === "object") {
    z.ausgabeToken = zahl(j.usage.completion_tokens);
    z.eingabeToken = zahl(j.usage.prompt_tokens);
  }
}

/**
 * `jetzt` liefert Millisekunden; Tests geben ihre Uhr mit. `z` ist die Zeile, wie sie in der Tafel steht.
 */
export function stromzaehler({ jetzt = Date.now } = {}) {
  const z = { t0: jetzt(), tFirst: null, stuecke: 0, eingabeToken: null, ausgabeToken: null, finish: null, tEnd: null, schluss: false };
  return {
    z,
    /** Vollständige Zeilen eines Stromstücks (wie `toolNames().push()` sie liefert); ein Körper ohne Strom
     * kommt hier als eine Zeile, die mit `{` beginnt. */
    text(stück) {
      for (const zeile of stück.split("\n")) siehZeile(zeile, z, jetzt);
    },
    /** Ein Körper ohne Strom: die ganze Antwort als ein JSON. */
    koerper(text) {
      try {
        sieh(JSON.parse(text), z, jetzt);
      } catch {
        // kein JSON: nichts zu zählen
      }
    },
    /** Das Ende der Antwort, ganz oder abgebrochen; `finish` gilt, wenn der Strom keinen nannte. */
    ende(finish) {
      z.tEnd = jetzt();
      if (!z.finish) z.finish = finish;
      return z;
    },
  };
}

function siehZeile(zeile, z, jetzt) {
  if (zeile.startsWith("data: ")) {
    const body = zeile.slice(6).trim();
    if (body === "[DONE]") {
      z.schluss = true;
      return;
    }
    if (body[0] !== "{") return;
    let j;
    try {
      j = JSON.parse(body);
    } catch {
      return;
    }
    sieh(j, z, jetzt);
    return;
  }
  if (zeile[0] !== "{") return;
  let j;
  try {
    j = JSON.parse(zeile);
  } catch {
    return;
  }
  sieh(j, z, jetzt);
}

/**
 * Trennt den `usage`-Schluss einer Engine aus dem Strom (ein Stück ohne `choices`, nur Zähler): Er geht in
 * den Zähler, nicht an das Werkzeug — die Harnesses sollen denselben Strom sehen wie ohne die Option.
 * Alles andere bleibt bytegleich.
 */
export function ohneUsageSchluss(text, zählen) {
  // Erst alles zählen — auch den usage-Schluss, er trägt die Token der Engine —, dann ihn abtrennen.
  zählen(text);
  if (!text.includes('"usage"')) return text;
  return text.replace(/^data: (\{[^\n]*\})\n/gm, (ganz, json) => {
    let stück;
    try {
      stück = JSON.parse(json);
    } catch {
      return ganz;
    }
    return Array.isArray(stück.choices) && stück.choices.length === 0 && stück.usage && typeof stück.usage === "object" ? "" : ganz;
  });
}

/** Die Zeile für die Tafel: Sekunden statt Millisekunden, `null`, wo nichts gemessen wurde. */
export function antwortZeile(z, id) {
  return {
    id,
    at: new Date(z.tEnd ?? z.t0).toISOString(),
    dauerS: ((z.tEnd ?? z.t0) - z.t0) / 1000,
    erstesNachS: z.tFirst == null ? null : (z.tFirst - z.t0) / 1000,
    stuecke: z.stuecke,
    eingabeToken: z.eingabeToken,
    ausgabeToken: z.ausgabeToken,
    finish: z.finish,
  };
}
