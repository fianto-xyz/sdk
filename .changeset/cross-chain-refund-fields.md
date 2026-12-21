---
"@fianto/sdk": minor
---

`transfer.refund_due`: `refund_item.kind` can be `relay_refund` (USDC sent from another network that Relay sent back to
the merchant's refund wallet), and `refund_item` gains the optional `source_network`, `source_sender`, `refund_tx` and `refund_wallet`
for payments made with USDC from another network. The vendored OpenAPI spec is synced with the backend, which also
types the `payment.refunded` refund's `signature`, `refunded_at`, `stripe_refund_id`, `credit_note_id`,
`refund_receipt_id`, `reason` and `network_fee_not_refunded`.
