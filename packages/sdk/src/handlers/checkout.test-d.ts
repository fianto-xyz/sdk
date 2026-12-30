import { expectTypeOf } from 'vitest';
import { createCheckoutHandler, type CheckoutSessionParams } from './checkout.js';

const priceOnly: CheckoutSessionParams = {
  price_id: 'fian_price_1', mode: 'subscription', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void priceOnly;

const amountWithDescription: CheckoutSessionParams = {
  amount: '10.00', description: 'Coffee', mode: 'payment', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void amountWithDescription;

// @ts-expect-error an amount checkout without `description` must not type-check (A1, via DistributiveOmit).
const amountWithoutDescription: CheckoutSessionParams = {
  amount: '10.00', mode: 'payment', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void amountWithoutDescription;

// @ts-expect-error price_id and amount are mutually exclusive (A1, via DistributiveOmit).
const priceIdAndAmount: CheckoutSessionParams = {
  price_id: 'fian_price_1', amount: '10.00', description: 'Coffee', mode: 'payment', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
};
void priceIdAndAmount;

const withUiMode: CheckoutSessionParams = {
  price_id: 'fian_price_1', mode: 'subscription', order_id: 'o-1',
  success_url: 'https://shop.test/ok', cancel_url: 'https://shop.test/no',
  // @ts-expect-error ui_mode is dropped from CheckoutSessionParams (createCheckoutHandler sets it itself).
  ui_mode: 'popup',
};
void withUiMode;

declare const request: Request;

const typed = createCheckoutHandler<{ userId: string }>({
  createSession: async (_request, context) => {
    expectTypeOf(context).toEqualTypeOf<{ userId: string }>();
    return new Response(null, { status: 204 });
  },
});
void typed(request, { userId: 'u_1' });
// @ts-expect-error a typed context must be passed.
void typed(request);
// @ts-expect-error and must have the declared shape.
void typed(request, { user: 'u_1' });

const untyped = createCheckoutHandler({
  createSession: async (_request, context) => {
    expectTypeOf(context).toEqualTypeOf<unknown>();
    return new Response(null, { status: 204 });
  },
});
void untyped(request);
void untyped(request, { anything: true });

expectTypeOf<'payment_methods'>().toExtend<import('./session-match.js').MismatchedField>();
