// Type-level checks only — see `../core/errors.test-d.ts` for why this is a `*.test-d.ts` file
// (compiled by `tsc -p tsconfig.json` under `pnpm typecheck`, never run by vitest).
//
// F1: `switch (event.type)` over what `verifyWebhook` returns must narrow `event.data` with no
// cast. F2: `event.id` must type-check once the URL probe (which has no id) is ruled out.
import { expectTypeOf } from 'vitest';
import type { CryptoPayment, PaymentCard, PaymentTransfer } from '../types.js';
import {
  isKnownEventType, refundDelta, sampleEvent, verifyWebhook,
  type FiantoWebhookEvent, type PaymentDisputedEvent, type PaymentRefundedEvent, type TransferRefundDueEvent, type UnknownWebhookEvent, type WebhookEvent,
  type WebhookEventMap, type WebhookEventOf, type WebhookEventType,
} from './index.js';

declare const rawBody: string;
declare const headers: Headers;

export async function narrowsTheVerifiedEvent(): Promise<void> {
  const event = await verifyWebhook(rawBody, headers);
  expectTypeOf(event).toEqualTypeOf<WebhookEvent>();
  switch (event.type) {
    case 'order.paid':
      expectTypeOf(event.data.order_id).toEqualTypeOf<string>();
      // Absent on events created before one-time payments carried the network fee (October 2026): optional.
      expectTypeOf(event.data.network_fee_amount).toEqualTypeOf<string | undefined>();
      expectTypeOf(event.id).toEqualTypeOf<string>();
      break;
    case 'subscription.renewed':
      expectTypeOf(event.data.current_period_index).toEqualTypeOf<number>();
      // Absent on events created before the renewal network fee (October 2026): optional.
      expectTypeOf(event.data.network_fee_amount).toEqualTypeOf<string | undefined>();
      expectTypeOf(event.data.total_amount).toEqualTypeOf<string>();
      break;
    case 'checkout.session.completed':
      expectTypeOf(event.data.network_fee_amount).toEqualTypeOf<string | undefined>();
      break;
    case 'endpoint.verification':
      expectTypeOf(event.data.challenge).toEqualTypeOf<string>();
      // @ts-expect-error the URL probe carries no id.
      void event.id;
      break;
    default:
      // Every business event has an id; only the probe (handled above) does not.
      expectTypeOf(event.id).toEqualTypeOf<string>();
  }
}

export async function idAfterRulingOutTheProbe(): Promise<void> {
  const event = await verifyWebhook(rawBody, headers);
  if (event.type === 'endpoint.verification') return;
  expectTypeOf(event).toEqualTypeOf<FiantoWebhookEvent>();
  expectTypeOf(event.id).toEqualTypeOf<string>();
}

declare const type: string;
if (isKnownEventType(type)) {
  expectTypeOf(type).toEqualTypeOf<WebhookEventType>();
}

// Kept for defensive code that handles types newer than this SDK.
declare const unknownEvent: UnknownWebhookEvent;
expectTypeOf(unknownEvent.data).toEqualTypeOf<unknown>();

// Card payments (November 2026): the payment says how it was paid, and an event stored before
// then has no `gateway`/`method` at all, which reads as crypto.
declare const orderPaid: WebhookEventOf<'order.paid'>;

export function narrowsAnOldOrderEventWithNoMethodAsCrypto(): void {
  const payment = orderPaid.data.payment;
  if (payment.method === undefined && payment.id !== null) {
    expectTypeOf(payment.signature).toEqualTypeOf<string>();
    expectTypeOf(payment.gateway).toEqualTypeOf<'solana' | undefined>();
  }
  if (payment.method !== 'card' && payment.method !== 'paypal' && payment.id !== null) {
    expectTypeOf(payment.signature).toEqualTypeOf<string>();
  }
  if (payment.method === 'card') {
    expectTypeOf(payment.signature).toEqualTypeOf<null>();
    expectTypeOf(payment.gateway).toEqualTypeOf<'stripe'>();
  }
  if (payment.method === 'paypal') {
    expectTypeOf(payment.signature).toEqualTypeOf<null>();
    expectTypeOf(payment.gateway).toEqualTypeOf<'paypal'>();
    expectTypeOf(payment.id).toEqualTypeOf<string>();
  }
  // "card, else crypto" is no longer enough: a PayPal payment is not card and has no signature.
  if (payment.method !== 'card' && payment.id !== null) {
    expectTypeOf(payment.signature).toEqualTypeOf<string | null>();
  }
  if (payment.id === null) {
    expectTypeOf(payment.signature).toEqualTypeOf<null>();
    expectTypeOf(payment.method).toEqualTypeOf<null | undefined>();
  }
  // The order's currency is not narrowed by the payment (the spec union stays).
  expectTypeOf(orderPaid.data.currency).toEqualTypeOf<'USDC' | 'USD'>();
}

