import type { RefundStatusError } from '../webhooks/errors.js';
import { expectTypeOf } from 'vitest';
import {
  AbortError, APIError, FiantoError, InvalidRequestError, RateLimitError, TimeoutError, isFiantoError,
} from './errors.js';
import type { AmountError, UsdcError } from '../amounts.js';

declare const unknownError: unknown;

if (unknownError instanceof RateLimitError) {
  expectTypeOf(unknownError).toEqualTypeOf<RateLimitError>();
  expectTypeOf(unknownError.retryAfterSeconds).toEqualTypeOf<number | undefined>();
}

if (unknownError instanceof APIError) {
  expectTypeOf(unknownError).toEqualTypeOf<APIError>();
  expectTypeOf(unknownError.status).toEqualTypeOf<number>();
}

if (unknownError instanceof InvalidRequestError) {
  expectTypeOf(unknownError).toEqualTypeOf<InvalidRequestError>();
}

if (unknownError instanceof FiantoError) {
  expectTypeOf(unknownError).toEqualTypeOf<FiantoError>();
}

if (isFiantoError(unknownError, 'aborted')) {
  expectTypeOf(unknownError).toEqualTypeOf<AbortError>();
}

if (isFiantoError(unknownError, 'timeout')) {
  expectTypeOf(unknownError).toEqualTypeOf<TimeoutError>();
}

if (isFiantoError(unknownError, 'payment_in_progress')) {
  expectTypeOf(unknownError).toEqualTypeOf<APIError & { code: 'payment_in_progress' }>();
  expectTypeOf(unknownError.status).toEqualTypeOf<number>();
}

if (isFiantoError(unknownError, 'some_unrecognised_string')) {
  expectTypeOf(unknownError).toEqualTypeOf<FiantoError & { code: 'some_unrecognised_string' }>();
}

if (isFiantoError(unknownError, 'invalid_usdc_amount')) {
  expectTypeOf(unknownError).toEqualTypeOf<UsdcError>();
}

if (isFiantoError(unknownError, 'invalid_amount')) {
  expectTypeOf(unknownError).toEqualTypeOf<AmountError & { code: 'invalid_amount' }>();
}

if (isFiantoError(unknownError, 'unknown_refund_status')) {
  expectTypeOf(unknownError).toEqualTypeOf<RefundStatusError>();
  expectTypeOf(unknownError.refundStatus).toEqualTypeOf<string>();
}

expectTypeOf<UsdcError>().toExtend<AmountError>();
expectTypeOf<UsdcError['code']>().toEqualTypeOf<'invalid_usdc_amount'>();
expectTypeOf<AmountError['code']>().toEqualTypeOf<'invalid_amount' | 'invalid_usdc_amount'>();

if (isFiantoError(unknownError, 'payment_method_unavailable')) {
  expectTypeOf(unknownError).toEqualTypeOf<APIError & { code: 'payment_method_unavailable' }>();
  expectTypeOf(unknownError.method).toEqualTypeOf<string | undefined>();
}
expectTypeOf<NonNullable<import('../generated/api.js').components['schemas']['Error']['method']>>().toEqualTypeOf<'card' | 'paypal'>();

if (isFiantoError(unknownError, 'gateway_not_found')) {
  expectTypeOf(unknownError).toEqualTypeOf<APIError & { code: 'gateway_not_found' }>();
}
