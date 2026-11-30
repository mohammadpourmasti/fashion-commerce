/**
 * Recipient details of the sample checkout (ADR-036): the fields and their checks. Pure rules with no
 * product data, so the checkout form can run them in the browser without loading any catalogue.
 */
import { toAsciiDigits } from "@/shared/lib/search-text";

export const CHECKOUT_FIELDS = ["name", "mobile", "province", "city", "address", "postalCode"] as const;
export type CheckoutField = (typeof CHECKOUT_FIELDS)[number];
export type CheckoutValues = Record<CheckoutField, string>;
export type CheckoutError = "required" | "mobile" | "postalCode";

const digitsOnly = (value: string) => toAsciiDigits(value).replace(/[\s-]/g, "");

/** Iranian mobile number: 09 followed by nine digits, also accepted with +98 or 0098. */
export function isMobile(value: string): boolean {
  return /^(?:0|\+98|0098)9\d{9}$/.test(digitsOnly(value));
}

/** Iranian postal code: ten digits. */
export function isPostalCode(value: string): boolean {
  return /^\d{10}$/.test(digitsOnly(value));
}

/** The problem with each field that has one; an empty object means the form is complete. */
export function validateCheckout(values: CheckoutValues): Partial<Record<CheckoutField, CheckoutError>> {
  const errors: Partial<Record<CheckoutField, CheckoutError>> = {};
  for (const field of CHECKOUT_FIELDS) {
    if (!values[field].trim()) errors[field] = "required";
  }
  if (!errors.mobile && !isMobile(values.mobile)) errors.mobile = "mobile";
  if (!errors.postalCode && !isPostalCode(values.postalCode)) errors.postalCode = "postalCode";
  return errors;
}