// An old event's payment with no gateway or method is still a valid crypto payment.
const oldPayment: WebhookEventMap['order.paid']['payment'] = { id: 'fian_pay_1', signature: 'sig' };
void oldPayment;
// @ts-expect-error a card payment has no signature.
const cardWithSignature: WebhookEventMap['order.paid']['payment'] = { id: 'fian_pay_1', signature: 'sig', gateway: 'stripe', method: 'card' };
void cardWithSignature;
// @ts-expect-error a crypto payment always has its signature.
const cryptoWithoutSignature: WebhookEventMap['order.paid']['payment'] = { id: 'fian_pay_1', signature: null, gateway: 'solana', method: 'crypto' };
void cryptoWithoutSignature;
const paypalPayment: WebhookEventMap['order.paid']['payment'] = { id: 'fian_pay_1', signature: null, gateway: 'paypal', method: 'paypal' };
void paypalPayment;
// @ts-expect-error a PayPal payment has no signature.
const paypalWithSignature: WebhookEventMap['order.paid']['payment'] = { id: 'fian_pay_1', signature: 'sig', gateway: 'paypal', method: 'paypal' };
void paypalWithSignature;
// @ts-expect-error a PayPal payment never names the Stripe gateway.
const paypalViaStripe: WebhookEventMap['order.paid']['payment'] = { id: 'fian_pay_1', signature: null, gateway: 'stripe', method: 'paypal' };
void paypalViaStripe;

declare const sessionCompleted: WebhookEventOf<'checkout.session.completed'>;
export function narrowsTheSessionEventPayment(): void {
  const payment = sessionCompleted.data.payment;
  if (payment.method === 'card') {
    expectTypeOf(payment.signature).toEqualTypeOf<null>();
    expectTypeOf(payment.status).toEqualTypeOf<'PROCESSING' | 'CONFIRMED' | 'SUCCEEDED' | 'FAILED' | undefined>();
  }
  if (payment.method === 'paypal') {
    expectTypeOf(payment.signature).toEqualTypeOf<null>();
    expectTypeOf(payment.gateway).toEqualTypeOf<'paypal'>();
  }
  // The session event keeps the all-null payment (the v1 session has `payment: null` instead).
  if (payment.id === null) expectTypeOf(payment.status).toEqualTypeOf<null | undefined>();
}

declare const subscriptionRenewed: WebhookEventOf<'subscription.renewed'>;
export function narrowsTheSubscriptionEventByMethod(): void {
  const data = subscriptionRenewed.data;
  if (data.method === 'card') {
    expectTypeOf(data.currency).toEqualTypeOf<'USD'>();
    expectTypeOf(data.customer.wallet).toEqualTypeOf<null>();
    expectTypeOf(data.card).toEqualTypeOf<PaymentCard | null>();
    // Only a PayPal subscription has PayPal's own subscription id.
    expectTypeOf(data.paypal_subscription_id).toEqualTypeOf<undefined>();
  } else if (data.method === 'paypal') {
    expectTypeOf(data.gateway).toEqualTypeOf<'paypal'>();
    expectTypeOf(data.currency).toEqualTypeOf<'USD'>();
    expectTypeOf(data.customer.wallet).toEqualTypeOf<null>();
    expectTypeOf(data.card).toEqualTypeOf<null>();
    // Absent on an older PayPal subscription (made before PayPal ran the billing).
    expectTypeOf(data.paypal_subscription_id).toEqualTypeOf<string | undefined>();
  } else {
    // `method` is absent on an event stored before card subscriptions: still crypto.
    expectTypeOf(data.method).toEqualTypeOf<'crypto' | undefined>();
    expectTypeOf(data.currency).toEqualTypeOf<'USDC'>();
    expectTypeOf(data.customer.wallet).toEqualTypeOf<string>();
    expectTypeOf(data.paypal_subscription_id).toEqualTypeOf<undefined>();
  }
}

