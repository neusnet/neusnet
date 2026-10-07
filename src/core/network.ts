import { Bonjour } from 'bonjour-service';
import networkAddress from 'network-address';
import { Logger } from './logger';

const log = new Logger('network');

/**
 * Handles LAN discovery and node advertisement via mDNS.
 */
let instance: Bonjour | null = null;

/**
 * Advertises this node on the local network using mDNS.
 * This protocol allows other nodes to perform domain-based discovery (e.g., example.local)
 * without manual IP configuration.
 *
 * @param domain - The Neusnet domain to advertise.
 * @param port - The port the protocol node is listening on.
 */
export function advertiseNode(domain: string, port: number) {
  if (!instance) {
    instance = new Bonjour();
  }

  // Get current LAN IP
  const localIp = networkAddress();

  // mDNS automatically appends .local; the suffix is stripped from the name to avoid 'example.local.local'.
  const serviceName = domain.replace(/\.local$/, "");

  // Advertisement is performed using the '_neusnet._tcp' service type.
  const service = instance.publish({
    name: serviceName,
    type: 'neusnet',
    protocol: 'tcp',
    port: port,
    host: `${serviceName}.local`, // Explicitly bind name to this host
    txt: {
      domain: domain,
      version: '1.0-alpha',
      ip: localIp
    }
  });

  service.on('up', () => {
    log.info(`📡 LAN Discovery: Node advertised as '${serviceName}.local' -> ${localIp}`);
    log.info(`🌐 Gateway available at: http://${serviceName}.local:${process.env.NEUS_GATEWAY_PORT || "23221"}`);
  });

  service.on('error', (err) => {
    console.error(`🚨 LAN Discovery Error:`, err);
  });

  return service;
}

/**
 * Stops all active mDNS advertisements.
 */
export function stopAdvertising() {
  if (instance) {
    instance.destroy();
    instance = null;
  }
}
