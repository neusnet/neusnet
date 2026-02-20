# Mirror Storage Architecture: Isolated Pools

This document outlines the decision and implementation details for how Neusnet distinguishes between local content (Source) and external content (Mirrors).

---

## 1. The Dual-Isolated Pool Strategy

Neusnet uses a "Guest House" model for storage. Every Edge Server maintains a strict separation between the files it publishes (Origin) and the files it mirrors for other domains (Guests).

### Physical Path Map
```bash
~/neus/
├── pool/                        # ORIGIN POOL (Your Identity)
│   └── sha256/                  # Content YOU have published
│       └── ab/cd/ef/...         # Sharded blobs
│
└── mirror/                       # MIRROR ROOMS (Your Cooperation)
    └── mirrored.example/         # Tenant Isolation for External Domain
        ├── neusnet.manifest.json # Local manifest cache
        └── pool/                 # MIRROR POOL (Isolated from Origin)
            └── sha256/           # Sharded blobs for THIS guest only
                └── xy/zw/k7/...
```

---

## 2. Terminology

| Component | Path | Ownership |
| :--- | :--- | :--- |
| **Origin Pool** | `~/neus/pool/` | **Publisher Sovereignty**. Files owned and signed by the node operator. |
| **Mirror Pool** | `~/neus/mirror/<domain>/pool/` | **Mirror Autonomy**. Files hosted for others, isolated per tenant. |

---

## 3. Technical Rationale: Why Isolate?

### A. Non-Contamination (Publisher Safety)
When you run `neus publish`, the CLI only looks at your **Origin Pool**. By keeping mirror data in a separate folder, there is zero risk of your node accidentally publishing or signing someone else's files as your own.

### B. Deterministic Cleanup
In shared storage (like IPFS), data is "globally smeared." To delete a mirrored domain, you need a complex Garbage Collector to find which bits belong to which manifest.
- **In Neusnet**: Deleting `~/neus/mirror/mirrored.example/` immediately and physically reclaims every byte associated with that domain. No "Ref-Counting" database is required.

### C. Forensic Transparency
An Edge Server operator can use standard tools (`du -sh ~/neus/mirror/*`) to audit exactly how much disk space each "Guest" domain is consuming. No specialized protocol-aware tools are needed to monitor storage health.

---

## 4. The Sharding Convention

While the pools are isolated, they both follow the same **Inner Sharding Standard**:
- Path: `.../pool/sha256/XX/YY/ZZ/HASH`
- Reason: Uniform performance. Whether the file is yours or a guest's, it is stored in a way that prevents directory performance bottlenecks (sharding the first 6 characters of the hash).

---

## 5. Summary

Neusnet prioritizes **System Predictability** over absolute bit-efficiency. Storing a duplicate file twice (once in Origin and once in a Mirror) is a deliberate choice—the "Tax for Sovereignty"—that ensures the node remains lean, audit-friendly, and easy to maintain. 🛡️⚓️
