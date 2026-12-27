---
"@fianto/sdk": minor
---

Type what the payer of a payment made by transfer sent. `transfer` (`PaymentTransfer`, with `PaymentTransferSend` for each
transfer) is an optional key of a crypto `Payment`, of an order's and a checkout session's `payment`, and of the `payment` in
`checkout.session.completed`, `order.paid`, `order.duplicate_payment`, `payment.refunded` and the invoice events: the
network the USDC came from, the payer's transaction there, the delivery fee and what was sent in all. An amount Fianto does
not know is `null`. A payment that was not made by transfer has no such key.

`payment.refunded`: the refund gains the optional `chain_id`, the network a crypto refund was sent on (`null` for Solana).

The `payment.refunded` samples of `sampleEvent` now carry every refund key today's backend sends.

`customer.wallet` of a crypto payment can now be a `0x` address: the wallet the payer connected on another network.