declare const duplicate: WebhookEventOf<'order.duplicate_payment'>;
export function narrowsTheDuplicate(): void {
  if (duplicate.data.duplicate.gateway === 'stripe') expectTypeOf(duplicate.data.duplicate.signature).toEqualTypeOf<null>();
  else if (duplicate.data.duplicate.gateway === 'paypal') expectTypeOf(duplicate.data.duplicate.signature).toEqualTypeOf<null>();
  else expectTypeOf(duplicate.data.duplicate.signature).toEqualTypeOf<string>();
  expectTypeOf(duplicate.data.duplicate.gateway).toEqualTypeOf<'stripe' | 'paypal' | undefined>();
}
const paypalDuplicate: WebhookEventMap['order.duplicate_payment']['duplicate'] = { signature: null, amount: '25000000', gateway: 'paypal' };
void paypalDuplicate;
// @ts-expect-error a PayPal duplicate has no signature.
const paypalDuplicateWithSignature: WebhookEventMap['order.duplicate_payment']['duplicate'] = { signature: 'sig', amount: '1', gateway: 'paypal' };
void paypalDuplicateWithSignature;

declare const refunded: WebhookEventOf<'payment.refunded'>;
declare const cryptoEventPayment: Omit<CryptoPayment, 'network'>;
declare const disputed: WebhookEventOf<'payment.disputed'>;
export function typesTheRefundAndDisputeEvents(): void {
  expectTypeOf(refunded.data).toEqualTypeOf<PaymentRefundedEvent>();
  expectTypeOf(refunded.data.refund.status).toEqualTypeOf<'succeeded' | 'dispute_lost' | 'failed' | 'reversed'>();
  expectTypeOf(refunded.data.refund.applied_amount).toEqualTypeOf<string>();
  expectTypeOf(refundDelta(refunded.data)).toEqualTypeOf<bigint>();
  if (refunded.data.payment.method === 'crypto') expectTypeOf(refunded.data.payment.signature).toEqualTypeOf<string>();
  if (refunded.data.payment.method === 'paypal') {
    expectTypeOf(refunded.data.payment.signature).toEqualTypeOf<null>();
    expectTypeOf(refunded.data.payment.card).toEqualTypeOf<null>();
    expectTypeOf(refunded.data.payment.currency).toEqualTypeOf<'USD'>();
  }
  expectTypeOf(refunded.data.refund.gateway).toEqualTypeOf<'solana' | 'stripe' | 'paypal'>();
  // The event's payment is the v1 payment without `network` (the envelope carries it).
  // @ts-expect-error no network inside the event's payment.
  void refunded.data.payment.network;
  expectTypeOf(disputed.data).toEqualTypeOf<PaymentDisputedEvent>();
  // A dispute is on a card or a PayPal payment, never a crypto one.
  expectTypeOf(disputed.data.payment.method).toEqualTypeOf<'card' | 'paypal'>();
  expectTypeOf(disputed.data.payment.gateway).toEqualTypeOf<'stripe' | 'paypal'>();
  if (disputed.data.payment.method === 'paypal') {
    expectTypeOf(disputed.data.payment.card).toEqualTypeOf<null>();
    expectTypeOf(disputed.data.payment.signature).toEqualTypeOf<null>();
  } else {
    expectTypeOf(disputed.data.payment.card).toEqualTypeOf<PaymentCard | null>();
  }
  // @ts-expect-error a crypto payment is never disputed.
  const cryptoDisputed: PaymentDisputedEvent['payment'] = cryptoEventPayment;
  void cryptoDisputed;
  expectTypeOf(disputed.data.dispute.status).toEqualTypeOf<'needs_response' | 'under_review' | 'won' | 'lost' | 'accepted' | 'closed'>();
}

declare const invoicePaid: WebhookEventOf<'invoice.paid'>;
declare const recorded: WebhookEventOf<'invoice.payment_recorded'>;
declare const creditNote: WebhookEventOf<'credit_note.issued'>;
expectTypeOf(invoicePaid.data.total).toEqualTypeOf<string>();
expectTypeOf(creditNote.data.kind).toEqualTypeOf<'invoice' | 'credit_note'>();
expectTypeOf(recorded.data.external_payment_id).toEqualTypeOf<string>();

