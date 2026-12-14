export function Hero({ wert, einheit, label, unterzeile }: { wert: string; einheit: string; label: string; unterzeile?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {wert}
        {einheit ? <small> {einheit}</small> : null}
      </dd>
      {unterzeile ? <small>{unterzeile}</small> : null}
    </div>
  );
}

/** Zeilen ohne Messwert fallen weg — eine Karte aus lauter „—“ ist kein Befund. */
export function nurMesswerte(paare: Array<[string, string]>): Array<[string, string]> {
  return paare.filter(([, wert]) => wert !== "—" && !wert.startsWith("— "));
}

export function Werte({ paare, klassen, versteckeLeere }: { paare: Array<[string, string]>; klassen?: string; versteckeLeere?: boolean }) {
  // Nicht gemeldete Felder verschwinden ganz statt als "—"-Stapel zu stehen: eine
  // fehlende Zeile ist ehrlicher als eine Zeile, die Nachlosigkeit suggeriert (K9).
  if (versteckeLeere) paare = paare.filter(([, wert]) => wert !== "—" && !wert.startsWith("— "));
  return (
    <dl className={"inference-werte" + (klassen ? ` ${klassen}` : "")}>
      {paare.map(([name, wert]) => (
        <div>
          <dt>{name}</dt>
          <dd>{wert}</dd>
        </div>
      ))}
    </dl>
  );
}
