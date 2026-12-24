// Payment providers for subscription orders. A provider is
//   name, manual            'manual' = the owner confirms orders by hand
//   createInvoice(order)    → {invoice, url}; order: {number, amount (kopecks), currency, plan}
//   parseNotification(req)  → {paid, number, amount, currency, paymentId} of a request with a valid signature,
//                             or null instead of the function when the provider sends no notifications
//   reply                   body of the answer to an accepted notification
import { adapter as contractAdapter } from './adapter.js';
import { eripProvider } from './erip.js';
import { manualProvider } from './manual.js';

/**
 * @param {{provider: string|null, servicePath: string|null, notifySecret: string|null, adapter?: object}} settings
 *   config.payments; `adapter` replaces payments/adapter.js in tests
 * @returns {object|null} null = payments are off (nothing configured, or not completely)
 */
export function createPayments(settings, { fetchImpl, log } = {}) {
  const off = (reason) => {
    log?.warn(`payments are off: ${reason}`);
    return null;
  };
  switch (settings?.provider ?? null) {
    case null:
      return null;
    case 'manual':
      return settings.servicePath ? manualProvider() : off('ERIP_PROVIDER=manual needs ERIP_SERVICE_PATH');
    case 'aggregator': {
      const adapter = settings.adapter ?? contractAdapter;
      if (!adapter.ready) return off('server/src/payments/adapter.js is not filled in');
      if (!settings.notifySecret) return off('ERIP_PROVIDER=aggregator needs ERIP_NOTIFY_SECRET');
      return eripProvider(settings, adapter, { fetchImpl });
    }
    default:
      return off('ERIP_PROVIDER must be manual or aggregator');
  }
}
