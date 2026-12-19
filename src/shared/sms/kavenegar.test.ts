import { describe, expect, it, vi } from "vitest";

import { createKavenegarSms } from "./kavenegar";
import { isSmsToken, SmsError } from "./sms";

const templates = { otp: "shop-otp", order: "shop-order" };
const reply = (status: number, httpStatus = 200) => new Response(JSON.stringify({ return: { status, message: "x" } }), { status: httpStatus });

describe("Kavenegar adapter", () => {
  it("asks for the template with the values as token, token2 and token3", async () => {
    const fetcher = vi.fn(async () => reply(200));
    await createKavenegarSms({ apiKey: "KEY123", templates, fetch: fetcher as unknown as typeof fetch }).send({ to: "09121234567", template: "order", tokens: ["1001", "1940000"] });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.kavenegar.com/v1/KEY123/verify/lookup.json");
    expect(init.method).toBe("POST");
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({ receptor: "09121234567", template: "shop-order", token: "1001", token2: "1940000" });
  });

  it("fails with words that hold neither the key nor the number", async () => {
    const refused = createKavenegarSms({ apiKey: "KEY123", templates, fetch: (async () => reply(418)) as unknown as typeof fetch });
    const down = createKavenegarSms({ apiKey: "KEY123", templates, fetch: (async () => { throw new Error("connect https://api.kavenegar.com/v1/KEY123/..."); }) as unknown as typeof fetch });
    for (const sms of [refused, down]) {
      const error = await sms.send({ to: "09121234567", template: "otp", tokens: ["123456"] }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SmsError);
      expect(String((error as Error).message)).not.toMatch(/KEY123|0912/);
    }
  });

  it("refuses a message that could not be sent before calling out", async () => {
    const fetcher = vi.fn();
    const sms = createKavenegarSms({ apiKey: "KEY123", templates, fetch: fetcher as unknown as typeof fetch });
    await expect(sms.send({ to: "12345", template: "otp", tokens: ["1"] })).rejects.toBeInstanceOf(SmsError);
    await expect(sms.send({ to: "09121234567", template: "otp", tokens: ["two words"] })).rejects.toBeInstanceOf(SmsError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("knows what a template value may hold", () => {
    expect([isSmsToken("123456"), isSmsToken("a b"), isSmsToken("")]).toEqual([true, false, false]);
  });
});
