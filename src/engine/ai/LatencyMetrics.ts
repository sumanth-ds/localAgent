export function calculatePercentile(samples: readonly number[], percentile: number): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const normalized = Math.min(1, Math.max(0, percentile));
  return sorted[Math.max(0, Math.ceil(normalized * sorted.length) - 1)];
}
