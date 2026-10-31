# Publishing

## `publish`
```bash
neus publish ./pictures --bucket pictures          # bucket "pictures"
neus publish ./notes --at stuff                    # folder "stuff" in the root bucket
neus publish ./pictures --bucket pictures --at 2026   # pictures/2026
```
`publish` takes a local file or folder. It signs with the node's key: the `identity.key` in the
storage root (created by `neus init`), or the one you pass with `--key`.

### Where the content lands
The virtual path is `<bucket>/<at>`, with two exceptions that mean "no bucket prefix":

| Flags | Virtual path |
|---|---|
| `--bucket pictures` | `pictures/` |
| `--bucket pictures --at 2026` | `pictures/2026/` |
| *(no `--bucket`)* | `<at>/`, in the root bucket |
| `--root` | `<at>/`, in the root bucket, even with a `--bucket` given |

`--bucket` defaults to `root`, and the bucket named `root` is the one mounted at the top of the
domain.

`--at` is relative to the bucket, not to the domain. `-p, --path` is the old name for `--at`.

### Merge or replace
By default `publish` merges into what is already there. `--replace` swaps the whole bucket for
the folder you give it.

### Identity
`--domain` (or `NEUS_DOMAIN`) picks the domain to sign for, and `--key` overrides the key in
`identity.key`.

## `unpublish`
```bash
neus unpublish pictures/cat.jpg     # one file
neus unpublish pictures/AI          # a folder
neus unpublish pictures             # the whole bucket
```
It takes a virtual path, not a URI. The manifest is re-signed afterwards.

The last form is the one to watch: a path that is exactly a bucket's path removes the entire
bucket, and there is no confirmation. Blobs are not deleted right away. They become orphans that
[`gc`](maintenance.md) can reclaim.
