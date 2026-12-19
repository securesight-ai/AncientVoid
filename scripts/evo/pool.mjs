// GiB. Only credit resident private pages, never swap or reclaimable file cache.
export function plan(available, resident, running, needed) {
  let budget = Math.min(44, available + resident - 16);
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
