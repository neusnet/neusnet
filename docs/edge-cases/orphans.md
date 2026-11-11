# The Orphan Problem & Audit

> **Status:** Partly built. `neus gc` keeps the orphan ledger and audits or prunes (`--prune`); see [garbage collector](../architecture/garbage-collector.md). Not built: Preserve, Trace and the `neus orphans` command.

In a traditional web model (like HTTP/FTP), when a publisher deletes a file, it vanishes from the network. The user has no say in the matter.

In Neusnet, because of **Content Addressing**, a distinction exists between **Unpublishing** (the publisher's decision) and **Deletion** (the user's decision).

---

## 1. What is an "Orphan"?

An **Orphaned Blob** is a piece of data physically present in a user's local `pool` (warehouse) that is no longer referenced by any of the user's subscribed **Manifests** (maps).

This happens when:
1.  A publisher updates their manifest and removes a file.
2.  A user unsubscribes from a domain, leaving the downloaded data behind.

---

## 2. The Philosophy of the Ledger

In Neusnet, the client software does not silently or automatically delete orphaned data. Instead, it maintains an **Orphan Ledger** (`orphans.json`).

The ledger records the "Trace" of the data:
- **Hash**: The filename in the pool.
- **Last Known Path**: Where it used to live (e.g., `docs/secret_report.pdf`).
- **Original Publisher**: Which domain it came from.
- **Timestamp**: When it became an orphan.

---

## 3. The User's Three Rights (The Audit)

Once a file is identified as an orphan, the user chooses its fate through an **Audit Tool**:

### I. Reclaim (Delete)
The user chooses to free up disk space. The client deletes the physical file from the `pool` and removes the entry from the ledger.
- *Use Case*: "I don't need these cached assets from an old website anymore."

### II. Preserve (Backup)
The user chooses to "adopt" the orphan. The data is moved (or tagged) into a local **Personal Archive**. It is no longer subject to automated cleanup and remains accessible to the user even if the original publisher disappears from the internet.
- *Use Case*: "The publisher tried to delete this historic document/article, but I am keeping my own copy."

### III. Trace (Dismiss)
The user chooses to clear the record of the orphan from the ledger. The system then performs a "Smart Clear":
- **If no other manifests use the file**: The physical file is deleted from the `pool` to reclaim space.
- **If other manifests still use the file**: Only the orphan record is removed. The file remains in the `pool` to serve the other domains.
- *Use Case*: "I've acknowledged that this was removed; get it out of my audit list."

---

## 4. The Shared Hash Nuance

Because Neusnet uses **Content Addressing**, the same file (e.g., a common library or a licensed image) might be used by multiple domains.

1.  **Domain A** and **Domain B** both reference `hash: abc123`.
2.  **Domain A** removes the file. It appears in the **Orphan Ledger** for Domain A.
3.  **Domain B** still needs the file.

**The Rule**: The `neus orphans clear` command must always check for "Live References" before deleting a physical file from the pool. This ensures that cleaning up an orphan from one site never breaks another site.

---

## 5. Technical Implementation Flow

1.  **Reconciliation**: Upon fetching a new version of `neusnet.json`, the client performs a `diff` between the `Manifest_Old` and `Manifest_New`.
2.  **Identification**: Any `hash` present in `Old` but absent in `New` is flagged.
3.  **Cross-Reference**: The client checks if any *other* subscribed manifests use that same `hash`.
4.  **Ledgering**: If no other manifest uses the hash, it is added to the **Orphan Ledger**.
5.  **Notification**: The user is notified (or the tool is updated) to show that new orphans are available for auditing.

---

## 6. Conclusion: Publisher vs. Operator

- **Publisher Jurisdiction**: The publisher has the right to decide what is "Official" on their domain by updating their manifest.
- **Operator Control**: The user decides what stays on their hardware.

The Orphan Ledger respects both.
