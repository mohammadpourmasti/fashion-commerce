/** Customer-care pages of the sample shop (ADR-036), in the order they are listed. */
export const INFO_PAGES = ["contact", "faq", "shipping-returns", "size-guide", "privacy", "terms"] as const;

export type InfoPage = (typeof INFO_PAGES)[number];

export const isInfoPage = (value: string): value is InfoPage => (INFO_PAGES as readonly string[]).includes(value);
