import { expectTypeOf } from 'vitest';
import type { Fianto } from './client.js';
import type {
  CardPayment, CardSubscription, CheckoutSession, CheckoutSessionCreateParams, CryptoPayment, CryptoSubscription, FiantoEvent,
  Order, OrderPayment, PaidSessionPayment, Payment, PaymentCard, PaymentMethod, PaymentTransfer, PaymentTransferSend, PaypalPayment, PaypalSubscription, Subscription,
  SubscriptionPaypalAccount,
} from './types.js';
import { isEventType } from './webhooks/events.js';

declare const fianto: Fianto;

const priceOnly: CheckoutSessionCreateParams = {
  price_id: 'fian_price_1', mode: 'subscription', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void priceOnly;

const amountWithDescription: CheckoutSessionCreateParams = {
  amount: '10.00', description: 'Coffee', mode: 'payment', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void amountWithDescription;

// @ts-expect-error an amount checkout without `description` must not type-check (A1).
const amountWithoutDescription: CheckoutSessionCreateParams = {
  amount: '10.00', mode: 'payment', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void amountWithoutDescription;

// @ts-expect-error price_id and amount are mutually exclusive.
const priceIdAndAmount: CheckoutSessionCreateParams = {
  price_id: 'fian_price_1', amount: '10.00', description: 'Coffee', mode: 'payment', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void priceIdAndAmount;

async function cursorRoundTrips(): Promise<void> {
  const orderPage = await fianto.orders.list({ status: 'PAID' });
  expectTypeOf(orderPage.next_cursor).toEqualTypeOf<string | null>();
  if (orderPage.next_cursor !== null) fianto.orders.list({ cursor: orderPage.next_cursor });

  const paymentPage = await fianto.payments.list();
  if (paymentPage.next_cursor !== null) fianto.payments.list({ cursor: paymentPage.next_cursor });

  const pricePage = await fianto.prices.list();
  if (pricePage.next_cursor !== null) fianto.prices.list({ cursor: pricePage.next_cursor });

  const productPage = await fianto.products.list();
  if (productPage.next_cursor !== null) fianto.products.list({ cursor: productPage.next_cursor });

  const subscriptionPage = await fianto.subscriptions.list();
  if (subscriptionPage.next_cursor !== null) fianto.subscriptions.list({ cursor: subscriptionPage.next_cursor });

  const eventPage = await fianto.events.list();
  if (eventPage.next_cursor !== null) fianto.events.list({ cursor: eventPage.next_cursor });
}
void cursorRoundTrips;

async function typedEventRetrieve(): Promise<void> {
  const event = await fianto.events.retrieve('evt_x');
  expectTypeOf(event).toEqualTypeOf<FiantoEvent>();
  expectTypeOf(event.object).toEqualTypeOf<'event'>();
  if (isEventType(event, 'order.paid')) {
    expectTypeOf(event.data.order_id).toEqualTypeOf<string>();
  }
}
void typedEventRetrieve;

// @ts-expect-error 'Event' is not an exported member of './index.js' — F12 renamed it to
type _EventIsNotExported = import('./index.js').Event;

expectTypeOf<CheckoutSession['network_fee_amount']>().toEqualTypeOf<string>();
expectTypeOf<Order['network_fee_amount']>().toEqualTypeOf<string>();
expectTypeOf<Payment['network_fee_amount']>().toEqualTypeOf<string>();
expectTypeOf<Subscription['network_fee_amount']>().toEqualTypeOf<string>();

declare const payment: Payment;
declare const order: Order;
declare const session: CheckoutSession;
declare const subscription: Subscription;

if (payment.method === 'crypto') {
  expectTypeOf(payment).toEqualTypeOf<CryptoPayment>();
  expectTypeOf(payment.gateway).toEqualTypeOf<'solana'>();
  expectTypeOf(payment.signature).toEqualTypeOf<string>();
  expectTypeOf(payment.slot).toEqualTypeOf<string | null>();
  expectTypeOf(payment.block_time).toEqualTypeOf<string | null>();
  expectTypeOf(payment.card).toEqualTypeOf<null>();
  expectTypeOf(payment.customer.wallet).toEqualTypeOf<string | null>();
}
if (payment.gateway === 'solana') expectTypeOf(payment.signature).toEqualTypeOf<string>();

if (payment.method === 'card') {
  expectTypeOf(payment).toEqualTypeOf<CardPayment>();
  expectTypeOf(payment.gateway).toEqualTypeOf<'stripe'>();
  expectTypeOf(payment.signature).toEqualTypeOf<null>();
  expectTypeOf(payment.slot).toEqualTypeOf<null>();
  expectTypeOf(payment.block_time).toEqualTypeOf<null>();
  expectTypeOf(payment.card).toEqualTypeOf<PaymentCard | null>();
  expectTypeOf(payment.card?.last4).toEqualTypeOf<string | null | undefined>();
  expectTypeOf(payment.card?.brand).toEqualTypeOf<string | null | undefined>();
  expectTypeOf(payment.customer.wallet).toEqualTypeOf<null>();
}
if (payment.method === 'paypal') {
  expectTypeOf(payment).toEqualTypeOf<PaypalPayment>();
  expectTypeOf(payment.gateway).toEqualTypeOf<'paypal'>();
  expectTypeOf(payment.signature).toEqualTypeOf<null>();
  expectTypeOf(payment.slot).toEqualTypeOf<null>();
  expectTypeOf(payment.block_time).toEqualTypeOf<null>();
  expectTypeOf(payment.card).toEqualTypeOf<null>();
  expectTypeOf(payment.currency).toEqualTypeOf<'USD'>();
  expectTypeOf(payment.customer.wallet).toEqualTypeOf<null>();
}
if (payment.gateway === 'paypal') expectTypeOf(payment.method).toEqualTypeOf<'paypal'>();
if (payment.method !== 'card') {
  expectTypeOf(payment.method).toEqualTypeOf<'crypto' | 'paypal'>();
  expectTypeOf(payment.signature).toEqualTypeOf<string | null>();
}

export function railOf(method: Payment['method']): string {
  switch (method) {
    case 'card': return 'card';
    case 'paypal': return 'paypal';
    case 'crypto': return 'crypto';
    default: {
      const unreachable: never = method;
      return unreachable;
    }
  }
}
export function railWithoutPaypal(method: Payment['method']): string {
  switch (method) {
    case 'card': return 'card';
    case 'crypto': return 'crypto';
    default: {
      // @ts-expect-error 'paypal' is not handled, so it reaches the never check.
      const unreachable: never = method;
      return unreachable;
    }
  }
}

// @ts-expect-error signature is null on the card branch
const unnarrowedSignature: string = payment.signature;
void unnarrowedSignature;
expectTypeOf(payment.method).toEqualTypeOf<PaymentMethod>();

expectTypeOf(payment.currency).toEqualTypeOf<'USDC' | 'USD'>();
if (payment.method === 'crypto') expectTypeOf(payment.currency).toEqualTypeOf<'USDC'>();
if (payment.method === 'card') expectTypeOf(payment.currency).toEqualTypeOf<'USD'>();
if (payment.method === 'paypal') expectTypeOf(payment.currency).toEqualTypeOf<'USD'>();
expectTypeOf<CardPayment['refunded_amount']>().toEqualTypeOf<string>();
expectTypeOf<CryptoPayment['refund_status']>().toEqualTypeOf<'none' | 'partial' | 'full'>();
expectTypeOf(session.currency).toEqualTypeOf<'USDC' | 'USD'>();
expectTypeOf(order.currency).toEqualTypeOf<'USDC' | 'USD'>();

if (subscription.method === 'crypto') {
  expectTypeOf(subscription).toEqualTypeOf<CryptoSubscription>();
  expectTypeOf(subscription.customer.wallet).toEqualTypeOf<string>();
  expectTypeOf(subscription.currency).toEqualTypeOf<'USDC'>();
  expectTypeOf(subscription.card).toEqualTypeOf<null>();
  expectTypeOf(subscription.gateway).toEqualTypeOf<'solana'>();
}
if (subscription.method === 'card') {
  expectTypeOf(subscription).toEqualTypeOf<CardSubscription>();
  expectTypeOf(subscription.customer.wallet).toEqualTypeOf<null>();
  expectTypeOf(subscription.currency).toEqualTypeOf<'USD'>();
  expectTypeOf(subscription.card).toEqualTypeOf<PaymentCard | null>();
  expectTypeOf(subscription.gateway).toEqualTypeOf<'stripe'>();
  expectTypeOf(subscription.paypal_account).toEqualTypeOf<undefined>();
  expectTypeOf(subscription.paypal_subscription_id).toEqualTypeOf<undefined>();
}
if (subscription.method === 'paypal') {
  expectTypeOf(subscription).toEqualTypeOf<PaypalSubscription>();
  expectTypeOf(subscription.customer.wallet).toEqualTypeOf<null>();
  expectTypeOf(subscription.currency).toEqualTypeOf<'USD'>();
  expectTypeOf(subscription.card).toEqualTypeOf<null>();
  expectTypeOf(subscription.gateway).toEqualTypeOf<'paypal'>();
  expectTypeOf(subscription.paypal_account).toEqualTypeOf<SubscriptionPaypalAccount | null>();
  if (subscription.paypal_account) {
    expectTypeOf(subscription.paypal_account.email).toEqualTypeOf<string>();
    expectTypeOf(subscription.paypal_account.consent).toEqualTypeOf<{ at: string; text: string; version: string } | null>();
  }
  expectTypeOf(subscription.paypal_subscription_id).toEqualTypeOf<string | undefined>();
}
if (subscription.method === 'crypto') {
  expectTypeOf(subscription.paypal_account).toEqualTypeOf<undefined>();
  expectTypeOf(subscription.paypal_subscription_id).toEqualTypeOf<undefined>();
}
expectTypeOf(subscription.customer.email).toEqualTypeOf<string | null>();
expectTypeOf(subscription.latest_payment).toEqualTypeOf<Subscription['latest_payment']>();

expectTypeOf(order.payment).toEqualTypeOf<OrderPayment>();
if (order.payment.id === null) {
  expectTypeOf(order.payment.signature).toEqualTypeOf<null>();
  expectTypeOf(order.payment.gateway).toEqualTypeOf<null>();
  expectTypeOf(order.payment.method).toEqualTypeOf<null>();
} else {
  expectTypeOf(order.payment.id).toEqualTypeOf<string>();
  expectTypeOf(order.payment.method).toEqualTypeOf<PaymentMethod>();
}
if (order.payment.method === 'crypto') expectTypeOf(order.payment.signature).toEqualTypeOf<string>();
if (order.payment.method === 'card') {
  expectTypeOf(order.payment.signature).toEqualTypeOf<null>();
  expectTypeOf(order.payment.id).toEqualTypeOf<string>();
}
if (order.payment.method === 'paypal') {
  expectTypeOf(order.payment.signature).toEqualTypeOf<null>();
  expectTypeOf(order.payment.gateway).toEqualTypeOf<'paypal'>();
}
// @ts-expect-error a PayPal order payment has no signature
const paypalWithSignature: OrderPayment = { id: 'fian_pay_1', signature: 'sig', gateway: 'paypal', method: 'paypal' };
void paypalWithSignature;
// @ts-expect-error a paid order payment never mixes the rails
const mixedOrderPayment: OrderPayment = { id: 'fian_pay_1', signature: 'sig', gateway: 'stripe', method: 'card' };
void mixedOrderPayment;
// @ts-expect-error an unpaid order payment is all null, never half
const halfUnpaid: OrderPayment = { id: null, signature: null, gateway: 'solana', method: null };
void halfUnpaid;

expectTypeOf(session.payment).toEqualTypeOf<PaidSessionPayment | null>();
// @ts-expect-error the all-null branch exists only in the session EVENT payload (Task 1b)
const allNullSessionPayment: CheckoutSession['payment'] = { id: null, status: null, signature: null, gateway: null, method: null };
void allNullSessionPayment;
if (session.payment?.method === 'card') {
  expectTypeOf(session.payment.signature).toEqualTypeOf<null>();
  expectTypeOf(session.payment.gateway).toEqualTypeOf<'stripe'>();
  expectTypeOf(session.payment.status).toEqualTypeOf<'PROCESSING' | 'CONFIRMED' | 'SUCCEEDED' | 'FAILED'>();
}
if (session.payment?.method === 'crypto') expectTypeOf(session.payment.signature).toEqualTypeOf<string>();
if (session.payment?.method === 'paypal') {
  expectTypeOf(session.payment.signature).toEqualTypeOf<null>();
  expectTypeOf(session.payment.gateway).toEqualTypeOf<'paypal'>();
}

expectTypeOf<NonNullable<CheckoutSessionCreateParams['payment_methods']>>().toEqualTypeOf<PaymentMethod[]>();
const cardOnly: CheckoutSessionCreateParams = { ...amountWithDescription, payment_methods: ['card'] };
const bothRails: CheckoutSessionCreateParams = { ...amountWithDescription, payment_methods: ['crypto', 'card'] };
const paypalOnly: CheckoutSessionCreateParams = { ...amountWithDescription, payment_methods: ['paypal'] };
const cryptoLess: CheckoutSessionCreateParams = { ...amountWithDescription, payment_methods: ['card', 'paypal'] };
const allRails: CheckoutSessionCreateParams = { ...amountWithDescription, payment_methods: ['crypto', 'card', 'paypal'] };
void cardOnly; void bothRails; void paypalOnly; void cryptoLess; void allRails;
// @ts-expect-error 'venmo' is not a payment method
const venmo: CheckoutSessionCreateParams = { ...amountWithDescription, payment_methods: ['venmo'] };
void venmo;
const noMethods: CheckoutSessionCreateParams = { ...amountWithDescription, payment_methods: [] };
void noMethods;

const anonymousCardPayment: CardPayment = {
  id: 'fian_pay_1', object: 'payment', status: 'SUCCEEDED', gateway: 'stripe', method: 'card', card: null,
  order_id: 'o-1', checkout_session_id: 'fian_cs_1', amount: '25000000', fee_amount: '0', network_fee_amount: '0',
  total_amount: '25000000', refund_status: 'none', refunded_amount: '0', currency: 'USD',
  customer: { id: null, wallet: null, email: null }, signature: null, slot: null, block_time: null,
  created_at: '2026-11-13T00:00:00.000Z', succeeded_at: '2026-11-13T00:00:00.000Z', failed_at: null, network: 'mainnet',
};
void anonymousCardPayment;
// @ts-expect-error a card payment has no signature
const cardWithSignature: CardPayment = { ...anonymousCardPayment, signature: 'sig' };
void cardWithSignature;
// @ts-expect-error a card subscriber has no wallet
const cardSubscriberWithWallet: CardSubscription['customer'] = { id: null, wallet: 'W', email: null, reference: null };
void cardSubscriberWithWallet;
const paypalPaymentLiteral: PaypalPayment = {
  ...anonymousCardPayment, gateway: 'paypal', method: 'paypal', card: null,
  customer: { id: 'fian_cus_1', wallet: null, email: 'buyer@example.com' },
};
void paypalPaymentLiteral;
// @ts-expect-error a PayPal payment has no card
const paypalWithCard: PaypalPayment = { ...paypalPaymentLiteral, card: { brand: 'visa', last4: '4242' } };
void paypalWithCard;
// @ts-expect-error a PayPal payment has no signature
const paypalPaymentWithSignature: PaypalPayment = { ...paypalPaymentLiteral, signature: 'sig' };
void paypalPaymentWithSignature;
// @ts-expect-error a PayPal subscriber has no wallet
const paypalSubscriberWithWallet: PaypalSubscription['customer'] = { id: null, wallet: 'W', email: null, reference: null };
void paypalSubscriberWithWallet;
// @ts-expect-error a card payer has no wallet
const cardPayerWithWallet: CardPayment['customer'] = { id: null, wallet: 'W', email: null };
void cardPayerWithWallet;

// @ts-expect-error a card subscription never carries PayPal's subscription id.
const cardWithPaypalId: Pick<CardSubscription, 'paypal_subscription_id'> = { paypal_subscription_id: 'I-1' };
void cardWithPaypalId;

expectTypeOf(payment.transfer).toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf(order.payment.transfer).toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf(session.payment?.transfer).toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf<CryptoPayment['transfer']>().toEqualTypeOf<PaymentTransfer | undefined>();
expectTypeOf<CardPayment['transfer']>().toEqualTypeOf<undefined>();
expectTypeOf<PaypalPayment['transfer']>().toEqualTypeOf<undefined>();
if (order.payment.id === null) expectTypeOf(order.payment.transfer).toEqualTypeOf<undefined>();
expectTypeOf<PaymentTransfer['sent_amount']>().toEqualTypeOf<string | null>();
expectTypeOf<PaymentTransfer['delivery_fee_amount']>().toEqualTypeOf<string | null>();
expectTypeOf<PaymentTransfer['extra_amount']>().toEqualTypeOf<string | null>();
expectTypeOf<PaymentTransfer['sends']>().toEqualTypeOf<PaymentTransferSend[]>();
expectTypeOf<PaymentTransferSend['chain_id']>().toEqualTypeOf<number | null>();
expectTypeOf<PaymentTransferSend['source_network']>().toEqualTypeOf<string | null>();
expectTypeOf<PaymentTransferSend['source_sender']>().toEqualTypeOf<string | null>();
expectTypeOf<PaymentTransferSend['signature']>().toEqualTypeOf<string>();
const orderPaymentBeforeTransfer: OrderPayment = { id: 'fian_pay_1', signature: 'sig', gateway: 'solana', method: 'crypto' };
void orderPaymentBeforeTransfer;
declare const transferBlock: PaymentTransfer;
// @ts-expect-error a card payment is never made by transfer
const cardByTransfer: OrderPayment = { id: 'fian_pay_1', signature: null, gateway: 'stripe', method: 'card', transfer: transferBlock };
void cardByTransfer;
