# Browsing

These commands read what is already on this node. None of them touch the network.

## `tree`
```bash
neus tree                                   # the configured domain, from the top
neus tree neus://rockberpro/pictures        # a bucket (or folder)
neus tree neus://rockberpro/pictures/AI     # a folder inside it
neus tree neus://rockberpro/pictures/cat.jpg   # a single file
```
The argument is optional. With none, it uses `neus://<NEUS_DOMAIN>/`, and the domain comes from
`NEUS_DOMAIN` or the config (see [Setup](setup.md)). Without either, it falls back to `localhost`,
which will most likely say `Manifest not found for domain: localhost`.

The domain has to match the manifest on disk. `tree` looks at this node's own manifest first, then
at `mirror/<domain>/`, so it also works for domains you mirrored.

What it prints depends on the target:
- a folder or bucket: the tree under it, with the verified root index hash
- a file: one line with its hash
- a path above all the buckets (when there is no root bucket): the list of buckets

`tree` checks every index against its hash while it walks, so a corrupted index shows up as
`MERKLE VIOLATION` instead of a wrong listing.

## `resolve`
```bash
neus resolve neus://rockberpro/pictures/cat.jpg
```
Prints the hash, size and type of a **file**. It does not resolve folders: a folder path fails with
`not found` and exit code 1. Use `tree` for folders.

`resolve` reads only this node's own manifest, not mirrors.

## `export`
```bash
neus export pictures/cat.jpg -o ./out        # one file
neus export pictures/AI -o ./out             # a folder
```
Copies content from the pool to a normal folder. `-o` defaults to `./`.

A folder keeps its last name: exporting `pictures/AI` writes `./out/AI/robot.txt`, not
`./out/robot.txt`.

Like `resolve`, it reads only this node's own manifest. To get a mirrored domain's files out, use
the [VFS](#vfs) or `transfer`.

## `vfs`
```bash
neus vfs                         # rebuild the view of your own content
neus vfs --mirror rockberpro     # the view of a mirrored domain
```
Builds the symlink view under `~/neus/virtual/` so normal programs can open the content by name.
Links point into the pool and cost no extra disk space. See
[Mirror storage](../architecture/mirror-storage.md).
