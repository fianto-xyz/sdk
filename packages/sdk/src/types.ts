import type { components, operations } from './generated/api.js';
import type { UnknownWebhookEvent, WebhookEventOf, WebhookEventType } from './webhooks/events.js';

type S = components['schemas'];
type Query<Op extends keyof operations> = NonNullable<operations[Op]['parameters']['query']>;

export type Application = S['ApiApplicationResponse'];

/**
 * How the payer paid: `crypto` (a wallet, on Solana), `card` (through the merchant's Stripe) or
 * `paypal` (through the merchant's PayPal).
 */
export type PaymentMethod = 'crypto' | 'card' | 'paypal';

/**
 * A payload's `currency`: "USDC" (crypto) or "USD" (card or PayPal), both in 6-decimal base units. Any
 * other string is accepted too (for example one read back from your own database), so
 * `money.format` still autocompletes the two values; it throws `AmountError` for an unknown one.
 */
export type Currency = 'USDC' | 'USD' | (string & {});

/** The card a card payment or subscription used. Either half is null when it was not reported. */
export interface PaymentCard {
  brand: string | null;
  last4: string | null;
}

/**
 * What the payer of a payment made by transfer sent: the figures, and each transfer with the network
 * it came from. Only on a `crypto` payment made by transfer, once it succeeded; the key is absent on
 * every other payment.
 *
 * Amounts are 6-decimal USDC base units. An amount is null while Fianto does not know it: never read
 * null as 0. An event keeps what was known when it was written; `GET /v1/payments/{id}` has the latest.
 */
export type PaymentTransfer = NonNullable<S['ApiPaymentResponse']['transfer']>;

/**
 * One transfer that paid a payment, or a part of it. `source_sender` can belong to an exchange or a
 * contract, where money sent back is lost: ask the payer where to refund.
 *
 * `chain_id` is null for Solana, and also for a network Fianto does not serve or does not know: test
 * `source_network === 'Solana'`, never `chain_id === null`.
 */
export type PaymentTransferSend = PaymentTransfer['sends'][number];

/** A paid order's or session's payment, discriminated by `method` (or `gateway`). */
type PaidPayment =
  | { id: string; signature: string; gateway: 'solana'; method: 'crypto'; transfer?: PaymentTransfer }
  | { id: string; signature: null; gateway: 'stripe'; method: 'card'; transfer?: never }
  | { id: string; signature: null; gateway: 'paypal'; method: 'paypal'; transfer?: never };

/** An order's payment while nothing pays it: every key is null (and `transfer` is absent). */
type UnpaidPayment = { id: null; signature: null; gateway: null; method: null; transfer?: never };

/**
 * `order.payment`: `{ id, signature, gateway, method }`. Check `method` before reading
 * `signature`: it is the Solana signature on `crypto` and null on `card` and `paypal` (no chain
 * transaction). Every key is null while nothing pays the order. A payment made by transfer also has
 * `transfer`.
 */
export type OrderPayment = PaidPayment | UnpaidPayment;

/** `session.payment` when the session has one: an order payment plus its `status`. */
export type PaidSessionPayment = PaidPayment & { status: S['ApiPaymentResponse']['status'] };

/**
 * A checkout session. `payment` is null while there is none (v1 never sends the all-null
 * object). `currency` is "USD" when the session leaves crypto out of `payment_methods`, or when
 * a card or PayPal has paid it; otherwise "USDC". Amounts are 6-decimal base units either way, so format them with `money.format`.
 */
export type CheckoutSession = Omit<S['ApiSessionResponse'], 'payment'> & { payment: PaidSessionPayment | null };

type CreateCheckoutSessionDto = S['CreateCheckoutSessionDto'];
type CheckoutSessionCommon = Omit<CreateCheckoutSessionDto, 'amount' | 'description' | 'price_id'>;

/**
 * The real backend requires either `price_id` alone, or `amount` together with `description`
 * (a price-less checkout has no product name to show, so `description` stands in for it) —
 * 400 `amount_or_price_required` otherwise. The generated DTO leaves all three optional (it
 * mirrors the wire schema, which cannot express the either/or), so this union is hand-derived
 * from it (never edit `generated/`) to catch the mistake at the type level instead.
 */
export type CheckoutSessionCreateParams = CheckoutSessionCommon &
  (
    | { price_id: NonNullable<CreateCheckoutSessionDto['price_id']>; amount?: never; description?: NonNullable<CreateCheckoutSessionDto['description']> }
    | { amount: NonNullable<CreateCheckoutSessionDto['amount']>; description: NonNullable<CreateCheckoutSessionDto['description']>; price_id?: never }
  );

type PaymentCommon = Omit<
  S['ApiPaymentResponse'],
  'gateway' | 'method' | 'card' | 'currency' | 'signature' | 'slot' | 'block_time' | 'transfer'
>;

/**
 * A payment in USDC: from a wallet on Solana, or by transfer. It always has its Solana transaction;
 * on a payment made by transfer that is the one that forwarded the money to the merchant, and
 * `transfer` has the payer's own. `customer.wallet` can be a wallet of another network (a lower-case
 * `0x` address), or null for money sent to an address.
 */
export type CryptoPayment = PaymentCommon & {
  gateway: 'solana';
  method: 'crypto';
  currency: 'USDC';
  card: null;
  signature: string;
  slot: string | null;
  block_time: string | null;
  /** Only on a payment made by transfer, once it succeeded; absent otherwise. */
  transfer?: PaymentTransfer;
};

/**
 * A payment made by card through the merchant's Stripe. It has no chain transaction
 * (`signature`, `slot` and `block_time` are null), fianto takes no fee on it (`fee_amount` and
 * `network_fee_amount` read "0"), and `customer.wallet` is null; every key of `customer` is null
 * when checkout collected no email. Amounts are 6-decimal base units of US dollars.
 */
