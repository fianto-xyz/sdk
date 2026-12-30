import { fetchCheckoutSession } from '../checkout/fetch-session.js';
import { focusCheckout, openCheckout } from '../checkout/open.js';
import { redirectToCheckout } from '../checkout/redirect.js';
import './index.js';

const api = { openCheckout, redirectToCheckout, fetchCheckoutSession, focusCheckout };
(globalThis as typeof globalThis & { Fianto?: typeof api }).Fianto = api;
