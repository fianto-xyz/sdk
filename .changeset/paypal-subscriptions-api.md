---
'@fianto/sdk': patch
---

Add `paypal_subscription_id` to PayPal subscriptions. PayPal now runs the billing of a PayPal
subscription: `PaypalSubscription` and the PayPal form of the `subscription.*` events carry
PayPal's own subscription id (`I-…`), absent on crypto and card subscriptions and on a PayPal
subscription made before December 2026. `sampleEvent` builds it, and a PayPal
`subscription.past_due` sample has no `failure`, as the backend sends it.
