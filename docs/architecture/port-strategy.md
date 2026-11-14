# Decentralized Port Allocation & Transport Philosophy

This document outlines the technical and philosophical rationale for the selection of Port **22123** as the primary transport for the Neusnet Protocol.

---

## 1. The Choice: Port 22123

`22123` was chosen deliberately.

### Technical Specifications:
- **Range**: Located in the IANA **User Port** range (1024–49151).
- **Collision Avoidance**: Strategically picked to avoid clashes with common database services (5432, 6379), development servers (8080, 3000), or legacy P2P standards (4001, 8333).
- **Persistent Service**: Unlike "Dynamic/Private" ports (49152+), which suggest ephemeral connections, a User Port suits a persistent, dedicated Edge service.

---

## 2. Transport vs. Service: The HTTP Misconception

A common question in protocol design is: *"If you are using HTTP, why not use the standard web ports (80/443)?"*

In Neusnet, HTTP is the **Transport Mechanism** (the envelope), but the Neusnet Protocol is the **Service** (the message).

### RFC 6335 Compliance
Per **RFC 6335**, port registration is based on the **Service Name**, not the underlying transport protocol. IANA recognizes that modern distributed systems often leverage HTTP/HTTPS as a framing layer to benefit from:
- Native header support
- Gzip/Brotli compression
- Robust TCP keep-alive management
- Universal library support

Running over HTTP doesn't remove the need for a dedicated port; a dedicated port is what separates protocol traffic from ordinary web traffic.

---

## 3. Security & Network Governance

Using a dedicated port like `22123` provides critical advantages for network administrators and autonomous node operators:

### Firewall Clarity
By segregating protocol traffic to a specific port, administrators can implement **Granular Security Policies**:
- **Ingress/Egress Filtering**: Allow port `22123` for data synchronization while strictly limiting port `80/443` for administrative or gateway access.
- **Traffic Shaping**: Prioritize protocol sync traffic at the router level without affecting standard web performance.
- **Auditability**: `netstat` and `lsof` provide immediate clarity on whether the Neusnet daemon is running, independent of whatever web servers might be on the machine.

---

## 4. The "Headless Node" Requirement

A primary goal of Neusnet is to run **headless**, with no other server in front of it.

If Neusnet were designed to exist only as an API path on Port 80 (e.g., `example.com/api/neusnet`), it would create a **Platform Dependency**:
- The user would be *forced* to install and configure a heavyweight web server (Nginx, Apache, Caddy) just to participate in the mesh.
- A dedicated port allows the Neusnet binary to be **self-contained**. It can run on a minimal storage appliance, a Raspberry Pi, or a NAS without any external dependencies.

---

## 5. Precedents in Modern Infrastructure

The industry standard for specialized services using HTTP/REST transports is to occupy a dedicated, non-standard port:

| Service | Port | Transport | Role |
| :--- | :--- | :--- | :--- |
| **CouchDB** | 5984 | HTTP | Database API |
| **Elasticsearch** | 9200 | HTTP | Search/Sync API |
| **Docker API** | 2375 | HTTP | Remote Orchestration |
| **IPFS Gateway** | 8080 | HTTP | Content Addressing |
| **Neusnet** | **22123** | **HTTP** | **Federated CAS Transport** |

---

## 6. In Production: Loopback Behind a Proxy

The port is the protocol's identity on a *local* machine: a fixed default that no other tool
claims. A public host does not need to be reached on it. TLS ends at a reverse proxy on `443`,
which routes the protocol paths (`/.well-known/neusnet/*` and the blob path) to the node on
`127.0.0.1:22123`, and everything else to the gateway on `127.0.0.1:23221`. Both ports stay
closed on the firewall.

- Peers address the node as `neus://<domain>` (`https`, port 443). The port number only appears
  in explicit `http://` peers on private networks.
- Path-based routing at the proxy takes the place of the port-based filtering in § 3. `netstat`
  still shows the daemon, on loopback.
- § 4 still holds: the proxy is something an operator adds for TLS and for sharing the domain, not
  something the node needs. Pulling content and private networks need none.

See [Running a node](../cli/running.md#behind-a-reverse-proxy) for the Caddy example.

---

## 7. Conclusion: Implementation First

`22123` is the hardcoded default for Edge Servers, and this document records why. Formal IANA registration will be sought once the protocol specification reaches version 1.0.