export type CardPayment = Omit<PaymentCommon, 'customer'> & {
  gateway: 'stripe';
  method: 'card';
  currency: 'USD';
  card: PaymentCard | null;
  customer: S['ApiPaymentResponse']['customer'] & { wallet: null };
  signature: null;
  slot: null;
  block_time: null;
  /** Absent: only a crypto payment is made by transfer. */
  transfer?: never;
};

/**
 * A payment made through the merchant's PayPal. Like a card payment it has no chain transaction
 * (`signature`, `slot` and `block_time` are null), `fee_amount` and `network_fee_amount` read "0",
 * and `customer.wallet` is null. It has no card either: `card` is null. Amounts are 6-decimal base
 * units of US dollars.
 */
export type PaypalPayment = Omit<PaymentCommon, 'customer'> & {
  gateway: 'paypal';
  method: 'paypal';
  currency: 'USD';
  card: null;
  customer: S['ApiPaymentResponse']['customer'] & { wallet: null };
  signature: null;
  slot: null;
  block_time: null;
  /** Absent: only a crypto payment is made by transfer. */
  transfer?: never;
};

/**
 * A payment of any rail. Narrow on `method` (or `gateway`) before reading `signature` or `card`:
 * `if (payment.method === 'card') … else if (payment.method === 'paypal') … else …` (crypto).
 * An `if card … else` that treats everything else as crypto sends a PayPal payment into the crypto
 * branch, where its `signature` is null.
 */
export type Payment = CryptoPayment | CardPayment | PaypalPayment;

/** An order. `payment` says how it was paid; see `OrderPayment`. */
export type Order = Omit<S['ApiOrderResponse'], 'payment'> & { payment: OrderPayment };

type SubscriptionCommon = Omit<
  S['ApiSubscriptionResponse'],
  'gateway' | 'method' | 'card' | 'currency' | 'customer' | 'paypal_account' | 'paypal_subscription_id'
>;
type SubscriptionCustomer = S['ApiSubscriptionResponse']['customer'];

/** A subscription charged on Solana from the subscriber's wallet. */
export type CryptoSubscription = SubscriptionCommon & {
  gateway: 'solana';
  method: 'crypto';
  currency: 'USDC';
  card: null;
  customer: SubscriptionCustomer & { wallet: string };
  /** Absent: only a PayPal subscription has a PayPal account. */
  paypal_account?: never;
  /** Absent: only a PayPal subscription has a PayPal subscription id. */
  paypal_subscription_id?: never;
};

/**
 * A subscription charged by card through the merchant's Stripe: `currency` "USD", fees "0",
 * `plan_id` null and `customer.wallet` null.
 */
export type CardSubscription = SubscriptionCommon & {
  gateway: 'stripe';
  method: 'card';
  currency: 'USD';
  card: PaymentCard | null;
  customer: SubscriptionCustomer & { wallet: null };
  /** Absent: only a PayPal subscription has a PayPal account. */
  paypal_account?: never;
  /** Absent: only a PayPal subscription has a PayPal subscription id. */
  paypal_subscription_id?: never;
};

/** The PayPal account a PayPal subscription is charged on (never a PayPal id that can charge). */
export type SubscriptionPaypalAccount = NonNullable<S['ApiSubscriptionResponse']['paypal_account']>;

/**
 * A subscription charged through the merchant's PayPal: `currency` "USD", fees "0", `plan_id`
 * null, `customer.wallet` null and `card` null. PayPal holds the subscription and makes every
 * charge. `paypal_account` is the PayPal account it is charged on, or null when none is recorded.
 */
export type PaypalSubscription = SubscriptionCommon & {
  gateway: 'paypal';
  method: 'paypal';
  currency: 'USD';
  card: null;
  customer: SubscriptionCustomer & { wallet: null };
  paypal_account: SubscriptionPaypalAccount | null;
  /**
   * PayPal's own id of the subscription (`I-…`), as the merchant sees it in their PayPal account.
   * Absent on an older PayPal subscription (made before PayPal ran the billing).
   */
  paypal_subscription_id?: string;
};

/**
 * A subscription of any rail, discriminated by `method` (or `gateway`). Its `latest_payment`
 * is not narrowed per rail: the subscription's own `method` says how it is paid.
 */
export type Subscription = CryptoSubscription | CardSubscription | PaypalSubscription;
export type SubscriptionCancelParams = S['CancelSubscriptionDto'];
export type Product = S['ApiProductResponse'];
export type Price = S['ApiPriceResponse'];
export type TestEventResult = S['ApiTestEventResponse'];

/**
 * What `events.retrieve`/`events.list` return: the same typed union `webhooks` delivers,
 * plus `object: 'event'` (the wire's own discriminator). Named `FiantoEvent`, not `Event` —
 * the generated schema's name shadows the DOM global, which broke `instanceof Event` and
 * similar checks for anyone importing it (F12).
 */
export type FiantoEvent =
  | { [K in WebhookEventType]: WebhookEventOf<K> & { object: 'event' } }[WebhookEventType]
  | (UnknownWebhookEvent & { object: 'event' });

export type OrderListParams = Query<'orders.list'>;
export type PaymentListParams = Query<'payments.list'>;
export type SubscriptionListParams = Query<'subscriptions.list'>;
export type ProductListParams = Query<'products.list'>;
export type PriceListParams = Query<'prices.list'>;
export type EventListParams = Query<'events.list'>;

/**
 * A `next_cursor` is always this opaque string (or `null`, on the last page) — every `list()`
 * normalises it, whatever the wire sent (F7/A7; see `core/pagination.ts`'s `stringifyCursor`).
 */
export interface Page<T> {
  items: T[];
  next_cursor: string | null;
}
