# Neusnet Memory Index

Project knowledge graph. Each entry links to a single-fact memory file.

- [Architecture Overview](architecture-overview.md) — what neusnet is, module layout, data flow
- [Key Invariants](key-invariants.md) — non-negotiable protocol rules (sort, paths, signing; DNS is identity, never a gate)
- [CAS Storage](cas-storage.md) — sharded pool, atomic writes, path resolution
- [Manifest & Signing](manifest-signing.md) — canonicalStringify, what gets signed, limits
- [Mirroring & VFS](mirror-vfs.md) — federation, reserved `mirror` bucket, symlink bridge
- [Wire Protocol](wire-protocol.md) — the three HTTP endpoints (incl. manifest relay), range fetch, signature-skip
- [Gateway UI](gateway-ui.md) — templates: escape every interpolated value, no values in inline JS
- [CLI Output](cli-output.md) — style via `src/cli/utils/style.ts`, no raw ANSI; stderr messages checked against stderr
- [Ports & Paths](ports-paths.md) — 22123 / 23221, storage/identity roots, env overrides
- [tsconfig Docker gotcha](tsconfig-docker-gotcha.md) — memory explosion, do-not-widen
- [Dev Workflow](dev-workflow.md) — commands, branch/commit/PR conventions, codegen
