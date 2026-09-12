// Extends Express's Request type with fields our middleware adds — kept in
// one place so every module sees the same shape.
export {};

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth once the JWT is verified. */
      userId?: string;
      /** Set by app.ts's json middleware — needed to verify the Paystack webhook signature, which must run against the raw bytes, not the parsed JSON. */
      rawBody?: Buffer;
    }
  }
}
