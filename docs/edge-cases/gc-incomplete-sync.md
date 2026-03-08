# Edge Case: The "Destructive Reaper" (GC during Incomplete Sync)

## The Scenario
A node operator initiates a mirror of a massive remote domain (e.g., 100,000 files). The `neus mirror` command is interrupted or is still in progress, meaning only a fraction of the Directory Indices and File Blobs have been persisted to the local pool.

Before the sync completes, the operator runs `neus gc --prune`.

## The Problem: The Merkle Blind Spot
During the **Mark Phase**, the Garbage Collector walks the Merkle-DAG starting from the manifest.

1.  The GC reaches **Directory Index A**.
2. **Directory Index A** has not been downloaded yet (it is missing from the pool).
3. The GC cannot "see" inside **Directory Index A**. It treats this branch as terminated.
4. **File B** (which is referenced inside Directory A) *has* already been downloaded.
5. Because the GC couldn't see the link from A to B, **File B** is not added to the **Live Set**.

## The Impact: Data Corruption
During the **Sweep Phase**, the system identifies **File B** as an orphan because it lacks a path of references from a known root. The system unlinks (deletes) **File B**.

When the user later resumes the mirror sync, the protocol assumes **File B** is already present (based on its hash). However, the file has been "reaped." This results in a corrupted local state where the Merkle-DAG points to non-existent physical data.

## The Solution: State Parity Enforcement
To mitigate this risk, the Neusnet GC implements **State Parity Sensing**:

- **Visibility Tracking**: The `markhashes` utility returns a parity status. If any required structural node (Directory Index) is missing during traversal, the entire Mark Phase is flagged as `incomplete`.
- **Atomic Safety Block**: If `isComplete` is false, the GC identifies that it has "blind spots." In this state, the system **must** refuse a `--prune` operation unless the operator acknowledges the risk with an explicit override (e.g., `--allow-incomplete`).

This ensures that the Garbage Collector remains a tool for storage optimization rather than an accidental agent of data loss.
