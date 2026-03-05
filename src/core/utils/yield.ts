/**
 * Protocol Utility: Event Loop Resilience
 * --------------------------------------
 * Provides standardized yielding logic to prevent event loop starvation
 * while maintaining O(1) memory safety via GC hints.
 *
 * This utility addresses the architectural differences between multi-threaded
 * environments (like PHP) and the single-threaded Event Loop of JavaScript/Bun.
 */

import { getMemoryLimit } from "../config";

/**
 * Standard protocol yield: Puts task at the end of the event loop queue
 * and hints the Garbage Collector to reclaim processed resources.
 *
 * If memory pressure is high (>75% of allowed heap), it triggers a
 * blocking synchronous GC to ensure O(1) memory safety is maintained.
 */
export async function protocolYield(): Promise<void> {
  // Puts task at the end of the event loop queue, allowing other tasks to run
  // This is important for long running tasks that would otherwise block the event loop
  await new Promise(resolve => setTimeout(resolve, 0));

  // Check memory pressure
  const limit = getMemoryLimit();
  const heapUsed = process.memoryUsage().heapUsed;

  // If memory pressure is high, force a synchronous GC
  if (heapUsed > limit * 0.75) {
    Bun.gc(true);
  } else {
    // Normal hint (asynchronous)
    Bun.gc(false);
  }
}

let globalYieldCount = 0;

/**
 * Yields periodically based on a counter (e.g., number of directory entries).
 * Useful for massive loops over many small items.
 * uses a global counter to ensure consistency across recursive calls.
 */
export async function yieldEvery(_count: number, threshold: number = 100): Promise<void> {
  globalYieldCount++;
  if (globalYieldCount % threshold === 0) {
    await protocolYield();
  }
}

/**
 * Yields periodically based on accumulated data size (e.g., streaming blobs).
 * Useful for high-throughput I/O.
 *
 * @returns The new lastYieldTotal if a yield occurred, otherwise the original lastYieldTotal.
 */
export async function yieldEverySize(currentTotal: number, lastYieldTotal: number, thresholdBytes: number = 10 * 1024 * 1024): Promise<number> {
  if (currentTotal - lastYieldTotal > thresholdBytes) {
    await protocolYield();
    return currentTotal;
  }
  return lastYieldTotal;
}
