import { join } from "path";
import type { Subscription, SubscriptionLedger } from "../types";
import { canonicalStringify } from "./manifest";

const LEDGER_FILENAME = "subscriptions.json";
const LEDGER_VERSION = "1.0";

/**
 * Loads the subscription ledger from the storage root.
 *
 * @param storageRoot The root directory of the Neusnet storage.
 * @returns The subscription ledger.
 */
export async function loadSubscriptions(storageRoot: string):
Promise<SubscriptionLedger> {
  const path = join(storageRoot, LEDGER_FILENAME);
  const file = Bun.file(path);

  if (!(await file.exists())) {
    return {
      version: LEDGER_VERSION,
      updated: new Date().toISOString(),
      subscriptions: {},
    };
  }

  return await file.json();
}

/**
 * Saves the subscription ledger to the storage root.
 *
 * @param storageRoot The root directory of the Neusnet storage.
 * @param ledger The subscription ledger to save.
 * @returns A promise that resolves when the ledger is saved.
 */
export async function saveSubscriptions(
  storageRoot: string,
  ledger: SubscriptionLedger
): Promise<void> {
  const path = join(storageRoot, LEDGER_FILENAME);
  ledger.updated = new Date().toISOString();

  await Bun.write(path, canonicalStringify(ledger));
}

/**
 * Updates a subscription to a domain.
 *
 * @param storageRoot The root directory of the Neusnet storage.
 * @param domain The domain to subscribe to.
 * @param updates The updates to apply to the subscription.
 * @returns The updated subscription.
 */
export async function updateSubscription(
  storageRoot: string,
  domain: string,
  updates: Partial<Omit<Subscription, "domain" >>
): Promise<Subscription> {
  const ledger = await loadSubscriptions(storageRoot);

  const existing = ledger.subscriptions[domain] || {
    domain,
    last_checked: new Date().toISOString(),
    buckets: {}
  }

  const updated: Subscription = {
    ...existing,
    ...updates,
    buckets: {
      ...existing.buckets,
      ...(updates.buckets || {})
    },
    domain // Guardrail: domain is fixed
  }

  ledger.subscriptions[domain] = updated;
  await saveSubscriptions(storageRoot, ledger);

  return updated;
}

/**
 * Removes a subscription to a domain.
 *
 * @param storageRoot The root directory of the Neusnet storage.
 * @param domain The domain to remove the subscription from.
 * @returns A promise that resolves when the subscription is removed.
 */
export async function removeSubscription(
  storageRoot: string,
  domain: string
): Promise<void> {
  const ledger = await loadSubscriptions(storageRoot);

  if (ledger.subscriptions[domain]) {
    delete ledger.subscriptions[domain];
    await saveSubscriptions(storageRoot, ledger);
  }
}
