# Plan: known peers per mirrored domain

Status: draft

## Problem

A node forgets every peer it mirrored from as soon as `neus mirror` exits. The `--peer`
list lives only in the per-run `PeerList` (`src/core/mirror.ts`). If the origin goes
offline, the operator has to remember and retype which mirrors carried the domain.

## Goal

When the operator enables it in config, the node remembers which peers actually served
valid data for that domain after a verified mirror run. On a later run, `--known-peers`
adds those remembered peers as fallbacks. With the setting off, nothing changes.

## Out of scope

- Announcing to the origin (the origin learning who mirrors it): wire protocol change.
- Publishing peers to other nodes (the JSON Feed idea): later, built on this file.
- mDNS / LAN discovery: not planned.
- `transfer --peer` stays single-peer.

## Behaviour

- **Enabled via config:** `NEUS_PEERS=true` in `neus.conf` (or the env). Off by default.
  When off, nothing is recorded, and `--known-peers` prints a warning that names the
  setting, then runs as if the flag were absent.
- **When enabled, recording happens on every successful, verified run.** A peer counts as "served"
  when it delivered the verified manifest or at least one hash-verified blob.
- **Nothing is recorded** under `--skip-verify` (the hashes come from an unverified
  manifest), or when the run fails partway.
- **Using the recorded peers needs `--known-peers`.** Peer order: the `--peer` list (or the
  domain when none is given), then the remembered peers not already in it, newest
  `last_seen` first. The existing in-order / dead-peer logic does the rest.
- Without `--known-peers`, `mirror` uses the same peers as it does today (it only records them).

## Storage

`<storage>/mirror/<domain>/peers.json`, next to the saved `neusnet.manifest.json`:

```json
{
  "peers": [
    { "url": "http://203.0.113.42:22123", "last_seen": "2026-10-28T14:30:00Z" }
  ]
}
```

- Same URL as an existing entry: update `last_seen`, don't append.
- Written via tmp → `rename()`, like the rest of the storage root.
- **Pruned only when writing:** inside `recordPeers`, which runs only after a successful,
  verified run. Entries not seen for **30 days** are dropped, then the file is capped
  at the **50** newest by `last_seen`.
- **Never filtered when reading:** `loadKnownPeers` returns every entry, however old.
  Otherwise a node that syncs rarely would lose all its fallbacks exactly when the origin
  is down. A dead peer costs only one failed attempt before the next one is tried.
- Local node state, not a protocol artifact: no signing.

## Steps

1. **Track served peers.** `PeerList` gets `markServed(url)` / `servedUrls()`.
   `downloadFromPeers` marks a peer after `downloadBlob` returns (it only returns after
   the hash check).
   Files: `src/core/mirror.ts`. Check: unit test in `src/core/mirror.test.ts`, which also
   shows that a peer marked dead is never marked served.
2. **Return them from `syncBucket`.** Its result gains `served: string[]`.
   Files: `src/core/mirror.ts`. Check: unit test; empty when all blobs were already local.
3. **Know which peer gave the manifest.** `fetchManifestFromPeers` returns the winning
   URL along with the manifest.
   Files: `src/cli/mirror/mirror.ts`. Check: existing mirror tests still pass.
4. **Peers file module.** `loadKnownPeers(storageRoot, domain)` and
   `recordPeers(storageRoot, domain, urls)`: merge, cap, atomic write.
   Files: new `src/core/peers.ts` + `src/core/peers.test.ts`. Check: unit tests for merge,
   30-day prune, 50-entry cap, old entries still returned on load, missing file,
   corrupt file.
5. **Setting.** Read `NEUS_PEERS` (off unless `true`). Document it in `neus.conf.example`.
   Files: `src/core/config.ts` (or a small reader in `peers.ts`), `neus.conf.example`.
   Check: unit test for the default and for `true`.
6. **Wire into `mirrorAction`.** If `NEUS_PEERS` is on, combine the served lists of all buckets with the
   manifest peer and call `recordPeers` once, after the VFS update (step 7 of
   `mirrorAction`), skipped under `--skip-verify`. With `--known-peers` and the setting
   on, append `loadKnownPeers` to `remoteUrls`. With the setting off, warn and ignore.
   Files: `src/cli/mirror/mirror.ts`, `src/cli/index.ts` (the option). Check: feature test
   in `test/feature/peer_fallback.test.ts`. With `NEUS_PEERS=true`, mirror through peer B,
   take the origin offline, then run `mirror <domain> --known-peers` and confirm it falls
   back to B. Without the flag the same run fails. With the setting off, no `peers.json`
   is written.
7. **`neus peers <domain>` command.** Lets you look at the file and fix it by hand. It
   works whether `NEUS_PEERS` is on or off.
   - `neus peers <domain>`: lists the known peers, newest first, with `last_seen` and
     age. Prints "no known peers" when there are none. Adds one line when `NEUS_PEERS`
     is off, so the operator knows nothing new will be recorded.
   - `neus peers <domain> --remove <addr>`: drops one entry. `<addr>` is normalised like
     `--peer`, so `kaito` and `http://kaito:22123` match.
   - `neus peers <domain> --clear`: deletes the domain's `peers.json`.
   - Writes go through `peers.ts` (atomic). Output goes through `src/cli/utils/style.ts`.
   Files: new `src/cli/peers/peers.ts`, `src/cli/index.ts`. Check: feature test for list,
   empty, remove and clear.
8. **Notes.** `.agents/memory/mirror-vfs.md` (the "Several peers" paragraph),
   `.agents/memory/ports-paths.md` (storage root contents and `NEUS_PEERS`) and
   `.agents/memory/architecture-overview.md` (the CLI subcommand list gains `peers`).
   Staged with the code.

## Verification

The PR is done when all of these pass. Layers 1–3 run in CI (`bun run check` and
`bun test`, `.github/workflows/ci.yml`). Layer 4 is a manual run in Docker before opening
the PR.

1. **Unit tests: the pieces on their own.**
   - `PeerList`: a peer that serves is marked. A peer that dies is never marked. An HTTP
     404 (peer lacks the blob) doesn't mark it either.
   - `peers.ts`: merge updates `last_seen` instead of duplicating. The 30-day prune and
     50-entry cap run only when writing. Old entries still come back on load. A missing
     or corrupt file gives an empty list rather than a crash.
2. **Feature tests: real daemons on local ports**
   (`test/feature/peer_fallback.test.ts`, which already starts Miku and Kaito). Each
   row is one test:

   | Scenario | Expected |
   |---|---|
   | `NEUS_PEERS=true`, Luka mirrors Miku via Kaito | `peers.json` lists Kaito |
   | Then Miku goes offline, Luka runs `mirror --known-peers` | succeeds from Kaito |
   | Same, without `--known-peers` | fails, as today |
   | `NEUS_PEERS` off | no `peers.json` written. `--known-peers` warns and is ignored |
   | `--skip-verify` | no `peers.json` written |
   | Run fails partway | no `peers.json` written |
   | A peer that sent a bad hash | not in `peers.json` |
   | All blobs already local | file unchanged |

3. **CLI test:** `neus peers` list / empty / `--remove` / `--clear` output.
4. **Docker scenario (manual, end to end).** Add a scenario to
   `docker/perform_drama.sh`, with `NEUS_PEERS=true` set for the nodes involved:
   Rin mirrors `miku.voc` via Kaito. Stop the `miku.voc` container. Rin runs
   `mirror miku.voc --known-peers` and succeeds from Kaito. `neus peers miku.voc` on Rin
   shows Kaito. This is the real outage case the feature exists for.

## Open questions

None at the moment.
