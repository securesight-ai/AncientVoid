// GiB. Only credit resident private pages, never swap or reclaimable file cache.
export function plan(available, resident, running, needed, pressure) {
  // PSI full measures time when all runnable work stalls on memory.
  const full = /^full avg10=(\d+(?:\.\d+)?) avg60=(\d+(?:\.\d+)?) /m.exec(
    pressure,
  );
  if (!full) return null;
  // Host PSI also includes unrelated kernel work. Keep an extra 16 GiB
  // under sustained stalls even when MemAvailable counts mapped files.
  const reserve = Number(full[1]) >= 10 && Number(full[2]) >= 10 ? 32 : 16;
  // Gesamtpool 96 GiB; die Planwerte je Modell sind die Messungen vom
  // 23.12.2026 (docs/messlauf/2026-12-23-evo-modellvergleich-spezial-engines.md).
  let budget = Math.min(96, available + resident - reserve);
  for (const worker of running) budget -= worker.limit;
  const victims = [];
  for (const worker of running) {
    if (budget >= needed) break;
    if (!worker.busy) {
      victims.push(worker);
      budget += worker.limit;
    }
  }
  return budget >= needed ? victims : null;
}
