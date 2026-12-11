/**
 * Calendar days typed and shown in the Command Center (ADR-044). A day is a day in the store's
 * time zone (Iran, +03:30, without daylight saving since 2022). Persian pages use the Solar Hijri
 * calendar; a year below 1700 is read as Solar Hijri, so either calendar can be typed anywhere.
 */

const OFFSET_MS = 3.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const persian = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" });

function persianParts(utcDay: number): { year: number; month: number; day: number } {
  const parts = persian.formatToParts(utcDay);
  const read = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

/** Midnight UTC of the Gregorian day that is this Solar Hijri date, or null if there is no such date. */
function fromPersian(year: number, month: number, day: number): number | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dayOfYear = month <= 7 ? (month - 1) * 31 + day : 186 + (month - 7) * 30 + day;
  const guess = Date.UTC(year + 621, 2, 21) + (dayOfYear - 1) * DAY_MS;
  for (const shift of [0, -1, 1, -2, 2]) {
    const found = persianParts(guess + shift * DAY_MS);
    if (found.year === year && found.month === month && found.day === day) return guess + shift * DAY_MS;
  }
  return null;
}

function fromGregorian(year: number, month: number, day: number): number | null {
  const at = Date.UTC(year, month - 1, day);
  const back = new Date(at);
  return back.getUTCFullYear() === year && back.getUTCMonth() === month - 1 && back.getUTCDate() === day ? at : null;
}

/**
 * The moment a typed day starts in the store: `null` for a blank, `undefined` for anything that is
 * not a real date. Written year/month/day with "/" or "-", in Persian, Arabic or Latin digits.
 */
export function parseStoreDay(raw: string): Date | null | undefined {
  const text = raw
    .replace(/[‎‏؜‪-‮⁦-⁩]/g, "")
    .trim()
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (text === "") return null;
  const match = /^(\d{4})([/-])(\d{1,2})\2(\d{1,2})$/.exec(text);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[3]), Number(match[4])];
  if (year < 1300 || year > 2200) return undefined;
  const at = year < 1700 ? fromPersian(year, month, day) : fromGregorian(year, month, day);
  return at === null ? undefined : new Date(at - OFFSET_MS);
}

/** The first moment after a day that started at `start`: an end date includes its whole day. */
export const dayAfter = (start: Date): Date => new Date(start.getTime() + DAY_MS);

/** The day a moment falls on in the store, written as the field takes it. */
export function formatStoreDay(at: Date, calendar: "persian" | "gregorian"): string {
  const local = at.getTime() + OFFSET_MS;
  const two = (n: number) => String(n).padStart(2, "0");
  if (calendar === "persian") {
    const { year, month, day } = persianParts(local);
    return `${year}/${two(month)}/${two(day)}`;
  }
  const d = new Date(local);
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
}
