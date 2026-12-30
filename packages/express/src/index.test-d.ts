import type { Request, Response } from 'express';
import { expectTypeOf } from 'vitest';
import { checkout, type ExpressContext } from './index.js';

checkout({
  createSession: async (_request, context) => {
    expectTypeOf(context).toEqualTypeOf<ExpressContext>();
    expectTypeOf(context.req).toEqualTypeOf<Request>();
    expectTypeOf(context.res).toEqualTypeOf<Response>();
    return new globalThis.Response(null, { status: 204 });
  },
});
