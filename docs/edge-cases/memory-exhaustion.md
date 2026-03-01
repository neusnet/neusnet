# Edge Case: Multi-Gigabyte Blob Memory Exhaustion

## The Scenario
A resource-constrained node (e.g., a Raspberry Pi with 512MB RAM) attempts to mirror a large dataset containing multi-gigabyte ISOs or video files. The peer sending the data is on a high-speed fiber connection, while the local node is writing to a slow SD card.

## The Problem: "Buffer Pile" (Backpressure)
In standard I/O implementations (like a naive `Bun.write(response)`), the runtime attempts to be as fast as possible. If the network interface receives data at 100MB/s but the SD card can only write at 20MB/s, the difference (80MB/s) begins to pile up in the system's RAM.

Within seconds, the 512MB of RAM is consumed by "pending write buffers," and the Operating System’s OOM (Out-of-Memory) Killer terminates the Neusnet process (`Killed`).

## The Solution: O(1) Memory Model
Neusnet implements a **Backpressure-Aware I/O Loop** to ensure that RAM usage remains constant regardless of whether the file is 1MB or 100GB.

### 1. Manual Chunked Flushing
Instead of delegating the stream to a high-level helper, the `downloadBlob` function (in `src/core/mirror.ts`) uses a manual chunked loop:
- It reads a small chunk (e.g., 64KB) from the network.
- It writes the chunk to the file writer.
- **CRITICAL**: It calls `writer.flush()`, which blocks the loop until the kernel confirms the data has been physically handed off to the disk controller.

This creates "Backpressure" that travels all the way back to the sending peer, effectively slowing down the network download to match the local disk’s write speed.

### 2. Guarded Heap Monitoring
The daemon runs a background `Memory Monitor` that tracks `heapUsed`. If memory usage exceeds 80% of the nodes configured limit (e.g., `BUN_JSC_maxHeapSize`), the node triggers a **Synchronous Garbage Collection** (`Bun.gc(true)`). This aggressively reclaims memory mid-transfer if the VFS indexing or watcher events are consuming too much overhead.

### 3. Iterative (O(1) Stack) Syncing
Recursive directory walking is replaced with an iterative **Queue-based BFS**. This prevents `Stack Overflow` errors when mirroring deeply nested directory structures (e.g., node_modules or backup trees), ensuring the memory footprint of the *process* of syncing is as lightweight as the *data* storage.

## Practical Constraints
- **Disk Speed Bottleneck**: The sync speed will never exceed the physical write speed of the storage medium.
- **CPU Overhead**: The overhead of calculating SHA-256 hashes during transfer is minimized by using Bun's native optimized crypto bindings.

## Related Code
- `src/core/mirror.ts` -> `downloadBlob` (Backpressure Logic)
- `src/server/daemon.ts` -> `startMemoryMonitor` (High Pressure Safeguard)
- `src/core/config.ts` -> `getMemoryLimit` (Auto-detection of resource constraints)
