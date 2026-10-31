# Addressing

A command names what it works on in one of three ways. Using the wrong one is the most common
mistake.

| Form | Example | Commands |
|---|---|---|
| `neus://` URI | `neus://rockberpro/pictures/AI` | `tree`, `resolve`, `transfer` |
| Virtual path | `pictures/AI` | `unpublish`, `export` |
| Bare domain | `rockberpro` | `mirror`, `unmirror`, `verify` |

`publish` is different again: it takes a local folder, and the target comes from `--bucket`,
`--at` and `--root`.

`export` accepts a full URI too. The domain is dropped and only the path is used, so
`export neus://rockberpro/pictures/cat.jpg` and `export pictures/cat.jpg` do the same thing.

## What is in a URI
```
neus://rockberpro/pictures/AI
       └─domain─┘ └──virtual path──┘
```
Everything after the domain is one **virtual path**. The URI doesn't say where the bucket ends
and the folders begin. The CLI works that out from the manifest: it picks the bucket whose path is
the longest prefix of the virtual path, and the rest is looked up inside that bucket.

So `neus://rockberpro/pictures` can mean two different things:
- the bucket `pictures` (published with `--bucket pictures`), or
- a folder `pictures` inside the root bucket (published with `--at pictures`)

Both print a tree and both resolve the same way. See [Publishing](publishing.md) for how the
publish flags decide which one you get.

## Rules
- Paths never start with `/`. `pictures/AI`, not `/pictures/AI`.
- `#` is part of the name, not a fragment: `neus://rockberpro/Ticket #123.pdf` works.
- `mirror` is a reserved bucket name.

See [URI resolution](../protocol/uri-resolution.md) for the protocol side.
