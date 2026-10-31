# Fetching

## `mirror` or `transfer`?
| | `mirror` | `transfer` |
|---|---|---|
| Takes | a domain | a `neus://` URI |
| Keeps it | in the pool, with a subscription | copies it out to a folder |
| Several peers | yes, `-p` is repeatable | one `-p` only |

Use `mirror` to carry a domain (and serve it to others). Use `transfer` to grab one resource.

## `mirror`
```bash
neus mirror rockberpro                              # from the domain itself
neus mirror rockberpro -p 10.0.0.5 -p 10.0.0.6      # from these peers, in order
neus mirror rockberpro --at pictures/AI             # only that subtree
```
- Without `-p`, the domain's own host is used.
- A peer can be the origin or anyone who mirrors the domain. A peer without a port gets `22123`.
- Each peer is tried in order for the manifest. A peer that is down for blobs is skipped for the
  rest of the run.
- The signature is checked against the key in the domain's DNS. `--key <hex>` supplies the key
  instead.
- An older manifest than the one you already have is refused (`Rollback detected`).
  `--allow-rollback` accepts it.
- `--skip-verify` turns the signature check off. Don't use it outside local testing.

## `transfer`
```bash
neus transfer neus://rockberpro/pictures/cat.jpg -o ./downloads
neus transfer neus://rockberpro/pictures -p 10.0.0.5 -o ./downloads
```
`-p` here is one peer. `-o` defaults to `./`. The same `--key` and `--skip-verify` apply.

## `verify`
```bash
neus verify rockberpro
neus verify rockberpro --key <hex>
```
Re-hashes every blob of a saved manifest, offline. It prints the checked/ok/missing/corrupt counts
and exits 1 if anything is wrong. The signature is only re-checked with `--key`, since reading it
from DNS would need the network.

It works on a partial mirror too, but reports everything outside the subtree as **missing**
(see [Gotchas](gotchas.md)).

## `unmirror`
```bash
neus unmirror rockberpro
```
Removes the mirrored domain and its VFS view. Blobs left unreferenced are cleaned up by
[`gc`](maintenance.md).
