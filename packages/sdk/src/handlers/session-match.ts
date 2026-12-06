import type { Fianto } from '../client.js';
import { FiantoError } from '../core/errors.js';
import { usdc } from '../amounts.js';
import type { CheckoutSession, CheckoutSessionCreateParams } from '../types.js';

/** A field of the checkout params whose value the order's open session does not carry. */
export type MismatchedField = 'mode' | 'ui_mode' | 'payment_methods' | 'amount' | 'price_id';

/**
 * The order already has an OPEN checkout session whose terms differ from the ones just asked
 * for. `createCheckoutHandler` answers 409 `order_session_mismatch` and never cancels or
 * reissues it: a transaction the payer already built for the old session can still settle
 * after a cancel, so a cancel + recreate could charge the payer twice. Use a new `order_id` for
 * new terms (e.g. include a cart version), or cancel the old session yourself first.
 */
export class OrderSessionMismatchError extends FiantoError {
  override name = 'OrderSessionMismatchError';
  readonly code = 'order_session_mismatch';
  /** @internal Constructed only by `createCheckoutHandler`. */
  constructor(
    /** The open session's id (`fian_cs_…`). */
    readonly sessionId: string,
    /** Which of the params differ from it. */
    readonly fields: readonly MismatchedField[],
    orderId: string,
  ) {
    super(
      `Order ${orderId} already has an open checkout session (${sessionId}) with a different ${fields.join(', ')}. ` +
        'It was left untouched: use a new order_id for the new terms, or cancel that session first.',
    );
  }
}

/**
 * The order already has an OPEN checkout session, but the price it was asked for has since
 * ENDED. `createCheckoutHandler` answers the browser 422 `price_ended` and never reissues the
 * link. Its own code is `open_session_price_ended`, not the API's `price_ended`: it is the
 * SDK's refusal, not an API response, so it has no `status`, `headers` or `requestId`, and
 * `isFiantoError(e, 'price_ended')` (which narrows to `APIError`) is false for it. fianto
 * returns an order's open session without checking its price, and would refuse a new subscribe
 * on that session at the checkout page (`subscription_plan_failed`). The session is left open;
 * cancel it yourself, or sell a different price under a new `order_id`.
 */
export class OpenSessionPriceEndedError extends FiantoError {
  override name = 'OpenSessionPriceEndedError';
  readonly code = 'open_session_price_ended';
  /** @internal Constructed only by `createCheckoutHandler`. */
  constructor(
    /** The open session's id (`fian_cs_…`). */
    readonly sessionId: string,
    /** The ended price (`fian_price_…`). */
    readonly priceId: string,
    orderId: string,
  ) {
    super(
      `Order ${orderId} already has an open checkout session (${sessionId}), but price ${priceId} has ended. ` +
        'No new link was issued: sell a different price under a new order_id, or cancel that session.',
    );
  }
}

/**
 * A crypto-less OPEN session (card, PayPal or both) reads currency "USD" while its price stays
 * "USDC": both are 6-decimal base units of the same dollar, so the price's currency still matches.
 * (A session a card or PayPal paid reads "USD" too, but it is COMPLETED and never compared here.)
 * Whether the session is crypto-less is compared on its own, in `mismatchedFields`.
 */
function sameCurrency(a: string, b: string): boolean {
  const dollar = (currency: string) => (currency === 'USD' ? 'USDC' : currency);
  return dollar(a) === dollar(b);
}

/** A list that leaves crypto out (an absent list offers every method, crypto included). */
function cryptoLess(methods: CheckoutSessionCreateParams['payment_methods']): boolean {
  return methods !== undefined && !methods.includes('crypto');
}

function sameAmount(decimal: string, baseUnits: string): boolean {
  try {
    return usdc.toBaseUnits(decimal) === baseUnits;
  } catch {
    return false;
  }
}

/**
 * The params (as sent, with `ui_mode: 'popup'`) that the open `session` does not match.
 *
 * The session response echoes `mode`, `ui_mode`, `amount`, `currency` and `interval`, but not
 * `price_id` (nor `description`/`line_items`). A price_id checkout is therefore compared through
 * the price itself: prices are immutable apart from ending, so the session was opened for
 * this price only if the price's amount, currency and interval all match the session's ("USD"
 * and "USDC" count as one currency, see `sameCurrency`). Two different prices with identical
 * amount, currency and interval cannot be told apart this way.
 *
 * `payment_methods` is not echoed either, but an OPEN session reads currency "USD" exactly when
 * it was created without crypto, so crypto-less params are compared against that, on both paths.
 * What remains invisible: every list with crypto looks the same (`['crypto']`, `['crypto', 'card']`,
 * `['crypto', 'paypal']`, all three, an absent list), and so does every list without it
 * (`['card']`, `['paypal']`, `['card', 'paypal']`): card and PayPal are not visible on the session.
 *
 * Throws `OpenSessionPriceEndedError` when that price has ENDED (ending a product ends its
 * prices too): a new create for it would be refused with `price_ended`, so its open session is
 * not handed out again either.
 */
export async function mismatchedFields(
  client: Fianto,
  params: CheckoutSessionCreateParams,
  session: CheckoutSession,
): Promise<MismatchedField[]> {
  const fields: MismatchedField[] = [];
  if (session.mode !== params.mode) fields.push('mode');
  if (session.ui_mode !== 'popup') fields.push('ui_mode');
  if (cryptoLess(params.payment_methods) !== (session.currency === 'USD')) fields.push('payment_methods');
  if (params.amount !== undefined) {
    if (!sameAmount(params.amount, session.amount)) fields.push('amount');
  } else if (fields.length === 0) {
    // Only worth an API read when nothing else already rules the session out.
    const price = await client.prices.retrieve(params.price_id);
    if (price.status === 'ENDED') throw new OpenSessionPriceEndedError(session.id, price.id, params.order_id);
    if (price.amount !== session.amount || !sameCurrency(price.currency, session.currency) || price.interval !== session.interval) {
      fields.push('price_id');
    }
  }
  return fields;
}
