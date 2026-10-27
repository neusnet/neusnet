import { existsSync } from "fs";
import { appendFile, mkdir } from "fs/promises";
import { dirname } from "path";

/**
 * Samples heap and RSS every `intervalMs` and keeps the peaks.
 * A short spike between two samples is missed; the caller's container
 * `memory.peak` is the cross-check for that.
 */
export function startMemorySampler(intervalMs = 100) {
  const startedAt = performance.now();
  let peakHeap = 0, peakRss = 0;
  const sample = () => {
    const m = process.memoryUsage();
    if (m.heapUsed > peakHeap) peakHeap = m.heapUsed;
    if (m.rss > peakRss) peakRss = m.rss;
  };
  sample();
  const timer = setInterval(sample, intervalMs);
  timer.unref(); // never keeps the process alive
  return {
    stop() {
      clearInterval(timer);
      sample();
      return { durationMs: performance.now() - startedAt, peakHeap, peakRss };
    },
  };
}

/**
 * Appends one CSV line to `file`. The header (the row's keys) is written only
 * when the file doesn't exist yet, so repeated runs share one file.
 */
export async function appendMetricsRow(file: string, row: Record<string, string | number>) {
  const lines: string[] = [];
  if (!existsSync(file)) {
    await mkdir(dirname(file), { recursive: true });
    lines.push(Object.keys(row).join(","));
  }
  lines.push(Object.values(row).join(","));
  await appendFile(file, lines.join("\n") + "\n");
}
