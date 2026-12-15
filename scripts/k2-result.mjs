export function evaluateFrames(emittedAt, renderedAt, measurementStart, measurementEnd, budget) {
  const lags = [];
  let warmup = 0;
  let missing = 0;
  let invalid = 0;
  for (const [seq, emit] of emittedAt) {
    if (!Number.isFinite(emit)) invalid++;
    else if (emit < measurementStart) warmup++;
    else if (emit < measurementEnd) {
      const render = renderedAt[seq];
      if (render === undefined) missing++;
      else if (!Number.isFinite(render) || render < emit) invalid++;
      else lags.push(render - emit);
    }
  }
  lags.sort((a, b) => a - b);
  const n = lags.length;
  const median = n ? lags[Math.floor(n / 2)] : "n/a";
  const p95 = n ? lags[Math.min(n - 1, Math.floor(n * 0.95))] : "n/a";
  const max = n ? lags[n - 1] : "n/a";
  const min = n ? lags[0] : "n/a";
  const over = lags.filter((l) => l > budget);

  return { n, min, median, p95, max, over, warmup, missing, invalid, pass: n > 0 && !missing && !invalid && !over.length };
}
