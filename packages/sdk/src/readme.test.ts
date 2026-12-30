import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBHOOK_EVENT_TYPES } from './webhooks/events.js';
import { sampleEvent } from './webhooks/samples.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

function readmes(): string[] {
  const inDir = (dir: string) =>
    readdirSync(join(ROOT, dir), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${dir}/${entry.name}/README.md`)
      .filter((path) => {
        try {
          read(path);
          return true;
        } catch {
          return false;
        }
      });
  return ['README.md', ...inDir('packages'), ...inDir('examples')];
}

const SDK = read('packages/sdk/README.md');

function section(markdown: string, heading: string): string {
  const start = markdown.indexOf(`\n## ${heading}\n`);
  if (start === -1) throw new Error(`no "## ${heading}" section`);
  const end = markdown.indexOf('\n## ', start + 1);
  return markdown.slice(start, end === -1 ? undefined : end);
}

const FORBIDDEN = [
  /instant payouts?/i,
  /(apple|google)\s+pay/i,
  /always works/i,
  /capped at 10%/i,
  /no chargebacks?/i,
  /pays nothing(?! to Fianto)/i,
  /\bno fee\b/i,
  /=== 'crypto'/,
];

const ALLOWED = [
  {
    path: 'packages/js/README.md',
    text: 'Like PayPal, Apple Pay, Google Pay and Shop Pay lock their own buttons',
  },
];

function forbiddenIn(path: string, markdown: string): string[] {
  let text = markdown.replace(/\s+/g, ' ');
  for (const allowed of ALLOWED) if (allowed.path === path) text = text.replace(allowed.text, '');
  return FORBIDDEN.filter((pattern) => pattern.test(text)).map(String);
}

const callbackOf = (type: string) => `on${type.split(/[._]/).map((word) => word[0]!.toUpperCase() + word.slice(1)).join('')}`;

describe('every README', () => {
  it('calls the cart total total, not totalUsdc (it is USD for card)', () => {
    for (const path of readmes()) expect(read(path), path).not.toContain('totalUsdc');
  });

  it('comments every cart amount as a decimal USD price for every rail', () => {
    const comment = '// decimal USD price, e.g. "10.00" (USDC 1:1 for crypto, USD for card or PayPal)';
    for (const path of readmes()) {
      for (const line of read(path).split('\n').filter((l) => /amount: cart\.total\b/.test(l))) {
        expect(line.trim(), path).toBe(`amount: cart.total, ${comment}`);
      }
    }
  });

  it('never teaches "card, else crypto": every card check is followed by a PayPal check', () => {
    for (const path of readmes()) {
      const text = read(path);
      for (const match of text.matchAll(/if \([^)\n]*method === 'card'\)/g)) {
        const after = text.slice(match.index! + match[0].length, match.index! + match[0].length + 600);
        expect(after, `${path} at ${match.index}`).toMatch(/=== 'paypal'/);
      }
      expect(text, path).not.toMatch(/`method === 'card'`, then `else`/);
    }
  });

  it('never states a claim the facts register forbids', () => {
    for (const path of readmes()) expect(forbiddenIn(path, read(path)), path).toEqual([]);
  });

  it('catches a forbidden claim across a line break, and allows only the exact allowed sentence', () => {
    expect(forbiddenIn('packages/sdk/README.md', 'Checkout can accept cards and\nApple Pay.')).toEqual(['/(apple|google)\\s+pay/i']);
    expect(forbiddenIn('packages/sdk/README.md', 'Payers can use Google\n  Pay too.')).toEqual(['/(apple|google)\\s+pay/i']);
    expect(forbiddenIn('packages/sdk/README.md', 'A card sample has no\nfee.')).toEqual(['/\\bno fee\\b/i']);
    const js = 'Like PayPal, Apple Pay, Google Pay and Shop Pay lock their own buttons, `<fianto-button>` locks';
    expect(forbiddenIn('packages/js/README.md', js)).toEqual([]);
    expect(forbiddenIn('packages/react/README.md', js)).toEqual(['/(apple|google)\\s+pay/i']);
    expect(forbiddenIn('packages/js/README.md', `${js}. Pay by Apple Pay.`)).toEqual(['/(apple|google)\\s+pay/i']);
  });
});

