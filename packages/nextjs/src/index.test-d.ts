import { expectTypeOf } from 'vitest';
import { Checkout, type RouteContext } from './index.js';

interface NextRequestLike extends Request { nextUrl: URL }
type NextPost<Params> = (request: NextRequestLike, context: { params: Promise<Params> }) => Promise<Response | void> | Response | void;

const POST = Checkout({
  createSession: async (_request, context) => {
    expectTypeOf(context).toEqualTypeOf<RouteContext>();
    expectTypeOf(await context.params).toEqualTypeOf<Record<string, string | string[] | undefined>>();
    return new Response(null, { status: 204 });
  },
});
const staticRoute: NextPost<{}> = POST;
const dynamicRoute: NextPost<{ plan: string }> = POST;
const catchAll: NextPost<{ slug?: string[] }> = POST;
void staticRoute;
void dynamicRoute;
void catchAll;
