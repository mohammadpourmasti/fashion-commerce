/**
 * Text messages (ADR-049). Callers say which of the shop's two messages to send and give the
 * values that fill it; an adapter turns that into a call to a provider. Message wording lives with
 * the provider (Kavenegar keeps approved templates), never in this code.
 */

export type SmsTemplate = "otp" | "order";

export interface SmsMessage {
  /** A mobile number as 09xxxxxxxxx. */
  readonly to: string;
  readonly template: SmsTemplate;
  /** The values of the template, in order. Short, without spaces. */
  readonly tokens: readonly string[];
}

export interface SmsPort {
  /** Resolves when the provider accepted the message; throws SmsError when it did not. */
  send(message: SmsMessage): Promise<void>;
}

/** A message that could not be sent. The text never holds the number, the key or the values. */
export class SmsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SmsError";
  }
}

/** What Kavenegar accepts in a template value: no spaces or line breaks, and not too long. */
export const isSmsToken = (value: string): boolean => /^[^\s]{1,100}$/u.test(value);