declare const refundDue: WebhookEventOf<'transfer.refund_due'>;
expectTypeOf(refundDue.data).toEqualTypeOf<TransferRefundDueEvent>();
expectTypeOf(refundDue.data.refund_item.kind).toEqualTypeOf<'overpaid' | 'short' | 'late' | 'duplicate' | 'sol' | 'relay_refund'>();
// USDC from another network (cross-chain): optional keys, present only on such items.
expectTypeOf(refundDue.data.refund_item.source_network).toEqualTypeOf<string | undefined>();
expectTypeOf(refundDue.data.refund_item.source_sender).toEqualTypeOf<string | undefined>();
expectTypeOf(refundDue.data.refund_item.refund_tx).toEqualTypeOf<string | undefined>();
expectTypeOf(refundDue.data.refund_item.refund_wallet).toEqualTypeOf<string | undefined>();
expectTypeOf(refundDue.data.refund_item.amount).toEqualTypeOf<string>();
expectTypeOf(refundDue.data.order_id).toEqualTypeOf<string>();
expectTypeOf(refundDue.data.payer_email).toEqualTypeOf<string | undefined>();
// @ts-expect-error a refund_due event has no payment key.
void refundDue.data.payment;

// Payments made by transfer: `transfer` is optional everywhere, absent on older events.
expectTypeOf(orderPaid.data.payment.transfer).toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf(sessionCompleted.data.payment.transfer).toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf(refunded.data.payment.transfer).toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf(disputed.data.payment.transfer).toEqualTypeOf<undefined>();
expectTypeOf(invoicePaid.data.payment.transfer).toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf(refunded.data.refund.chain_id).toEqualTypeOf<number | null | undefined>();
expectTypeOf(refunded.data.refund.signature).toEqualTypeOf<string | null | undefined>();

// sampleEvent's `method` is offered only where the event has that form.
sampleEvent('order.paid', { method: 'card' });
sampleEvent('order.paid', { method: 'paypal' });
sampleEvent('payment.disputed', { method: 'card' });
sampleEvent('payment.disputed', { method: 'paypal' });
sampleEvent('subscription.renewed', { method: 'paypal' });
// @ts-expect-error a dispute is on a card or PayPal payment, never a crypto one.
sampleEvent('payment.disputed', { method: 'crypto' });
// @ts-expect-error an expired order was never paid, so it has no PayPal form.
sampleEvent('order.expired', { method: 'paypal' });
// @ts-expect-error test.event has no payment method.
sampleEvent('test.event', { method: 'paypal' });
// @ts-expect-error not a payment method.
sampleEvent('order.paid', { method: 'venmo' });
declare const anyType: WebhookEventType;
sampleEvent(anyType, { method: 'card' });

// The way to branch on the rail: `method === 'card'`, then `method === 'paypal'`, then `else`
// for crypto. Never test `=== 'crypto'`: an event stored before card payments has no `method` key
// at all, and such a payment is crypto, so it would fall through every branch. And never stop at
// card-then-else: a PayPal payment would land in the crypto branch with a null signature.
export function branchesOnCardThenPaypalThenElse(): void {
  const payment = orderPaid.data.payment;
  if (payment.id === null) return;
  if (payment.method === 'card') {
    expectTypeOf(payment.signature).toEqualTypeOf<null>();
  } else if (payment.method === 'paypal') {
    expectTypeOf(payment.signature).toEqualTypeOf<null>();
    expectTypeOf(payment.gateway).toEqualTypeOf<'paypal'>();
  } else {
    // Crypto, including an old event with no method key.
    expectTypeOf(payment.signature).toEqualTypeOf<string>();
    expectTypeOf(payment.method).toEqualTypeOf<'crypto' | undefined>();
  }
}

// The old card-then-else rule: the else branch now holds PayPal too, so its signature may be null.
export function cardThenElseNoLongerMeansCrypto(): void {
  const payment = orderPaid.data.payment;
  if (payment.id === null || payment.method === 'card') return;
  expectTypeOf(payment.method).toEqualTypeOf<'crypto' | 'paypal' | undefined>();
  // @ts-expect-error a PayPal payment in the else branch has signature null.
  const signature: string = payment.signature;
  void signature;
}
