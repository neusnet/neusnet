# Neusnet Lab Environment (Docker Simulation)

This directory contains the orchestration files to simulate a multi-node Neusnet network. This setup is designed to provide **network and filesystem isolation**, proving the protocol's ability to mirror data between distinct machines.

## 🎭 Vocaloid Drama (Protocol Test Scenarios)

The Lab is structured as a series of "lore" scenarios that serve as the **Acid Test** for Neusnet's integrity, security, and performance.

### 1. The Chain of Trust (Verifying Multi-hop Mirroring)
*   **Miku (`miku.voc`)**: The **Safe Source**. Hosts original content.
*   **Kaito (`kaito.voc`)**: The **Safe Mirror**. Perfectly synchronizes from Miku.
*   **Len (`len.voc`)**: The **Naive Peer**. Wonders if he can trust a mirror. He mirrors `miku.voc` data *from Kaito*.
    *   **Goal**: Prove signatures remain valid even when the data is served by a secondary mirror.

### 2. The Poisoned Cache (Verifying Signature Integrity)
*   **Luka (`luka.voc`)**: The **Malicious Mirror**. Her rivalry with Miku for the Diva spotlight leads her to maliciously tamper with `miku.voc` data mirrored on her node.
*   **Rin (`rin.voc`)**: The **Victim Peer**. Tries to mirror Miku's data from Luka, unaware of the sabotage.
    *   **Outcome**: The client detects the signature mismatch and aborts:
      `Error: ☠️ Poisoned Manifest Detected`.
    *   **Goal**: Prove the Merkle-DAG + Ed25519 system prevents Man-in-the-Middle attacks and Diva-rivalry sabotage.

### 3. The Immense Echo (Verifying Memory Management)
*   **Teto (`teto.voc`)**: The **Large Source**. Much like her favorite baguette variety and body figure, her data footprint is unexpectedly substantial. She hosts "Immense Blobs" (artificially inflated large files).
*   **Gumi (`gumi.voc`)**: The **Throttled Peer**. Tasked with mirroring Teto's `massive_baguette.bin` payloads.
    *   **Goal**: Prove the client manages memory throttling and stream-processing without triggering an Out-Of-Memory (OOM) crash when handling Teto's oversized payloads.

---

## 🏗️ Architecture

- **Protocol Ports**: All nodes listen on `22123` internally.
- **Gateway Ports**: All nodes listen on `23221` internally.
- **Isolation**: Each node has a unique volume under `./volumes/<name>.voc/`.

---

## 🚀 Quick Start

### 1. Spin up the Swarm
From the project root:
```bash
cd docker
docker compose up -d --build
```

### 2. Initialize the Source Identity
```bash
docker exec miku.voc neus init --domain miku.voc
# Note: Get the public key for later mirroring
docker exec miku.voc neus id
```

### 4. Performing the Drama (Automated)
Instead of running commands manually, you can execute the master script which orchestrates all three scenarios with color-coded logging:
```bash
# From the project root
./docker/perform_drama.sh
```
This script will:
1. **Scenario 1**: Prove the trust chain with Miku's lyrics.
2. **Scenario 2**: Catch Luka sabotaging Miku's mirrored manifest.
3. **Scenario 3**: Mirror Teto's "substantial" 500MB baguette payload to Gumi.

---

## 🛠️ Useful Commands

| Action | Command |
| :--- | :--- |
| View Logs | `docker-compose logs -f` |
| Reset Lab (Wipe Volumes) | `docker-compose down -v` |
| Shell into Kaito | `docker exec -it kaito.voc sh` |
| Check Miku's Dashboard | Open `http://localhost:23221` in your browser |

## 🧪 Thesis Implications
This environment serves as the **"Acid Test"** for the Neusnet protocol:
1. **Network Isolation**: Proves data transfer works over HTTP/Protocol ports.
2. **Identity Integrity**: Validates Ed25519 signature verification between distinct nodes.
3. **Merkle-DAG Integrity**: Ensures all sharded blobs are reconstructed correctly on the mirror.
4. **VFS Portability**: Demonstrates that relative paths and symlinks work across different filesystem roots.
