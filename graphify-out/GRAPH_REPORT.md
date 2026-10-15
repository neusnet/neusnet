# Graph Report - neusnet  (2026-10-14)

## Corpus Check
- 182 files · ~319,323 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 16 file(s) not represented in the graph (top: .conf 7, (none) 6, .lock 1)

## Summary
- 794 nodes · 2142 edges · 44 communities (22 shown, 22 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 108 edges (avg confidence: 0.85)
- Token cost: 465,988 input · 0 output

## Community Hubs (Navigation)
- CLI Commands & GC
- Determinism & Signing Policy
- Gateway & RFC 5987
- Agent Memory Notes
- Edge Cases War Log
- Daemon, Config & Publish
- Logging & Process Mgmt
- FlatBuffers Generated Code
- Hashing & Subscriptions
- Package Manifest
- Contributor Workflow & CI
- TypeScript Config
- Storage & Encryption Design
- Technical Spec & Identity
- Binary Index Protocol
- Garbage Collector Design
- Docker Lab Scenarios
- Hydra Persistence & Risks
- Canonical Serialization
- Mirror Storage & VFS
- Manifesto & IPv6 Vision
- Data Permanence UX
- Lab Vocaloid Nodes
- Merkle-DAG Evolution
- Port Strategy
- README CAS Summary
- Logo (Full Size)
- Logo
- Bun Scheduler Types
- PR Title Conventions
- Lab Throttle Peers
- Docker Entrypoint
- Edge Mirror Cooperation
- Selective Mirroring
- Text Module Types
- Known Issues Index
- Stateless HTTP Fetching
- Logo Symbolism

## God Nodes (most connected - your core abstractions)
1. `getPoolPath()` - 47 edges
2. `loadBucketIndex()` - 27 edges
3. `DirectoryEntry` - 25 edges
4. `fail()` - 24 edges
5. `sanitizeHash()` - 23 edges
6. `transferAction()` - 22 edges
7. `Logger` - 22 edges
8. `publishAction()` - 20 edges
9. `BucketIndex` - 20 edges
10. `normalizePath()` - 20 edges

## Surprising Connections (you probably didn't know these)
- `Backpressure-Aware I/O Loop (O(1) memory)` --references--> `downloadBlob()`  [EXTRACTED]
  docs/edge-cases/memory-exhaustion.md → src/core/mirror.ts
- `L2: Manifest signature rejection untested` --references--> `loadManifest()`  [EXTRACTED]
  docs/known-issues.md → src/core/manifest.ts
- `Harvest Now Decrypt Later Warning` --semantically_similar_to--> `UX Principle: Data Permanence and HNDL Risk`  [INFERRED] [semantically similar]
  README.md → docs/ux/data-permanence.md
- `Guarded Heap Monitoring (Bun.gc at 80%)` --references--> `getMemoryLimit()`  [EXTRACTED]
  docs/edge-cases/memory-exhaustion.md → src/core/config.ts
- `Lexicographic Sort Invariant (no localeCompare)` --references--> `compareProtocolStrings()`  [EXTRACTED]
  AGENTS.md → src/core/utils/paths.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Cross-peer determinism invariants (byte-identical Merkle roots/signatures)** — _agents_memory_key_invariants_lexicographic_sort, _agents_memory_key_invariants_relative_paths, _agents_memory_key_invariants_joinprotocolpaths, _agents_memory_key_invariants_sign_content_not_filenames, _agents_memory_key_invariants_canonical_serialization, _agents_memory_manifest_signing_canonicalstringify [EXTRACTED 1.00]
- **Manifest fetch and verification flow** — _agents_memory_wire_protocol_manifest_endpoint, _agents_memory_manifest_signing_domain_trust_anchor, _agents_memory_manifest_signing_content_block_signing, _agents_memory_manifest_signing_domain_mismatch_check, _agents_memory_wire_protocol_skip_verify [INFERRED 0.85]
- **Verified blob ingest into the sharded pool** — _agents_memory_wire_protocol_blob_endpoint, _agents_memory_cas_storage_downloadblob_hash_verify, _agents_memory_cas_storage_atomic_write, _agents_memory_cas_storage_getpoolpath [INFERRED 0.85]
- **Critical Protocol Invariants** — agents_lexicographic_sort, agents_relative_paths, agents_sign_content_not_filenames, agents_reserved_mirror_bucket, agents_worker_offloading, agents_atomic_writes [EXTRACTED 1.00]
- **Lab Vocaloid Drama Swarm** — docker_docker_compose_miku, docker_docker_compose_kaito, docker_docker_compose_len, docker_docker_compose_luka, docker_docker_compose_rin, docker_docker_compose_teto, docker_docker_compose_gumi [EXTRACTED 1.00]
- **Determinism and Signing Backlog** — docs_known_issues_c1_utf16_sort, docs_known_issues_l1_canonicalstringify_non_ascii, docs_known_issues_l2_manifest_signature_rejection, test_integrity_protocol_stability_test [EXTRACTED 1.00]
- **Zero-knowledge private content flow** — docs_architecture_encryption_private_bucket, docs_architecture_encryption_aes_256_gcm, docs_architecture_encryption_blind_mirroring, docs_architecture_encryption_on_the_fly_decryption, docs_architecture_sovereign_privacy_blind_carrier_workflow [EXTRACTED 1.00]
- **Ledger-centric GC pipeline** — docs_architecture_garbage_collector_mark_and_sweep, docs_architecture_garbage_collector_orphans_ledger, docs_architecture_garbage_collector_gc_modes, docs_architecture_garbage_collector_proactive_candidate_seeding, docs_architecture_garbage_collector_state_parity_sensing [EXTRACTED 1.00]
- **neus:// resolution: DNS key to signed manifest to BucketIndex to blob** — docs_protocol_uri_resolution_neus_uri_scheme, docs_architecture_technical_spec_dns_txt_identity, docs_architecture_technical_spec_manifest_schema, docs_protocol_binary_indices_bucketindex, docs_protocol_storage_layout_cas_pool [INFERRED 0.85]
- **Malicious Mirror Defense Stack** — docs_edge_cases_malicious_mirrors_cas_integrity, docs_edge_cases_malicious_mirrors_signed_manifest_authenticity, docs_edge_cases_malicious_mirrors_canonicalization, docs_edge_cases_malicious_mirrors_multi_source_resolution [EXTRACTED 1.00]
- **Manifest Size Guardrails** — docs_edge_cases_guardrails_warn_files_per_bucket, docs_edge_cases_guardrails_warn_buckets_per_domain, docs_edge_cases_guardrails_warn_total_files, docs_edge_cases_guardrails_max_manifest_size_mb, docs_edge_cases_entropy_encapsulation_principle [EXTRACTED 1.00]
- **O(1) Memory Model for Syncing** — docs_edge_cases_memory_exhaustion_backpressure_io_loop, docs_edge_cases_memory_exhaustion_guarded_heap_monitoring, docs_edge_cases_memory_exhaustion_queue_based_bfs_sync [EXTRACTED 1.00]

## Communities (44 total, 22 thin omitted)

### Community 0 - "CLI Commands & GC"
Cohesion: 0.08
Nodes (54): CLI ASCII Banner, Banner metadata (Slant font), exportAction(), gcAction(), getLogo(), program, verifyConfig(), idAction() (+46 more)

### Community 1 - "Determinism & Signing Policy"
Cohesion: 0.06
Nodes (51): canonicalStringify, C1: UTF-16 vs UTF-8 Filename Sort Order, L1: canonicalStringify lacks non-ASCII vector, RFC 8785 (JSON Canonicalization), initAction(), mirrorAction(), renderProgressBar(), decodeBucketIndex() (+43 more)

### Community 2 - "Gateway & RFC 5987"
Cohesion: 0.06
Nodes (42): RFCs: The External Standards, RFC 5987 Header Filename Encoding, Content-Disposition filename* Encoding, DEFAULT_MIME_TYPE, MANIFEST_FILENAME, MANIFEST_PATH, ORPHANS_FILENAME, SPEC_VERSION (+34 more)

### Community 3 - "Agent Memory Notes"
Cohesion: 0.05
Nodes (32): Architecture Overview (memory note), DNS identity via _neusnet TXT records, Neusnet domain-anchored federated content-distribution protocol, CAS Storage (memory note), CLI Output (memory note), Dev Workflow (memory note), Bun runtime (not Node), Gateway UI (memory note) (+24 more)

### Community 4 - "Edge Cases War Log"
Cohesion: 0.05
Nodes (46): Edge Cases War Log, Collisions & Identity Management, Filename Collision (sharded pool isolation), Metadata Collision (same hash, many names), Daemon metaMap (hash -> metadata), SHA-256 Hash Collision (treated impossible), Content Updates & State Reconciliation, Poll-and-Fetch Reconciliation (planned) (+38 more)

### Community 5 - "Daemon, Config & Publish"
Cohesion: 0.09
Nodes (25): Guarded Heap Monitoring (Bun.gc at 80%), publishAction(), findProjectRoot(), getMemoryLimit(), loadEnvFile(), loadProjectEnv(), log, parseEnv() (+17 more)

### Community 6 - "Logging & Process Mgmt"
Cohesion: 0.07
Nodes (22): ManagedProcess, orchestrateServe(), LEVEL_NAMES, Logger, LogLevel, DEBUG, ERROR, INFO (+14 more)

### Community 7 - "FlatBuffers Generated Code"
Cohesion: 0.07
Nodes (6): flatbuffers, BucketIndex, DirectoryEntry, EntryType, Directory, File

### Community 8 - "Hashing & Subscriptions"
Cohesion: 0.11
Nodes (22): log, unmirrorAction(), calculateHash(), calculateMerkleRoot(), isHash(), sanitizeHash(), validateHash(), loadSubscriptions() (+14 more)

### Community 9 - "Package Manifest"
Cohesion: 0.07
Nodes (28): bin, neus, dependencies, commander, figures, flatbuffers, @noble/ed25519, devDependencies (+20 more)

### Community 10 - "Contributor Workflow & CI"
Cohesion: 0.09
Nodes (17): Pull Request Template, CI Workflow, CI test job (install, check, bun test), AGENTS.md Agent Guide, Agent Memory Graph (.agents/memory), Ports 22123/23221 and Storage Root ~/neus, Three-Layer Architecture (core/server/cli), CLAUDE.md Agent Guide (+9 more)

### Community 11 - "TypeScript Config"
Cohesion: 0.09
Nodes (21): compilerOptions, allowImportingTsExtensions, allowJs, jsx, lib, module, moduleDetection, moduleResolution (+13 more)

### Community 12 - "Storage & Encryption Design"
Cohesion: 0.16
Nodes (3): Atomic File Storage, Neusnet Encryption Protocol, Sovereign Privacy

### Community 14 - "Binary Index Protocol"
Cohesion: 0.26
Nodes (8): BucketIndex (FlatBuffers table), DirectoryEntry (FlatBuffers table), Protocol: Binary Indices (FlatBuffers), encodeBucketIndex, idx.fbs schema, Protocol: Merkle Sharding, Protocol: URI Resolution, parseProtocolUri

### Community 16 - "Docker Lab Scenarios"
Cohesion: 0.18
Nodes (8): Scenario: Chain of Trust (multi-hop mirroring), Scenario: Immense Echo (memory throttling), Scenario: Poisoned Cache (signature integrity), perform_drama.sh script, L2: Manifest signature rejection untested, _neusnet DNS TXT Identity Record, Ed25519 Signatures (@noble/ed25519), Signed Manifest (.well-known/neusnet.manifest.json)

### Community 18 - "Canonical Serialization"
Cohesion: 0.32
Nodes (6): Architecture: The Blueprint, Protocol: The Contract, canonicalStringify / canonicalJson, compareProtocolStrings, Protocol: Canonical Serialization, RFC 8785 JSON Canonicalization Scheme

### Community 20 - "Manifesto & IPv6 Vision"
Cohesion: 0.40
Nodes (5): Future: The North Star, IPv6 and the End-to-End Internet, Neusnet Manifesto, Usenet (inspiration), Neusnet README

### Community 21 - "Data Permanence UX"
Cohesion: 0.33
Nodes (4): UX Principle: Data Permanence and HNDL Risk, .neusignore Standard, CLI Orphan Audit (orphans.json ledger), Neusnet Roadmap (Phases 1-4)

### Community 22 - "Lab Vocaloid Nodes"
Cohesion: 0.40
Nodes (5): kaito.voc (Safe Mirror), len.voc (Naive Peer), luka.voc (Malicious Mirror), miku.voc (Safe Source), rin.voc (Victim Peer)

### Community 25 - "README CAS Summary"
Cohesion: 0.50
Nodes (3): SHA-256 Content Addressing, Sharded CAS Pool (pool/sha256), Zero-Copy VFS Symlink Bridge

### Community 26 - "Logo (Full Size)"
Cohesion: 1.00
Nodes (3): Neusnet Logo (full size), Neusnet Brand Identity, Pirate Ship Motif

### Community 27 - "Logo"
Cohesion: 0.67
Nodes (3): Decentralized File Sharing, Neusnet Logo, Pirate Ship Motif

## Ambiguous Edges - Review These
- `WARN_FILES_PER_BUCKET = 5,000` → `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`  [AMBIGUOUS]
  docs/edge-cases/manifest-scaling.md · relation: conceptually_related_to
- `WARN_BUCKETS_PER_DOMAIN = 20` → `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`  [AMBIGUOUS]
  docs/edge-cases/manifest-scaling.md · relation: conceptually_related_to
- `WARN_TOTAL_FILES = 20,000` → `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`  [AMBIGUOUS]
  docs/edge-cases/manifest-scaling.md · relation: conceptually_related_to

## Knowledge Gaps
- **62 isolated node(s):** `@types/bun`, `typescript`, `File`, `Directory`, `DEBUG` (+57 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 200 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Stability Thresholds (50k/bucket, 50 buckets, 500k total)` connect `Edge Cases War Log` to `Determinism & Signing Policy`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **What connects `@types/bun`, `typescript`, `File` to the rest of the system?**
  _62 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `CLI Commands & GC` be split into smaller, more focused modules?**
  _Cohesion score 0.0784019975031211 - nodes in this community are weakly interconnected._
- **Should `Determinism & Signing Policy` be split into smaller, more focused modules?**
  _Cohesion score 0.06335204490777867 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `WARN_FILES_PER_BUCKET = 5,000` and `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `WARN_BUCKETS_PER_DOMAIN = 20` and `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `WARN_TOTAL_FILES = 20,000` and `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._