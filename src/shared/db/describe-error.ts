import { OperatorError } from "@/shared/lib/operator-error";

import { pgErrorCode } from "./errors";

/**
 * Describes an error for a log without its message. Drizzle's "Failed query" message contains the
 * SQL and every bound parameter (password hashes, token hashes, emails), and PostgreSQL's own
 * messages can quote values. So this gives the error's name and its PostgreSQL or Node.js code
 * ("28P01", "ECONNREFUSED"), never a stack or cause, and the message only of an `OperatorError`.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  if (error instanceof OperatorError) return error.message;
  const name = /^[A-Za-z]{1,60}$/.test(error.name) ? error.name : "Error";
  const code = pgErrorCode(error);
  return code && /^[A-Z0-9_]{1,40}$/.test(code) ? `${name} (${code})` : name;
}
