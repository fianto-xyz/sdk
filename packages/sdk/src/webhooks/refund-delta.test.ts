import { AmountError } from '../amounts.js';
import { isFiantoError } from '../core/errors.js';
import { RefundStatusError } from './errors.js';
import type { PaymentRefundedEvent, WebhookEventOf } from './events.js';
import { refundDelta } from './refund-delta.js';
import { sampleEvent } from './samples.js';

type RefundStatus = PaymentRefundedEvent['refund']['status'];

let next = 0;
/** One `payment.refunded` event: a fresh event id, and the given refund status, id and applied amount. */
function refunded(status: RefundStatus, applied: string, refundId = 'fian_ref_sample'): WebhookEventOf<'payment.refunded'> {
  next += 1;
  const event = sampleEvent('payment.refunded', { id: `evt_${next.toString(16).padStart(32, '0')}`, method: 'card' });
  return { ...event, data: { ...event.data, refund: { ...event.data.refund, id: refundId, status, applied_amount: applied } } };
}

/** What an integrator keeps: a seed, plus each event's delta counted once per event id. */
function total(seed: bigint, events: readonly WebhookEventOf<'payment.refunded'>[]): bigint {
  const counted = new Map<string, bigint>();
  for (const event of events) if (!counted.has(event.id)) counted.set(event.id, refundDelta(event.data));
  return [...counted.values()].reduce((sum, delta) => sum + delta, seed);
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

it('adds succeeded and dispute_lost', () => {
  expect(refundDelta(refunded('succeeded', '4000000').data)).toBe(4_000_000n);
  expect(refundDelta(refunded('dispute_lost', '25000000', 'fian_dsp_sample').data)).toBe(25_000_000n);
});

it('subtracts failed and reversed', () => {
  expect(refundDelta(refunded('failed', '4000000').data)).toBe(-4_000_000n);
  expect(refundDelta(refunded('reversed', '25000000', 'fian_dsp_sample').data)).toBe(-25_000_000n);
});

it('sums a lost dispute and its late win to zero', () => {
  const lost = refunded('dispute_lost', '25000000', 'fian_dsp_sample');
  const won = refunded('reversed', '25000000', 'fian_dsp_sample');
  expect(total(0n, [lost, won])).toBe(0n);
});

it('counts two succeeded events with one refund id', () => {
  // One card refund can move the figure twice (two `succeeded` events, the same `refund.id`).
  const first = refunded('succeeded', '6000000', 'fian_ref_one');
  const second = refunded('succeeded', '4000000', 'fian_ref_one');
  expect(first.data.refund.id).toBe(second.data.refund.id);
  expect(total(0n, [first, second])).toBe(10_000_000n);
});

it('dedupes by event id, not refund id', () => {
  const event = refunded('succeeded', '4000000');
  const redelivered = structuredClone(event);
  const other = refunded('succeeded', '1000000');
  expect(total(0n, [event, redelivered, other])).toBe(5_000_000n);
});

it('gives the same total in any order', () => {
  const events = [
    refunded('succeeded', '10000000', 'fian_ref_one'),
    refunded('dispute_lost', '15000000', 'fian_dsp_sample'),
    refunded('failed', '10000000', 'fian_ref_one'),
    refunded('reversed', '5000000', 'fian_dsp_sample'),
  ];
  const all = permutations(events);
  expect(all).toHaveLength(24);
  for (const order of all) expect(total(2_000_000n, order)).toBe(12_000_000n);
});

it('accepts the sample of either rail', () => {
  expect(refundDelta(sampleEvent('payment.refunded').data)).toBe(BigInt(sampleEvent('payment.refunded').data.refund.applied_amount));
  expect(refundDelta(sampleEvent('payment.refunded', { method: 'card' }).data)).toBeGreaterThan(0n);
});

it('follows a PayPal refund exactly like a card one', () => {
  const card = sampleEvent('payment.refunded', { method: 'card' }).data;
  const paypal = sampleEvent('payment.refunded', { method: 'paypal' }).data;
  expect(paypal.refund.gateway).toBe('paypal');
  expect(refundDelta(paypal)).toBe(refundDelta(card));
  for (const status of ['succeeded', 'dispute_lost', 'failed', 'reversed'] as const) {
    const moved = (data: typeof card) => refundDelta({ ...data, refund: { ...data.refund, status } });
    expect(moved(paypal), status).toBe(moved(card));
  }
});

it('refuses an applied amount that is not a positive base-unit integer', () => {
  for (const applied of ['0', '-5', '1.5', '', ' 7', '0x10']) {
    expect(() => refundDelta(refunded('succeeded', applied).data), applied).toThrow(AmountError);
  }
});

it('refuses a bad applied amount as an AmountError (invalid_amount)', () => {
  const error = catchError(() => refundDelta(refunded('succeeded', '0').data));
  expect(error).toBeInstanceOf(AmountError);
  expect(isFiantoError(error, 'invalid_amount')).toBe(true);
  expect(isFiantoError(error, 'unknown_refund_status')).toBe(false);
});

it('refuses a refund status this SDK version does not know with its own code, telling the reader to upgrade', () => {
  const event = refunded('succeeded', '4000000');
  const data = { ...event.data, refund: { ...event.data.refund, status: 'adjusted' as RefundStatus } };
  const error = catchError(() => refundDelta(data));
  expect(error).toBeInstanceOf(RefundStatusError);
  expect(error).not.toBeInstanceOf(AmountError);
  expect(isFiantoError(error, 'unknown_refund_status')).toBe(true);
  expect(isFiantoError(error, 'invalid_amount')).toBe(false);
  expect((error as RefundStatusError).refundStatus).toBe('adjusted');
  expect((error as Error).message).toMatch(/"adjusted"/);
  expect((error as Error).message).toMatch(/upgrade @fianto\/sdk/);
});

it('follows a dispute whose reversed is less than its dispute_lost: never undo the dispute_lost', () => {
  // Lost 25; a 10 refund then succeeds while the lost dispute covers it, which moves nothing and
  // publishes nothing; the late win's reversed carries 15, not 25. The figure ends at 10.
  const lost = refunded('dispute_lost', '25000000', 'fian_dsp_sample');
  const won = refunded('reversed', '15000000', 'fian_dsp_sample');
  for (const order of permutations([lost, won])) expect(total(0n, order)).toBe(10_000_000n);
});

function catchError(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
}
