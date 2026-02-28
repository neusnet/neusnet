# Technical Note: Language Server & Docker Volumes

## The Issue: Memory Explosion
If you notice your IDE (VS Code, Cursor) or the TypeScript Language Server (`tsserver`) consuming massive amounts of RAM (e.g., > 4GB), it is likely due to the **Docker Volume Mounts** in this project.

### Why it Happens
In `docker-compose.yml`, we mount local directories into the container to persist Neusnet's content-addressable storage (CAS):
- `./docker/volumes/alice.com/storage` -> `/app/storage`

As the protocol mirrors data, it writes **thousands of sharded files** (potentially gigabytes) directly into your local `./docker` folder.

Even if you are "running inside Docker," your **local IDE** still sees these new files appearing on your host's disk. By default, the TypeScript Language Server will:
1. **Recursively Scan**: It searches every folder for `.ts` files to build its project map. Walking 15GB of sharded content is an O(N) operation that kills performance.
2. **File Watching**: It attempts to maintain an `inotify` handle on every directory to detect changes, which can exhaust OS file handles and CPU.

## The Solution (Implemented in `tsconfig.json`)

To prevent this, we use a **strict whitelist strategy** in `tsconfig.json`:

```json
{
  "include": ["src", "test"],
  "exclude": ["docker", "node_modules", "storage"]
}
```

1. **Explicit `include`**: We force the compiler to *only* look at our source code.
2. **Hard `exclude`**: We explicitly blacklist the `docker/` directory (where volumes live) and hidden storage folders.
3. **IDE settings**: We use `.vscode/settings.json` with `files.watcherExclude` to stop the editor's core engine from even "looking" at the data volumes.

**Do not remove the `include` or the `docker` exclude from `tsconfig.json`, or your local development environment may become unresponsive.**
