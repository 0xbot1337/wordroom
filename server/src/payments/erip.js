// "aggregator" provider: everything that is the same for any ERIP aggregator. The wire format is in adapter.js.
import { createHash, timingSafeEqual } from 'node:crypto';

const INVOICE_TIMEOUT_MS = 10_000;

/** code: 'bad_signature' | 'bad_notification' */
export class NotificationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** Constant-time comparison. Hashing first hides the length too; an empty or short value never matches. */
export function sameSignature(given, expected) {
  if (!Buffer.isBuffer(given) || !Buffer.isBuffer(expected) || expected.length < 16) return false;
  const digest = (bytes) => createHash('sha256').update(bytes).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

const text = (value, max) => (typeof value === 'string' && value.length > 0 && value.length <= max ? value : null);
const httpsUrl = (value) => (text(value, 2000) && /^https:\/\//i.test(value) && URL.canParse(value) ? value : null);

export function eripProvider(settings, adapter, { fetchImpl = fetch } = {}) {
  return {
    name: 'erip',
    manual: false,
    reply: adapter.reply ?? { ok: true },

    async createInvoice(order) {
      const signal = AbortSignal.timeout(INVOICE_TIMEOUT_MS);
      const made = await adapter.createInvoice(order, { settings, fetchImpl, signal });
      // Never null: an order without an invoice counts as not registered (routes/plus.js).
      return { invoice: text(made?.invoice, 200) ?? order.number, url: httpsUrl(made?.url) };
    },

    /**
     * @param {{raw: Buffer, headers: Record<string, string>}} request
     * @returns {{paid: false} | {paid: true, number: string, amount: number, currency: string, paymentId: string}}
     * @throws {NotificationError}
     */
    parseNotification(request) {
      let signature = null;
      try {
        signature = adapter.signature(request, settings);
      } catch {
        // no signature in the request, or a body the adapter cannot read
      }
      if (!sameSignature(signature?.given, signature?.expected)) throw new NotificationError('bad_signature');
      let data;
      try {
        data = adapter.readNotification(request);
      } catch {
        throw new NotificationError('bad_notification');
      }
      if (data?.paid !== true) return { paid: false };
      const { number, amount, currency, paymentId } = data;
      const valid = text(number, 40) && text(paymentId, 200) && text(currency, 10) && Number.isSafeInteger(amount) && amount > 0;
      if (!valid) throw new NotificationError('bad_notification');
      return { paid: true, number, amount, currency, paymentId };
    },
  };
}
