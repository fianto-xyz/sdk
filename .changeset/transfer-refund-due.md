---
"@fianto/sdk": minor
---

Pay by transfer: the new `transfer.refund_due` webhook event.

- **`transfer.refund_due`** is sent once per refund item, when the item is released to the merchant: money from a Pay by transfer payment reached the merchant's wallet that the payer is owed back. `data` is the new `TransferRefundDueEvent` type: `refund_item` (`id` `fian_tri_…`, `kind` `overpaid | short | late | duplicate | sol`, `amount`, `created_at`), `checkout_session_id`, `order_id` (the merchant's own order id) and `payer_email` (present only when the payer gave one). `amount` is in base units: USDC (6 decimals), except a `sol` item, which is in lamports (9 decimals).
- **`onTransferRefundDue`** is its typed callback on `createWebhookHandler` (and the Next.js, Hono and Express adapters). `WEBHOOK_EVENT_TYPES`, `isKnownEventType`, `sampleEvent('transfer.refund_due')` and `fianto trigger transfer.refund_due --forward-to <url>` know it.
- New error codes in `ErrorCode`, already answered by the API: `solana_pay_key_invalid` and `solana_pay_unavailable`.

Breaking at the type level (why minor): `WebhookEvent`, `FiantoWebhookEvent` and `WebhookEventType` gain a member, so a `switch (event.type)` that proves itself exhaustive with a `never` check needs a `transfer.refund_due` case (or a `default:`).
