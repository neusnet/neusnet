/**
 * Defines how this node participates in the network.
 */
export enum ParticipationMode {
  /** Download and use files, but don't tell anyone you have them. */
  PRIVATE = "private",
  /** Share only with peers on the local network (mDNS). */
  LOCAL = "local",
  /** Actively seed to the public internet via the Relay. */
  PUBLIC = "public"
}

/**
 * A user's subscription to a remote Neusnet domain.
 */
export interface Subscription {
  domain: string;
  last_checked: string;
  buckets: {
    [bucketId: string]: {
      participation: ParticipationMode;
      target_path?: string;
    }
  };
  /** Physical performance: How many files were synced vs announced */
  synced_count?: number;
  total_count?: number;
}

/**
 * The subscription ledger file (subscriptions.json).
 */
export interface SubscriptionLedger {
  version: string;
  updated: string;
  subscriptions: Record<string, Subscription>;
}

/**
 * Global configuration for the local Neusnet daemon.
 */
export interface LocalConfiguration {
  storagePath: string;
  port: number;
  identity?: {
    domain: string;
    privateKeyPath: string;
  };
}

/**
 * Represents a keypair for signing and verifying messages.
 */
export interface KeyPair {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}
