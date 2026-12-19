import { getServerEnv } from "@/config/env";
import { OperatorError } from "@/shared/lib/operator-error";
import { createKavenegarSms } from "@/shared/sms/kavenegar";
import { createOutboxSms } from "@/shared/sms/outbox";
import type { SmsPort } from "@/shared/sms/sms";

const globalForSms = globalThis as typeof globalThis & { __fashionCommerceSms?: { sms: SmsPort | null } };

/**
 * The text message service the environment names (ADR-049), or null when none is set up. A
 * half-set-up service is an operator error and stops here instead of failing for each shopper.
 * Server-only.
 */
export function getSms(): SmsPort | null {
  if (!globalForSms.__fashionCommerceSms) {
    const env = getServerEnv();
    let sms: SmsPort | null = null;
    if (env.SMS_PROVIDER === "kavenegar") {
      // KAVENEGAR_BASE_URL is limited by the schema to Kavenegar or this machine; the end-to-end test needs the latter.
      if (!env.KAVENEGAR_API_KEY) throw new OperatorError("SMS_PROVIDER=kavenegar needs KAVENEGAR_API_KEY.");
      sms = createKavenegarSms({ apiKey: env.KAVENEGAR_API_KEY, templates: { otp: env.KAVENEGAR_OTP_TEMPLATE, order: env.KAVENEGAR_ORDER_TEMPLATE }, ...(env.KAVENEGAR_BASE_URL ? { baseUrl: env.KAVENEGAR_BASE_URL.replace(/\/$/, "") } : {}) });
    } else if (env.SMS_PROVIDER === "outbox") {
      if (env.APP_ENV === "production") throw new OperatorError("SMS_PROVIDER=outbox writes messages to a file and is not allowed in production.");
      if (!env.SMS_OUTBOX_FILE) throw new OperatorError("SMS_PROVIDER=outbox needs SMS_OUTBOX_FILE.");
      sms = createOutboxSms(env.SMS_OUTBOX_FILE);
    }
    globalForSms.__fashionCommerceSms = { sms };
  }
  return globalForSms.__fashionCommerceSms.sms;
}
