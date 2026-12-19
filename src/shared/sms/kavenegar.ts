import { isSmsToken, SmsError, type SmsMessage, type SmsPort } from "./sms";

export interface KavenegarOptions {
  readonly apiKey: string;
  /** The names of the two approved verify templates in the Kavenegar panel. */
  readonly templates: { readonly otp: string; readonly order: string };
  /** Where the service lives. Only a test points it elsewhere, at a stand-in on this machine. */
  readonly baseUrl?: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

/**
 * Kavenegar's "verify lookup": a message made from a template the panel approved, with up to three
 * values (token, token2, token3). Only the response status is read.
 */
export function createKavenegarSms({ apiKey, templates, baseUrl = "https://api.kavenegar.com", fetch: send = fetch, timeoutMs = 8000 }: KavenegarOptions): SmsPort {
  return {
    async send(message: SmsMessage): Promise<void> {
      if (!/^09\d{9}$/.test(message.to) || message.tokens.length < 1 || message.tokens.length > 3 || !message.tokens.every(isSmsToken)) {
        throw new SmsError("invalid message");
      }
      const body = new URLSearchParams({ receptor: message.to, template: templates[message.template] });
      message.tokens.forEach((value, i) => body.set(i === 0 ? "token" : `token${i + 1}`, value));
      let response: Response;
      try {
        response = await send(`${baseUrl}/v1/${encodeURIComponent(apiKey)}/verify/lookup.json`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        // The error of a failed request can carry the address, which holds the key.
        throw new SmsError("the provider could not be reached");
      }
      let status: unknown;
      try {
        status = ((await response.json()) as { return?: { status?: unknown } }).return?.status;
      } catch {
        status = undefined;
      }
      if (status !== 200) throw new SmsError(`the provider refused the message (status ${typeof status === "number" ? status : response.status})`);
    },
  };
}
