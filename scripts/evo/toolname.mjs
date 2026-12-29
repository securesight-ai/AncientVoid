// Muse Glimmer schreibt den Empfänger mit Namensraum, wie das Beispiel seiner Chat-Schablone
// („example_tool_name_1.example_function_name_1“): „to=bash.bash“ statt „to=bash“, je nach Prompt
// in acht von acht Aufrufen (29.12.2026). loom-serve führt den Empfänger unverändert, und pi kennt
// nur „bash“. Der letzte Teil hinter dem Punkt ist die Funktion — aber nur, wenn die Anfrage kein
// Werkzeug des ganzen Namens führt und dieses Ende kennt. Sonst bleibt der Name, und der Harness
// meldet ihn weiter als unbekannt.
const plain = (name, known) => {
  const end = name.slice(name.lastIndexOf(".") + 1);
  return known.has(name) || !known.has(end) ? name : end;
};

// Benennt die Aufrufe eines Stücks um: eine Stromzeile („data: {…}“) oder ein Körper ohne Strom.
// Was sich nicht ändert, geht unverändert weiter.
function renamed(text, known, names) {
  const sse = text.startsWith("data: ") ? "data: " : "";
  const body = text.slice(sse.length).trim();
  if (body[0] !== "{") return text;
  let piece;
  try {
    piece = JSON.parse(body);
  } catch {
    return text;
  }
  let changed = false;
  for (const { delta, message } of piece.choices ?? []) {
    for (const call of [
      ...(delta?.tool_calls ?? []),
      ...(message?.tool_calls ?? []),
    ]) {
      const name = call.function?.name;
      if (typeof name !== "string") continue;
      const to = plain(name, known);
      if (to === name) continue;
      names.add(`${name} -> ${to}`);
      call.function.name = to;
      changed = true;
    }
  }
  return changed
    ? sse + JSON.stringify(piece) + (text.endsWith("\n") ? "\n" : "")
    : text;
}

/** Liest die Werkzeugnamen einer Antwort an der Werkzeugliste der Anfrage. `push` nimmt Stromstücke
 * und gibt die fertigen Zeilen zurück, `end` den Rest; `names` sammelt, was umbenannt wurde. */
export function toolNames(known) {
  const names = new Set();
  let pending = "";
  const lines = (text) =>
    text
      .split(/(?<=\n)/)
      .map((line) => renamed(line, known, names))
      .join("");
  return {
    names,
    push(text) {
      const all = pending + text;
      const cut = all.lastIndexOf("\n");
      pending = cut < 0 ? all : all.slice(cut + 1);
      return cut < 0 ? "" : lines(all.slice(0, cut + 1));
    },
    end() {
      const last = lines(pending);
      pending = "";
      return last;
    },
  };
}
