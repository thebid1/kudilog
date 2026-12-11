import { z } from "zod";

const CALENDAR_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!CALENDAR_DATE_REGEX.test(value)) {
    return false;
  }
  const [yearPart, monthPart, dayPart] = value.split("-");
  const year = Number(yearPart);
  const month = Number(monthPart);
  const day = Number(dayPart);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const CalendarDateSchema = z
  .string()
  .refine(isValidCalendarDate, "Must be a valid YYYY-MM-DD calendar date");

export const MinorUnitNonNegativeSchema = z
  .number()
  .int("Amount must be an integer in minor units")
  .nonnegative("Amount cannot be negative")
  .max(Number.MAX_SAFE_INTEGER, "Amount exceeds safe integer limit");

export const MinorUnitPositiveSchema = z
  .number()
  .int("Amount must be an integer in minor units")
  .positive("Amount must be greater than zero")
  .max(Number.MAX_SAFE_INTEGER, "Amount exceeds safe integer limit");

export const OutflowTagSchema = z.enum(["restock", "other"]);

export const CreditTypeSchema = z.enum(["goods_on_credit", "cash_loan"]);

export const PaymentChannelSchema = z.enum(["cash", "pos"]);

const CustomerNameSchema = z
  .string()
  .trim()
  .min(1, "Customer name is required")
  .max(80, "Customer name must be 80 characters or fewer");

const OptionalNoteSchema = z
  .string()
  .trim()
  .max(200, "Note must be 200 characters or fewer")
  .nullish();

export const OutflowItemSchema = z.object({
  id: z.string().min(1).optional(),
  amountMinor: MinorUnitPositiveSchema,
  tag: OutflowTagSchema,
  note: OptionalNoteSchema,
});

export const CreditGivenItemSchema = z.object({
  id: z.string().min(1).optional(),
  customerName: CustomerNameSchema,
  creditType: CreditTypeSchema,
  amountMinor: MinorUnitPositiveSchema,
  note: OptionalNoteSchema,
});

export const CreditRepaymentItemSchema = z.object({
  id: z.string().min(1).optional(),
  customerName: CustomerNameSchema,
  amountMinor: MinorUnitPositiveSchema,
  paymentChannel: PaymentChannelSchema.optional(),
  note: OptionalNoteSchema,
});

export const DailyCloseoutInputSchema = z.object({
  closeoutDate: CalendarDateSchema,
  closingCashMinor: MinorUnitNonNegativeSchema,
  closingPosMinor: MinorUnitNonNegativeSchema,
  openingCashMinor: MinorUnitNonNegativeSchema.nullish(),
  openingPosMinor: MinorUnitNonNegativeSchema.nullish(),
  isBaseline: z.boolean().optional(),
  isDayClosed: z.boolean().optional(),
  outflows: z.array(OutflowItemSchema),
  creditsGiven: z.array(CreditGivenItemSchema),
  creditRepayments: z.array(CreditRepaymentItemSchema),
});

/**
 * Normalizes a customer name into a case- and whitespace-insensitive lookup key.
 */
export function normalizeCustomerKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Converts a major-unit decimal number or string (e.g. 1250.50) into integer minor units.
 */
export function majorToMinorUnits(value: number | string): number {
  const numeric = typeof value === "string" ? Number(value.trim()) : value;
  if (!Number.isFinite(numeric)) {
    throw new RangeError("Monetary value must be finite");
  }
  const minor = Math.round(numeric * 100);
  if (!Number.isSafeInteger(minor)) {
    throw new RangeError("Monetary value exceeds safe integer range");
  }
  return minor;
}

/**
 * Formats integer minor units as a localized currency display string.
 */
export function formatMinorCurrency(
  amountMinor: number,
  currencyCode = "NGN",
  locale = "en-NG",
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
}
