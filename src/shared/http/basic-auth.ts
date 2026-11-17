import { createHash, timingSafeEqual } from "node:crypto";

/**
 * HTTP Basic authentication helpers (RFC 7617). Credentials are compared as SHA-256 digests with
 * a constant-time comparison, so neither their content nor their length leaks through timing.
 * Basic Auth sends the password with every request: it is only safe behind HTTPS.
 */

export interface BasicCredentials {
  readonly user: string;
  readonly password: string;
}

/** Decodes an `Authorization: Basic ...` header, or null when it is absent or malformed. */
export function parseBasicAuth(header: string | null | undefined): BasicCredentials | null {
  if (!header) return null;
  const match = /^Basic +([A-Za-z0-9+/]+={0,2})$/i.exec(header.trim());
  if (!match?.[1]) return null;
  const decoded = Buffer.from(match[1], "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator < 0) return null;
  return { user: decoded.slice(0, separator), password: decoded.slice(separator + 1) };
}

const digest = (value: string): Buffer => createHash("sha256").update(value, "utf8").digest();

/** True only when the header carries exactly the expected user and password. */
export function verifyBasicAuth(header: string | null | undefined, expected: BasicCredentials): boolean {
  const given = parseBasicAuth(header);
  // Both comparisons always run, so a wrong user and a wrong password take the same time.
  const userMatches = timingSafeEqual(digest(given?.user ?? ""), digest(expected.user));
  const passwordMatches = timingSafeEqual(digest(given?.password ?? ""), digest(expected.password));
  return given !== null && userMatches && passwordMatches;
}
