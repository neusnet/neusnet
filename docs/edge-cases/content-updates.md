# Edge Case: Content Updates & State Reconciliation

## The Scenario
A publisher updates an existing file (e.g., `report.docx`).
1. The binary content changes, generating a new hash (`SHA-B`).
2. The publisher runs `neus publish`, which updates the signed manifest.
3. The mirror (client) fetches the updated manifest.

**The Question**: How does the client handle the transition from the old version (`SHA-A`) to the new version (`SHA-B`) at the same virtual path?

---

### 1. The Observation: Discovering the Change
Before a client can swap the file, it must discover that a change has occurred.
- **Manual Mirroring**: The user runs `neus mirror domain.com` again. The client fetches the manifest, hashes the content block, and sees that it differs from the locally cached manifest.
- **Poll-and-Fetch (Planned)**: The daemon periodically fetches `/.well-known/neusnet/domains/<domain>/manifest.json`. If the Merkle root hash (or the signature) has changed, a reconciliation cycle is triggered automatically.

---

## 2. The Atomic "Virtual Swap"
Because Neusnet uses a **Virtual Filesystem (VFS)** bridge, the transition is naturally atomic.
- In the new manifest, the path `/docs/report.docx` now points to `SHA-B`.
- The moment the client rebuilds the VFS (or the daemon reloads its context), the symbolic link or virtual mapping is updated.
- Users accessing the file via the Gateway or the `virtual/` folder will immediately see the new version.

---

## 2. The "Safety Net": Hash Persistence
Unlike traditional web servers where the old file is overwritten and lost, Neusnet’s **Content-Addressed Pool** ensures the old version remains safe:
- **Zero-Overwrite**: `SHA-B` is written to a new location in the pool (`/pool/sha256/b/b/...`).
- **Orphanage**: The old version (`SHA-A`) is still on the disk. It is no longer referenced by the manifest, so it is automatically moved to the **Orphan Ledger** (see `orphans.md`).

---

## 3. Reconciliation Strategies (The User Choice)

Depending on the client implementation, several strategies can be employed when an update is detected:

### A. Transparent Update (Current v1.0 Default)
The client downloads the new hash and updates the VFS. The old version becomes an orphan. The user is "silently" kept up to date, but the old version is preserved in the pool for auditing later.

### B. Versioning & Backups (Proposed)
If a user marks a domain as "High Importance," the client can perform a proactive backup:
1. Detect that `/path/file.ext` hash is changing.
2. Before updating the VFS, copy the old version from the pool to a `backups/` or `history/` directory structured by timestamp.
3. This transforms Neusnet from a simple mirror into a local version-control archive.

### C. The "Merge" Question
Because Neusnet is a **Sovereign Distribution** protocol (one authoritative signer), there is no "merging" of binary data in the Git sense. The publisher's version is the "Truth."
- If a user has manually modified a file in their `virtual/` folder, the next VFS sync will safely "overwrite" the symlink to point to the official publisher's version again.
- Their local manual changes are **not lost** (if they saved them as new files), but they are decoupled from the official path.

---

## 4. Why Not Binary Diffing?
While protocols like `rsync` use binary diffing to save bandwidth, Neusnet prioritizes **Integrity**.
- A partial update/patch would require verifying the "Final" state of the file after patching.
- In v1.0, the full new blob is downloaded to ensure the Merkle-DAG integrity is $100\%$ verifiable at every step.
- Bandwidth concerns are mitigated by Neusnet's **Deduplication**: identical sub-trees or identical files across different paths/domains are never downloaded twice.

---

## Summary for Users
> "An update in Neusnet is an **Atomic Swap**. You always see the latest version at the official path, but the old version is never 'deleted' without your consent—it is simply moved to your local audit ledger where you can choose to keep it forever or reclaim the space."
