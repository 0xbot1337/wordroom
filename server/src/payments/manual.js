// "manual" provider: the owner has an ERIP service code but no aggregator with notifications. The learner pays
// in ERIP under ERIP_SERVICE_PATH with the order's payment number; the owner compares the bank statement with
// the orders and confirms them in the admin panel.

export function manualProvider() {
  return {
    name: 'manual',
    manual: true,
    async createInvoice() {
      return { invoice: null, url: null }; // nothing to register: the number and the path are enough
    },
    parseNotification: null, // nobody sends notifications: POST /api/payments/erip/notify answers payments_off
  };
}
