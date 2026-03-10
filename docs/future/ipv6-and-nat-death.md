# Neusnet Future Outlook: IPv6 & the End-to-End Internet

Neusnet is built for the intended architecture of the internet: a transparent, end-to-end model restored by IPv6. By moving away from the "broken" NAT-filled era of the last 30 years, every machine can connect to the federation as a first-class edge server.

## The Philosophical Stance on NAT Traversal

A frequent question in decentralized networking is how to handle legacy NAT (Network Address Translation) environments. Neusnet intentionally avoids implementing complex NAT traversal mechanisms like STUN (Session Traversal Utilities for NAT) or TURN (Traversal Using Relays around NAT) today.

This is a strategic architectural choice. Just as Google Chrome was developed with a high RAM usage baseline—on the correct assumption that RAM would become abundant and cheap—Neusnet is built for a future where every home computer is a first-class citizen of the internet. We refuse to compromise the protocol's simplicity and security by building around the limitations of a dying architectural era (IPv4/NAT).

This transition eliminates the need for expensive VPS infrastructure and enables true decentralized data preservation by allowing any local machine to serve as a reliable node.

## Key Architectural Shifts

*   **End-to-End Transparency**: Every node receives a Global Unicast Address (GUA), returning the internet to its original "flat" design.
*   **Firewall as the New Boundary**: Security moves from being a side effect of NAT (technical limitation) to a stateful policy (permission). Neusnet nodes just need port `22123` allowed.
*   **Direct Mirroring**: Data moves directly between edge nodes without the need for expensive relay servers or third-party proxies.
*   **Self-Hosting by Default**: Eliminates the "VPS Tax" for federation, allowing the "edge" to exist on a user's desk.
*   **Discovery Stability**: Globally unique addresses eliminate IP-aliasing issues, making the federation more resilient.
