# Graph Report - neusnet  (2026-10-27)

## Corpus Check
- 188 files · ~82,647 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 16 file(s) not represented in the graph (top: .conf 7, (none) 6, .lock 1)

## Summary
- 963 nodes · 2427 edges · 58 communities (34 shown, 24 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 114 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a3a2a5c2`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- cli/index.ts
- core/mirror.ts
- gateway.ts
- Neusnet Memory Index (memory note)
- Edge Cases War Log
- ref_path
- Logger
- DirectoryEntry
- manifest.ts
- package.json
- AGENTS.md Agent Guide
- compilerOptions
- Neusnet Encryption Protocol
- Neusnet Technical Specification v1.0
- BucketIndex (FlatBuffers table)
- Architecture: Garbage Collector
- perform_drama.sh
- Hydra Effect (Viral Redundancy)
- Protocol: Canonical Serialization
- Mirror Storage Architecture
- IPv6 and the End-to-End Internet
- env
- kaito.voc (Safe Mirror)
- Binary Merkle-DAG (Session 18)
- Port 22123
- Sharded CAS Pool (pool/sha256)
- Neusnet Logo (full size)
- Pirate Ship Motif
- Scheduler
- PR Title Workflow
- gumi.voc (Throttled Peer)
- entrypoint.sh
- Distribution Through Cooperation
- Privacy Through Choice
- modules.d.ts
- Known Issues: Determinism and Signing
- Federated Fetching via Stateless HTTP GET
- Logo Symbolism (Royal Navy Captain)
- resources
- gumi
- kaito
- len
- luka
- rin
- ci.yml
- teto
- guard.sh
- miku
- context
- services
- cli-output.md
- gateway-ui.md

## God Nodes (most connected - your core abstractions)
1. `getPoolPath()` - 51 edges
2. `loadBucketIndex()` - 31 edges
3. `mirrorAction()` - 30 edges
4. `publishAction()` - 28 edges
5. `sanitizeHash()` - 27 edges
6. `fail()` - 26 edges
7. `DirectoryEntry` - 25 edges
8. `transferAction()` - 22 edges
9. `Logger` - 22 edges
10. `joinProtocolPaths()` - 21 edges

## Surprising Connections (you probably didn't know these)
- `Backpressure-Aware I/O Loop (O(1) memory)` --references--> `downloadBlob()`  [EXTRACTED]
  docs/edge-cases/memory-exhaustion.md → src/core/mirror.ts
- `L2: Manifest signature rejection untested` --references--> `loadManifest()`  [EXTRACTED]
  docs/known-issues.md → src/core/manifest.ts
- `Contributing Guide` --references--> `CI Workflow`  [EXTRACTED]
  CONTRIBUTING.md → .github/workflows/ci.yml
- `Harvest Now Decrypt Later Warning` --semantically_similar_to--> `UX Principle: Data Permanence and HNDL Risk`  [INFERRED] [semantically similar]
  README.md → docs/ux/data-permanence.md
- `Guarded Heap Monitoring (Bun.gc at 80%)` --references--> `getMemoryLimit()`  [EXTRACTED]
  docs/edge-cases/memory-exhaustion.md → src/core/config.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Critical Protocol Invariants** — agents_lexicographic_sort, agents_relative_paths, agents_sign_content_not_filenames, agents_reserved_mirror_bucket, agents_worker_offloading, agents_atomic_writes [EXTRACTED 1.00]
- **Cross-peer determinism invariants (byte-identical Merkle roots/signatures)** — _agents_memory_key_invariants_lexicographic_sort, _agents_memory_key_invariants_relative_paths, _agents_memory_key_invariants_joinprotocolpaths, _agents_memory_key_invariants_sign_content_not_filenames, _agents_memory_key_invariants_canonical_serialization, _agents_memory_manifest_signing_canonicalstringify [EXTRACTED 1.00]
- **Determinism and Signing Backlog** — docs_known_issues_c1_utf16_sort, docs_known_issues_l1_canonicalstringify_non_ascii, docs_known_issues_l2_manifest_signature_rejection, test_integrity_protocol_stability_test [EXTRACTED 1.00]
- **Lab Vocaloid Drama Swarm** — docker_docker_compose_miku, docker_docker_compose_kaito, docker_docker_compose_len, docker_docker_compose_luka, docker_docker_compose_rin, docker_docker_compose_teto, docker_docker_compose_gumi [EXTRACTED 1.00]
- **Malicious Mirror Defense Stack** — docs_edge_cases_malicious_mirrors_cas_integrity, docs_edge_cases_malicious_mirrors_signed_manifest_authenticity, docs_edge_cases_malicious_mirrors_canonicalization, docs_edge_cases_malicious_mirrors_multi_source_resolution [EXTRACTED 1.00]
- **Manifest Size Guardrails** — docs_edge_cases_guardrails_warn_files_per_bucket, docs_edge_cases_guardrails_warn_buckets_per_domain, docs_edge_cases_guardrails_warn_total_files, docs_edge_cases_guardrails_max_manifest_size_mb, docs_edge_cases_entropy_encapsulation_principle [EXTRACTED 1.00]
- **Ledger-centric GC pipeline** — docs_architecture_garbage_collector_mark_and_sweep, docs_architecture_garbage_collector_orphans_ledger, docs_architecture_garbage_collector_gc_modes, docs_architecture_garbage_collector_proactive_candidate_seeding, docs_architecture_garbage_collector_state_parity_sensing [EXTRACTED 1.00]
- **Zero-knowledge private content flow** — docs_architecture_encryption_private_bucket, docs_architecture_encryption_aes_256_gcm, docs_architecture_encryption_blind_mirroring, docs_architecture_encryption_on_the_fly_decryption, docs_architecture_sovereign_privacy_blind_carrier_workflow [EXTRACTED 1.00]
- **O(1) Memory Model for Syncing** — docs_edge_cases_memory_exhaustion_backpressure_io_loop, docs_edge_cases_memory_exhaustion_guarded_heap_monitoring, docs_edge_cases_memory_exhaustion_queue_based_bfs_sync [EXTRACTED 1.00]
- **Manifest fetch and verification flow** — _agents_memory_wire_protocol_manifest_endpoint, _agents_memory_manifest_signing_domain_trust_anchor, _agents_memory_manifest_signing_content_block_signing, _agents_memory_manifest_signing_domain_mismatch_check, _agents_memory_wire_protocol_skip_verify [INFERRED 0.85]
- **neus:// resolution: DNS key to signed manifest to BucketIndex to blob** — docs_protocol_uri_resolution_neus_uri_scheme, docs_architecture_technical_spec_dns_txt_identity, docs_architecture_technical_spec_manifest_schema, docs_protocol_binary_indices_bucketindex, docs_protocol_storage_layout_cas_pool [INFERRED 0.85]
- **Verified blob ingest into the sharded pool** — _agents_memory_wire_protocol_blob_endpoint, _agents_memory_cas_storage_downloadblob_hash_verify, _agents_memory_cas_storage_atomic_write, _agents_memory_cas_storage_getpoolpath [INFERRED 0.85]

## Communities (58 total, 24 thin omitted)

### Community 0 - "cli/index.ts"
Cohesion: 0.09
Nodes (41): CLI ASCII Banner, Banner metadata (Slant font), exportAction(), gcAction(), getLogo(), program, verifyConfig(), idAction() (+33 more)

### Community 1 - "core/mirror.ts"
Cohesion: 0.06
Nodes (76): transferAction(), renderProgressBar(), renderSessionProgress(), BlobStatus, checkBlob(), record(), verifyBucket(), VerifyReport (+68 more)

### Community 2 - "gateway.ts"
Cohesion: 0.05
Nodes (52): RFCs: The External Standards, RFC 5987 Header Filename Encoding, Content-Disposition filename* Encoding, UX Principle: Data Permanence and HNDL Risk, .neusignore Standard, CLI Orphan Audit (orphans.json ledger), Neusnet Roadmap (Phases 1-4), DEFAULT_MIME_TYPE (+44 more)

### Community 3 - "Neusnet Memory Index (memory note)"
Cohesion: 0.05
Nodes (32): Architecture Overview (memory note), DNS identity via _neusnet TXT records, Neusnet domain-anchored federated content-distribution protocol, CAS Storage (memory note), CLI Output (memory note), Dev Workflow (memory note), Bun runtime (not Node), Gateway UI (memory note) (+24 more)

### Community 4 - "Edge Cases War Log"
Cohesion: 0.05
Nodes (46): Edge Cases War Log, Collisions & Identity Management, Filename Collision (sharded pool isolation), Metadata Collision (same hash, many names), Daemon metaMap (hash -> metadata), SHA-256 Hash Collision (treated impossible), Content Updates & State Reconciliation, Poll-and-Fetch Reconciliation (planned) (+38 more)

### Community 5 - "ref_path"
Cohesion: 0.10
Nodes (33): fetchManifestFromPeers(), mirrorAction(), toPeerUrl(), writeMetricsRow(), publishAction(), appendMetricsRow(), startMemorySampler(), saveMirroredManifest() (+25 more)

### Community 6 - "Logger"
Cohesion: 0.07
Nodes (21): Guarded Heap Monitoring (Bun.gc at 80%), ManagedProcess, orchestrateServe(), expandTilde(), findProjectRoot(), getMemoryLimit(), isConfigAvailable(), loadEnvFile() (+13 more)

### Community 7 - "DirectoryEntry"
Cohesion: 0.07
Nodes (6): flatbuffers, BucketIndex, DirectoryEntry, EntryType, Directory, File

### Community 8 - "manifest.ts"
Cohesion: 0.13
Nodes (23): C1: UTF-16 vs UTF-8 Filename Sort Order, L1: canonicalStringify lacks non-ASCII vector, RFC 8785 (JSON Canonicalization), initAction(), ingestObjectWorker(), generateKeyPair(), parsePublicKeyHex(), resolveDomainKey() (+15 more)

### Community 9 - "package.json"
Cohesion: 0.08
Nodes (28): bin, neus, dependencies, commander@^14.0.3, figures@^6.1.0, flatbuffers@^25.9.23, @noble/ed25519@^3.0.0, devDependencies (+20 more)

### Community 10 - "AGENTS.md Agent Guide"
Cohesion: 0.10
Nodes (15): Pull Request Template, CI Workflow, CI test job (install, check, bun test), AGENTS.md Agent Guide, Agent Memory Graph (.agents/memory), Ports 22123/23221 and Storage Root ~/neus, Three-Layer Architecture (core/server/cli), CLAUDE.md Agent Guide (+7 more)

### Community 11 - "compilerOptions"
Cohesion: 0.09
Nodes (21): compilerOptions, allowImportingTsExtensions, allowJs, jsx, lib, module, moduleDetection, moduleResolution (+13 more)

### Community 12 - "Neusnet Encryption Protocol"
Cohesion: 0.16
Nodes (3): Atomic File Storage, Neusnet Encryption Protocol, Sovereign Privacy

### Community 14 - "BucketIndex (FlatBuffers table)"
Cohesion: 0.26
Nodes (8): BucketIndex (FlatBuffers table), DirectoryEntry (FlatBuffers table), Protocol: Binary Indices (FlatBuffers), encodeBucketIndex, idx.fbs schema, Protocol: Merkle Sharding, Protocol: URI Resolution, parseProtocolUri

### Community 16 - "perform_drama.sh"
Cohesion: 0.15
Nodes (9): canonicalStringify, Scenario: Chain of Trust (multi-hop mirroring), Scenario: Immense Echo (memory throttling), Scenario: Poisoned Cache (signature integrity), perform_drama.sh script, L2: Manifest signature rejection untested, _neusnet DNS TXT Identity Record, Ed25519 Signatures (@noble/ed25519) (+1 more)

### Community 18 - "Protocol: Canonical Serialization"
Cohesion: 0.32
Nodes (6): Architecture: The Blueprint, Protocol: The Contract, canonicalStringify / canonicalJson, compareProtocolStrings, Protocol: Canonical Serialization, RFC 8785 JSON Canonicalization Scheme

### Community 20 - "IPv6 and the End-to-End Internet"
Cohesion: 0.40
Nodes (5): Future: The North Star, IPv6 and the End-to-End Internet, Neusnet Manifesto, Usenet (inspiration), Neusnet README

### Community 21 - "env"
Cohesion: 0.11
Nodes (17): BRANCH, GH_TOKEN, PR, REPO, TITLE, jobs, title, name (+9 more)

### Community 22 - "kaito.voc (Safe Mirror)"
Cohesion: 0.40
Nodes (5): kaito.voc (Safe Mirror), len.voc (Naive Peer), luka.voc (Malicious Mirror), miku.voc (Safe Source), rin.voc (Victim Peer)

### Community 25 - "Sharded CAS Pool (pool/sha256)"
Cohesion: 0.50
Nodes (3): SHA-256 Content Addressing, Sharded CAS Pool (pool/sha256), Zero-Copy VFS Symlink Bridge

### Community 26 - "Neusnet Logo (full size)"
Cohesion: 1.00
Nodes (3): Neusnet Logo (full size), Neusnet Brand Identity, Pirate Ship Motif

### Community 27 - "Pirate Ship Motif"
Cohesion: 0.67
Nodes (3): Decentralized File Sharing, Neusnet Logo, Pirate Ship Motif

### Community 44 - "resources"
Cohesion: 0.17
Nodes (12): resources, deploy, deploy, deploy, cpus, memory, deploy, memory (+4 more)

### Community 45 - "gumi"
Cohesion: 0.17
Nodes (12): command, container_name, depends_on, entrypoint, environment, hostname, networks, ports (+4 more)

### Community 46 - "kaito"
Cohesion: 0.17
Nodes (12): command, container_name, depends_on, entrypoint, environment, hostname, networks, ports (+4 more)

### Community 47 - "len"
Cohesion: 0.17
Nodes (12): command, container_name, depends_on, entrypoint, environment, hostname, networks, ports (+4 more)

### Community 48 - "luka"
Cohesion: 0.17
Nodes (12): command, container_name, depends_on, entrypoint, environment, hostname, networks, ports (+4 more)

### Community 49 - "rin"
Cohesion: 0.17
Nodes (12): command, container_name, depends_on, entrypoint, environment, hostname, networks, ports (+4 more)

### Community 50 - "ci.yml"
Cohesion: 0.17
Nodes (11): jobs, test, name, on, pull_request, push, branches, run (+3 more)

### Community 51 - "teto"
Cohesion: 0.18
Nodes (11): teto, command, container_name, entrypoint, environment, hostname, networks, ports (+3 more)

### Community 52 - "guard.sh"
Cohesion: 0.40
Nodes (9): commit_all(), has_verb(), is_recovery(), matches(), names_protected(), note_doc(), note_paths(), guard.sh script (+1 more)

### Community 53 - "miku"
Cohesion: 0.20
Nodes (10): command, container_name, deploy, entrypoint, environment, hostname, networks, ports (+2 more)

### Community 54 - "context"
Cohesion: 0.39
Nodes (9): context, dockerfile, build, build, build, build, build, build (+1 more)

### Community 55 - "services"
Cohesion: 0.33
Nodes (5): networks, neusnet, driver, services, Neusnet Lab Environment

## Ambiguous Edges - Review These
- `WARN_BUCKETS_PER_DOMAIN = 20` → `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`  [AMBIGUOUS]
  docs/edge-cases/manifest-scaling.md · relation: conceptually_related_to
- `WARN_FILES_PER_BUCKET = 5,000` → `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`  [AMBIGUOUS]
  docs/edge-cases/manifest-scaling.md · relation: conceptually_related_to
- `WARN_TOTAL_FILES = 20,000` → `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`  [AMBIGUOUS]
  docs/edge-cases/manifest-scaling.md · relation: conceptually_related_to

## Knowledge Gaps
- **60 isolated node(s):** `File`, `Directory`, `DEBUG`, `INFO`, `WARN` (+55 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 295 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **24 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `idx.fbs Schema` connect `AGENTS.md Agent Guide` to `DirectoryEntry`?**
  _High betweenness centrality (0.237) - this node is a cross-community bridge._
- **What connects `File`, `Directory`, `DEBUG` to the rest of the system?**
  _60 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `cli/index.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08516242317822652 - nodes in this community are weakly interconnected._
- **Should `core/mirror.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05997642204538756 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `WARN_BUCKETS_PER_DOMAIN = 20` and `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `WARN_FILES_PER_BUCKET = 5,000` and `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `WARN_TOTAL_FILES = 20,000` and `Stability Thresholds (50k/bucket, 50 buckets, 500k total)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._