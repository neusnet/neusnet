# Neusnet Lab Environment (Docker Simulation)

This directory contains the orchestration files to simulate a multi-node Neusnet network. This setup is designed to provide **network and filesystem isolation**, proving the protocol's ability to mirror data between distinct machines.

## 🏗️ Architecture

- **Alice (alice.com)**: The source node. It runs the Neusnet daemon (`neus serve`) and manages its own independent storage volume.
- **Bob (bob.com)**: The mirror node. It starts as an empty node and connects to Alice over the internal Docker network (`neusnet`) to synchronize data.

## 🚀 Quick Start

### 1. Spin up the Lab
From the project root:
```bash
cd docker
docker-compose up -d --build
```

### 2. Initialize Alice (Source)
Alice needs an identity and some content to share.
```bash
# Initialize identity
docker exec -it alice.com neus init --domain alice.com

# Create sample content
docker exec -it alice.com sh -c "mkdir -p /app/source && echo '<h1>Alice Protocol Node</h1>' > /app/source/index.html"

# Publish the content to the literal domain root
docker exec -it alice.com neus publish /app/source --bucket site --root
```

### 3. Get Alice's Public Key
Bob needs Alice's public key to verify the manifest signature.
```bash
docker exec -it alice.com neus id
```
*Note: Copy the `Public Key (Hex)` output.*

### 4. Mirror from Bob (Mirror)
Tell Bob to mirror Alice's domain using her container name as the peer.
```bash
docker exec -it bob.com neus mirror alice.com --peer alice:22123 --key <ALICE_PUBLIC_KEY_HEX>
```

### 5. Verify the Result
Check Bob's virtual filesystem to confirm the files were successfully synchronized and projected.
```bash
docker exec -it bob.com ls -R /app/storage/mirror/alice.com/virtual/
docker exec -it bob.com cat /app/storage/mirror/alice.com/virtual/index.html
```

## 🛠️ Useful Commands

| Action | Command |
| :--- | :--- |
| View Logs | `docker-compose logs -f` |
| Reset Lab (Wipe Volumes) | `docker-compose down -v` |
| Shell into Bob | `docker exec -it bob.com sh` |
| Check Alice's Dashboard | Open `http://localhost:3000` in your browser |

## 🧪 Thesis Implications
This environment serves as the **"Acid Test"** for the Neusnet protocol:
1. **Network Isolation**: Proves data transfer works over HTTP/Protocol ports.
2. **Identity Integrity**: Validates Ed25519 signature verification between distinct nodes.
3. **Merkle-DAG Integrity**: Ensures all sharded blobs are reconstructed correctly on the mirror.
4. **VFS Portability**: Demonstrates that relative paths and symlinks work across different filesystem roots.
