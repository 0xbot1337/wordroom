// ############################################################################################################
// ##  TO FILL IN when the owner has a contract with an ERIP aggregator (a bank or a payment service).       ##
// ##  This is the only file that may know that aggregator's wire format. Nothing here is guessed: while     ##
// ##  `ready` is false, ERIP_PROVIDER=aggregator leaves payments off and the site keeps working.            ##
// ############################################################################################################
//
// How to fill it in, with the aggregator's API documentation open:
//  1. createInvoice: register the order at the aggregator. `order` is {number, amount, currency, plan}: amount in
//     kopecks, number is what the learner types in ERIP. It can be called twice for one order (the first answer got
//     lost), so use the number as the idempotency key. Pass `signal` to fetchImpl: it stops a request that hangs.
//     Return {invoice, url}: the aggregator's id of the invoice and an https link to pay (either may be null).
//  2. signature: return {given, expected} as Buffers: the signature that came with the request and the one
//     computed from `raw` (the untouched body bytes) and settings.notifySecret with the algorithm from the contract.
//     Do not compare them here: erip.js does it in constant time, before readNotification sees the body.
//  3. readNotification: return {paid, number, amount, currency, paymentId}. `paid` is true only for a completed
//     payment; amount is in kopecks (kopecks('39.00') from money.js); currency as letters, 'BYN' (not 933);
//     paymentId is the aggregator's id of this payment, the same one when it repeats the notification.
//  4. reply: the body the aggregator expects after a notification has been accepted.
//  5. Set ready: true, add the real examples from the documentation to server/test/plus.test.js, set
//     ERIP_PROVIDER=aggregator and ERIP_NOTIFY_SECRET, and give the aggregator the address
//     <PUBLIC_URL>/api/payments/erip/notify. More settings of the contract (keys, shop id) go to config.js.

const missing = () => {
  throw new Error('ERIP adapter is not filled in (server/src/payments/adapter.js)');
};

export const adapter = {
  ready: false,
  /** @returns {Promise<{invoice: string|null, url: string|null}>} */
  createInvoice: async (order, { settings, fetchImpl, signal }) => missing(order, settings, fetchImpl, signal),
  /** @returns {{given: Buffer, expected: Buffer}} */
  signature: ({ raw, headers }, settings) => missing(raw, headers, settings),
  /** @returns {{paid: boolean, number: string, amount: number, currency: string, paymentId: string}} */
  readNotification: ({ raw, headers }) => missing(raw, headers),
  reply: { ok: true },
};
