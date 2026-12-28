// GiB. Zwei Größen begrenzen den Pool: der Grafikspeicher, den der Kernel noch
// vergibt (`free`, über alle Programme hinweg — kfd.mjs), und der Arbeitspeicher
// mit Reserve. Eigene Modelle zählen mit dem, was sie belegen (`used`), und halten
// bis zu ihrem `limit` frei.
// `protectRecent` (Chat-Anfragen): Das zuletzt benutzte unbenutzte Modell bleibt
// geladen — ein Modellwechsel läuft nur über den expliziten Pfad (/warm, also
// Mensch oder AncientVoid-Dropdown), nicht implizit durch eine Chat-Anfrage.
// Explizite Starts weichen ältestes zuerst, das zuletzt benutzte zuletzt.
export function plan(free, available, running, needed, pressure, { protectRecent = false } = {}) {
  // PSI full measures time when all runnable work stalls on memory.
  const full = /^full avg10=(\d+(?:\.\d+)?) avg60=(\d+(?:\.\d+)?) /m.exec(
    pressure,
  );
  if (!full) return null;
  // Host PSI also includes unrelated kernel work. Keep an extra 16 GiB
  // under sustained stalls even when MemAvailable counts mapped files.
  const reserve = Number(full[1]) >= 10 && Number(full[2]) >= 10 ? 32 : 16;
  const used = running.reduce((sum, w) => sum + w.used, 0);
  if (![free, available, used].every(Number.isFinite)) return null;
  // Gesamtpool 96 GiB; die Planwerte je Modell stehen im Katalog.
  let budget = Math.min(96, available + used - reserve, free + used);
  for (const worker of running) budget -= worker.limit;
  const idle = running
    .filter((worker) => !worker.busy)
    .sort((a, b) => (a.last ?? 0) - (b.last ?? 0));
  const recent = protectRecent ? idle.at(-1) : undefined;
  const victims = [];
  for (const worker of idle) {
    if (budget >= needed) break;
    if (worker === recent) continue;
    victims.push(worker);
    budget += worker.limit;
  }
  return budget >= needed ? victims : null;
}
