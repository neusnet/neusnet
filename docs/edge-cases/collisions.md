# Neusnet: Collisions & Identity Management

In a content-addressed system like Neusnet, "Identity" is derived from the bits of the data, not the string of its name. This creates unique scenarios regarding collisions.

---

## 1. Hash Collisions (The Mathematical Impossibility)
Neusnet uses **SHA-256**. The probability of two different files resulting in the same hash is approximately $10^{77}$—comparable to the number of atoms in the observable universe.

- **Outcome**: For the scope of this protocol, a hash collision is treated as **impossible**. If two files have different content, they will have different addresses in the `~/neus/pool`.

---

## 2. Metadata Collisions (Many-to-One)
A more common scenario is when the **same content** (one hash) is published under **different names** (multiple file paths).

**Example:**
- `assets/logo.png` -> Hash `AB12...`
- `branding/logo-v1.png` -> Hash `AB12...`

### How the Daemon handles this:
When building the `metaMap` for the server daemon, the map uses the **Hash** as the key.
- **Occurrence 1**: Map stores `{ AB12: "logo.png" }`
- **Occurrence 2**: Map overwrites with `{ AB12: "logo-v1.png" }`

**Result**: When a browser requests `.../sha256/AB12`, the server will suggest "logo-v1.png" as the download name.
**Verdict**: This is **acceptable**. Since the binary bits are identical, the user receives the correct information regardless of which "alias" the server picks for the `Content-Disposition` hint.

---

## 3. Filename Collisions (Same Name, Different Content)
Because Neusnet uses a **Sharded Content Pool**, filenames never collide at the storage layer.

**Example:**
- Domain A: `readme.md` (Hash `XXXX`)
- Domain B: `readme.md` (Hash `YYYY`)

**In the Pool**:
- `~/neus/pool/sha256/XX/XX/.../XXXX`
- `~/neus/pool/sha256/YY/YY/.../YYYY`

**Outcome**: There is zero risk of one domain's file overwritting another's. The virtual filesystem (symlinks) ensures that the user's OS sees the correct version of the filename for each specific domain.

---

## 4. Philosophical Rule: Content is Authority
In Neusnet, if the bits change, the address changes. If the address is the same, the content is the same. Filenames are merely human-readable "labels" (metadata) that point to these immutable identities.
