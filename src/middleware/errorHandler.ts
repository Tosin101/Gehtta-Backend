import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

/** Throw this from anywhere in a route/service to send a clean error to the client. */
export class AppError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

// Express recognizes this as an error handler specifically because it takes
// 4 arguments — that's not optional, even though `next` goes unused here.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: err.message });
  }

  // Every route validates its input with a Zod schema (e.g. signupSchema.parse).
  // Without this branch, ANY invalid input — a bad email, a missing field,
  // a wrong type — fell through to the generic 500 below, hiding the real
  // reason from whoever's testing the API. This turns it into a clear,
  // specific 400 instead.
  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const field = firstIssue?.path.join(".") || "input";
    return res.status(400).json({ error: `Invalid ${field}: ${firstIssue?.message}` });
  }

  console.error("Unexpected error:", err);
  return res.status(500).json({ error: "Something went wrong. Please try again." });
}