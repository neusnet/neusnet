# Gotchas

- **`neus tree` needs no argument.** It uses `neus://<NEUS_DOMAIN>/`. With a URI it can point at a
  bucket, a folder or a file: `neus tree neus://rockberpro/pictures`.
- **`tree` at the top hides other buckets when there is a root bucket.** `neus tree neus://d/` then
  shows only the root bucket's contents. Name the bucket (`neus://d/pictures`) to see it. With no
  root bucket you get the list of buckets instead.
- **`neus://d/pictures` is a bucket or a folder.** The URI doesn't say which; the manifest does.
  See [Addressing](addressing.md).
- **Three ways to name a target.** URI, virtual path, bare domain. See
  [Addressing](addressing.md).
- **`-p` changes meaning.** Gateway port, node port, `--at`, or peer, depending on the command. See
  [Running a node](running.md).
- **`resolve` only resolves files.** A folder exits 1 with `not found`. Use `tree`.
- **`resolve` and `export` ignore mirrors.** They read this node's own manifest. `tree` and
  `verify` also look at mirrors.
- **`export` of a folder keeps its name.** `export pictures/AI -o out` writes `out/AI/...`.
- **`unpublish <bucket>` removes the bucket.** No confirmation. Blobs wait for `gc`.
- **`--at` is relative to the bucket.** `--bucket pictures --at 2026` is `pictures/2026`.
- **Storage root is not the config folder.** `~/neus` holds data and the key; `~/.neus/neus.conf`
  holds settings.
- **A partial mirror fails `verify`.** After `mirror --at <path>`, `verify` reports everything
  outside the subtree as missing and exits 1. It doesn't read the subscription's subtree.
- **`gc` audits by default.** Only `--prune` deletes.
- **Unsafe flags.** `--skip-verify` (`mirror`, `transfer`), `--allow-rollback` (`mirror`) and
  `--allow-incomplete` (`gc`) each switch off a safety check.
