---
"@fianto/sdk": minor
---

PayPal payments: PayPal is a third payment method, next to crypto and card.

- **Types.** `PaymentMethod` is `'crypto' | 'card' | 'paypal'`. New `PaypalPayment` (`method` and `gateway` `'paypal'`, `currency` `"USD"`, fees `"0"`; `signature`, `slot`, `block_time`, `card` and `customer.wallet` null) joins `Payment`. New `PaypalSubscription` joins `Subscription`, with `paypal_account` (type `SubscriptionPaypalAccount`: `{ email, saved_at, consent }`, or null when none is recorded); crypto and card subscriptions have no `paypal_account`. `Order['payment']` and `CheckoutSession['payment']` gain a PayPal branch.
- **Webhook events.** Every order, session and `subscription.*` event's payment gains a PayPal branch (`card: null` on a PayPal subscription). `order.duplicate_payment`'s `duplicate.gateway` can be `'paypal'`. `payment.refunded` can carry a PayPal payment, with `refund.gateway: 'paypal'`; a PayPal refund's `refund.id` is a UUID. `payment.disputed` carries a card or PayPal payment; a PayPal dispute's id starts `fian_ppd_`.
- **Checkout.** `payment_methods` takes up to three values: `'crypto'`, `'card'` and `'paypal'`. `payment_method_unavailable`'s `err.method` is `'card'` or `'paypal'`. `createCheckoutHandler` relays `'PayPal payment is not available for this checkout.'` when `method` is `'paypal'`, and the card sentence otherwise (so `['card', 'paypal']` with neither available relays the card sentence). On a retry it now treats every list without crypto alike, as the API does: `['paypal']` or `['card', 'paypal']` reuses its own open session instead of answering `409 order_session_mismatch`, and it cannot tell card from PayPal, so a switch between them reuses the open session too.
- **Testing.** `sampleEvent(type, { method: 'paypal' })` builds the PayPal form of every event that has a card form (`payment.disputed` included; not `order.expired`), and `fianto trigger <type> --forward-to <url> --method paypal` sends one, with the status line `(local PayPal sample)`.
- New error codes in `ErrorCode`, already answered by the API: `gateway_not_found`.

Breaking at the type level (why minor): `PaymentMethod`, `Payment`, `Subscription`, `OrderPayment`, the event payment unions, `duplicate.gateway` and `PaymentDisputedEvent['payment']` all widen, so an exhaustive `switch` or `never` check over `method` needs a `'paypal'` case, and an object literal typed as one of them may need updating.

Check your webhook code at runtime too: code that checks only `=== 'card'` and treats everything else as crypto will put PayPal payments in the crypto branch, where `signature` is null. Branch on `method === 'card'`, then `method === 'paypal'`, then `else` (crypto, including old events with no `method` key). Never test `=== 'crypto'`.
