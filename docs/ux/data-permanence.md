# UX Principle: Data Permanence & The "HNDL" Risk

## The Federated Reality
In a centralized cloud, "Delete" is a command given to a single server. In Neusnet, "Unpublishing" is a **state broadcast** to a federation.

The **Harvest Now, Decrypt Later (HNDL)** Risk: Once a file hash is published and mirrored by an edge node, you have lost physical control over that copy. Even if you "Unpublish" it today, a malicious or archival mirror may retain the data forever.

---

## 1. UX Requirement: Informed Consent
All User must treat the `publish` action as a high-stakes event.

### CLI Disclosure
When running `neus publish`, the user must be presented with an explicit warning if new buckets are being exposed for the first time:
> "⚠️ Mirrored content cannot be forcibly deleted from the federation. Once mirrored, these files are outside your direct control. Proceed?"

### Mirroring Responsibility
Users hosting edge nodes (`neus mirror`) must be educated that they are now "Custodians" of the content. They are not just caching data; they are providing the protocol's durability.

---

## 2. Preventing "Accidental Leakage"
To minimize the risk of sensitive data entering the federation:

1. **Explicit Scoping**: Users should be encouraged to publish specific folders rather than entire home directories.
2. **The `.neusignore` Standard**: UI tools must provide clear feedback on which files are being ignored to prevent leaking `.env` files or private keys.
3. **Dry-Run Visualization**: Before final signing, the UI should show a "Federation Projection"—a summary of exactly how many files and what volume of data will become permanent.

---

## 3. Local Data Reclamation (The CLI Escape Hatch)
While you cannot force a *peer* to delete data, the Neusnet protocol empowers the node operator via the **CLI-based Orphan Audit**.

In keeping with the **Autonomous Node** philosophy, the **Gateway UI remains a read-only portal** for visualizing the current Merkle-DAG state. Administrative power over the physical disk is restricted to the local CLI.

**Operational Flow:**
- **The Audit**: The operator uses CLI commands (e.g., `neus status --orphans`) to inspect the `orphans.json` ledger.
- **The Choice**: Management of the local CAS pool is a conscious act. The operator audits orphans and manually executes reclamation commands to prune stale blobs from their disk.
- **Separation of Concerns**: The Gateway UI is never used for deletion or "unpublishing." It simply stops reflecting content once it is removed from the signed Merkle-DAG, while the CLI handles the physical cleanup of the underlying blobs.

> [!NOTE]
> **Status**: Orphan tracking is active in the `orphans.json` ledger. The CLI interface for interactive orphan pruning is currently under development to ensure users have a safe, step-by-step way to reclaim storage without accidentally corrupting active mirrors.

## Summary for Users
> "If you don't want the world to have it forever, do not publish it to the federation."
