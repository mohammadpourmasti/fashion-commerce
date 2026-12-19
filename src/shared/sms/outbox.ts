import { appendFile } from "node:fs/promises";

import type { SmsMessage, SmsPort } from "./sms";

/**
 * For tests and previews only: appends each message to a file as one JSON line instead of sending
 * it, so a test can read the code a shopper would have been sent.
 */
export function createOutboxSms(file: string): SmsPort {
  return {
    async send(message: SmsMessage): Promise<void> {
      await appendFile(file, `${JSON.stringify(message)}\n`, "utf8");
    },
  };
}