describe('@fianto/sdk README', () => {
  it('lists exactly the event types this SDK version knows', () => {
    const paragraph = SDK.slice(SDK.indexOf('**Event types:**'), SDK.indexOf('plus `endpoint.verification`'));
    const listed = [...paragraph.matchAll(/`([a-z_.]+)`/g)].map((match) => match[1]);
    expect(listed).toEqual([...WEBHOOK_EVENT_TYPES]);
  });

  it('names the callback of every event type', () => {
    for (const type of WEBHOOK_EVENT_TYPES) expect(SDK, type).toContain(`\`${callbackOf(type)}\``);
  });

  it('shows every error the SDK throws in the error tree', () => {
    const tree = section(SDK, 'Errors');
    for (const name of ['AmountError', 'UsdcError', 'RefundStatusError', 'WebhookVerificationError']) expect(tree, name).toContain(name);
    expect(tree).toContain("code: 'unknown_refund_status'");
    expect(tree).toContain('payment_method_unavailable');
  });

  it('says a card or PayPal payment carries no Fianto fee, and the network fee is crypto only', () => {
    const text = section(SDK, 'Amounts').replace(/\s+/g, ' ');
    expect(text).toContain('A card or PayPal payment carries no Fianto fee');
    expect(text).toContain("A card or PayPal payment always reads `'0'`.");
    expect(text).toContain('on every crypto subscription charge, the first one included, and on every one-time crypto payment');
  });

  it('presents Currency as what money.format takes', () => {
    expect(section(SDK, 'Amounts')).toMatch(/money\.format\(base, currency\)[^\n]*`Currency`/);
  });

  describe('Card payments', () => {
    const card = () => section(SDK, 'Card payments');

    it('creates both rails with one call and names the create error', () => {
      expect(card()).toContain('payment_methods');
      expect(card()).toContain("isFiantoError(err, 'payment_method_unavailable')");
      expect(card()).toContain('new `order_id`');
    });

    it('branches on card, then PayPal, then else, and says why', () => {
      expect(card()).toContain("if (event.data.payment.method === 'card')");
      expect(card()).toContain("} else if (event.data.payment.method === 'paypal')");
      expect(card()).toMatch(/no `method` key/);
      expect(card().replace(/\s+/g, ' ')).toMatch(/only `=== 'card'`[^.]*crypto branch[^.]*`signature` is null/);
    });

    it('follows the payment.refunded contract', () => {
      const text = card();
      expect(text).toContain('refundDelta(event.data)');
      expect(text).toContain('GET /v1/payments/{id}');
      expect(text).toMatch(/once per event id/i);
      expect(text).toMatch(/never pair[^.]*`refund\.id`/i);
      expect(text).toMatch(/never undo[^.]*`dispute_lost`/i);
      expect(text).toMatch(/never sum `refund\.amount`/i);
      for (const line of text.split('\n').filter((l) => /timestamp/i.test(l))) expect(line).toMatch(/\b(never|not)\b/i);
    });

    it('says when to re-seed', () => {
      const sentence = 'If your total differs from `refunded_amount` while none of that payment\'s events is in flight, re-seed it from `GET /v1/payments/{id}`.';
      expect(card().replace(/\s+/g, ' ')).toContain(sentence);
    });

    it('gives every meaning of dispute_lost and reversed', () => {
      const text = card().replace(/\s+/g, ' ');
      expect(text).toMatch(/`dispute_lost` \(a card or PayPal dispute was lost, or a lost dispute's amount went up\)/);
      expect(text).toMatch(/`reversed` \(a lost dispute was won late, or a lost dispute's amount went down\)/);
    });

    it('falls back to crypto when no card can be offered, and rethrows anything else', () => {
      const text = card();
      const branch = text.slice(text.indexOf("if (isFiantoError(err, 'payment_method_unavailable'))"));
      expect(branch.slice(0, branch.indexOf('```'))).toMatch(/payment_methods: \['crypto'\][\s\S]*\} else \{\s*throw err;/);
    });

    it('retries the SAME order_id after a refused create, which made nothing', () => {
      const text = card();
      const snippet = text.slice(text.indexOf('```ts'), text.indexOf('```', text.indexOf('```ts') + 5));
      const orderIds = [...snippet.matchAll(/order_id: '([^']+)'/g)].map((match) => match[1]);
      expect(orderIds).toEqual(['order_1001', 'order_1001']);
      expect(text).not.toContain('order_1001-crypto');
      expect(text.replace(/\s+/g, ' ')).toMatch(/refused create makes nothing[^.]*same `order_id`/);
      expect(text.replace(/\s+/g, ' ')).toContain('Changing the methods of an existing order needs a new `order_id`.');
    });

    it('says payment_methods takes up to three values and which sentence the handler relays', () => {
      const text = SDK.replace(/\s+/g, ' ');
      expect(text).toMatch(/`payment_methods`[^.]*up to three/);
      expect(text).toContain("'Card payment is not available for this checkout.'");
      expect(text).toContain("'PayPal payment is not available for this checkout.'");
      expect(text).toMatch(/`\['card', 'paypal'\]`[^.]*neither[^.]*card sentence/);
    });

    it('says a retry cannot tell card from PayPal', () => {
      expect(SDK.replace(/\s+/g, ' ')).toMatch(/cannot tell (a )?card[^.]*from[^.]*PayPal[^.]*reuses the open session/i);
    });

    it('links every Stripe fact it states to docs.stripe.com', () => {
      const text = card();
      for (const fact of ['Stripe keeps', 'holds the refund as pending', 'while the dispute is open', 'three-digit CVC']) {
        const sentence = text.slice(text.indexOf(fact));
        expect(text, fact).toContain(fact);
        expect(sentence.slice(0, sentence.indexOf('\n\n') === -1 ? undefined : sentence.indexOf('\n\n')), fact).toMatch(/https:\/\/docs\.stripe\.com\//);
      }
    });
  });
});

describe('@fianto/sdk README: PayPal payments', () => {
  const paypal = () => section(SDK, 'PayPal payments');

  it('has the section, with the three-way branch and the PayPal shape', () => {
    const text = paypal().replace(/\s+/g, ' ');
    expect(text).toContain("method === 'paypal'");
    expect(text).toMatch(/`signature`[^.]*null/);
    expect(text).toContain('fian_ppd_');
    expect(text).toContain('paypal_account');
    expect(text).toContain("sampleEvent('order.paid', { method: 'paypal' })");
  });

  it('says when a refund made in PayPal during a lost or accepted dispute is published', () => {
    expect(paypal().replace(/\s+/g, ' ')).toContain(
      'A refund made in PayPal while the payment has a lost or accepted dispute is published as `dispute_lost` with its own refund id (a UUID), but only when it raises `refunded_amount`; otherwise nothing is published.',
    );
  });

  it('says a PayPal duplicate is a refund Fianto asks PayPal for', () => {
    expect(paypal().replace(/\s+/g, ' ')).toContain('Fianto asks PayPal to refund it in full');
  });

  it('says the same of a PayPal duplicate in the synced spec, and samples it with no signature', () => {
    const spec = read('spec/openapi.json');
    expect(spec).toContain("A PayPal one (`gateway: 'paypal'`): `signature` null; fianto automatically asks PayPal to refund it in full.");
    expect(spec).not.toMatch(/a PayPal one \(`gateway: 'paypal'`\)[^.]*refunds it in full/);
    expect(sampleEvent('order.duplicate_payment', { method: 'paypal' }).data.duplicate).toMatchObject({ gateway: 'paypal', signature: null });
  });

  it('says PayPal runs the billing of a PayPal subscription, with no saved PayPal account', () => {
    const text = paypal().replace(/\s+/g, ' ');
    expect(text).toContain('PayPal runs the billing of a PayPal subscription');
    expect(text).toContain('No PayPal account is saved with Fianto, so on such a subscription `saved_at` in');
    expect(text).toContain('`paypal_account` is when PayPal made the subscription active, not when an account was saved.');
    expect(text).not.toMatch(/saves? (their|the|a) PayPal account|Fianto charges/i);
  });

  it('says how a PayPal failure reads, and where paypal_subscription_id is', () => {
    const text = paypal().replace(/\s+/g, ' ');
    expect(text).toContain('never sends `subscription.payment_failed`');
    expect(text).toContain('`subscription.past_due` fires with no `failure`');
    expect(text).not.toContain('uses the card values');
    expect(text).toContain("`paypal_subscription_id` is PayPal's own id of the subscription (`I-…`)");
    expect(text).toContain('absent on crypto and card subscriptions, and on an older PayPal subscription (made before PayPal ran the billing)');
  });

  it('never claims what the PayPal facts forbid', () => {
    const text = paypal().replace(/\s+/g, ' ');
    for (const claim of [/pay later/i, /venmo/i, /\bfinal\b/i, /withdraw/i, /My subscriptions/]) expect(text).not.toMatch(claim);
  });
});

describe.skipIf(!existsSync(join(ROOT, '.changeset/paypal-payments.md')))('the PayPal changeset', () => {
  const changeset = () => read('.changeset/paypal-payments.md');

  it('bumps @fianto/sdk minor (the fixed group bumps every package with it)', () => {
    expect(changeset()).toMatch(/^---\n"@fianto\/sdk": minor\n---\n/);
  });

  it('names the new types, the new error code, and the runtime warning', () => {
    const text = changeset().replace(/\s+/g, ' ');
    for (const name of ['`PaypalPayment`', '`PaypalSubscription`', '`SubscriptionPaypalAccount`']) expect(text).toContain(name);
    expect(text).toContain('New error codes in `ErrorCode`, already answered by the API: `gateway_not_found`');
    expect(text).toContain('Breaking at the type level (why minor)');
    expect(text).toMatch(/crypto branch[^.]*`signature` is null/);
  });
});

describe.skipIf(!existsSync(join(ROOT, '.changeset/card-payments.md')))('the changeset', () => {
  const changeset = () => read('.changeset/card-payments.md');

  it('bumps @fianto/sdk minor (the fixed group bumps every package with it)', () => {
    expect(changeset()).toMatch(/^---\n"@fianto\/sdk": minor\n---\n/);
  });

  it('says event payments need gateway and method only on the card branch', () => {
    const text = changeset().replace(/\s+/g, ' ');
    expect(text).not.toContain("or an event's `payment` now need");
    expect(text).toContain("An event's `payment` needs them only on the card branch");
  });

  it('counts the webhook payloads in the currency widening', () => {
    expect(changeset().replace(/\s+/g, ' ')).toMatch(/`currency` widens[^.]*and their webhook payloads/);
  });
});

describe('@fianto/sdk README: payments by transfer', () => {
  const transfer = () => section(SDK, 'Payments by transfer').replace(/\s+/g, ' ');

  it('names both types and every event that carries transfer', () => {
    const text = transfer();
    for (const word of ['`PaymentTransfer`', '`PaymentTransferSend`', '`checkout.session.completed`', '`order.paid`',
      '`order.duplicate_payment`', '`payment.refunded`', '`invoice.issued`', '`invoice.paid`']) expect(text).toContain(word);
  });

  it('says an unknown amount is null and never 0, and that the key can be missing', () => {
    expect(transfer()).toContain('An amount can be null: Fianto does not know it.** Do not count it as 0.');
    expect(transfer()).toContain('`transfer` can be missing.');
  });

  it('says a null chain_id is not always Solana', () => {
    expect(transfer()).toContain("test `source_network === 'Solana'`, never `chain_id === null`");
  });

  it('says the delivery fee is not in total_amount, and where a refund was sent', () => {
    expect(transfer()).toContain('No part of it reached the merchant or Fianto.');
    expect(transfer()).toContain('`refund.chain_id` is null for Solana');
  });

  it('no longer says that payments from other networks are not live', () => {
    expect(SDK.replace(/\s+/g, ' ')).not.toMatch(/other networks are not live/i);
  });
});
