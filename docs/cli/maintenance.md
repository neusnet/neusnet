# Maintenance

## `gc`
Content that is no longer referenced (after `unpublish`, `unmirror` or a `--replace`) stays in the
pool until `gc` removes it.

```bash
neus gc              # audit: find orphans and record them in orphans.json
neus gc --trust      # audit, trusting orphans.json (no Merkle lookups)
neus gc --dry-run    # show what would be reclaimed, change nothing
neus gc --prune      # delete orphaned data for good
```
Running `gc` with no flags only audits. Nothing is deleted until you pass `--prune`.

`--allow-incomplete` lets `--prune` run even when the Merkle-DAG looks incomplete (for example
after an interrupted sync). That is the case where a blob can look orphaned when it isn't, so
leave it off unless you know why you need it.

See [Garbage collector](../architecture/garbage-collector.md) and
[GC and incomplete syncs](../edge-cases/gc-incomplete-sync.md).
