import { z } from "zod";
import {
  CalendarDateSchema,
  DailyCloseoutInputSchema,
  type CreditGivenItem,
  type CreditRepaymentItem,
  type DailyCloseoutInput,
  type OutflowItem,
} from "@/lib/accounting";
import type {
  CreditEntryRow,
  CreditRepaymentRow,
  DailyCloseoutRow,
  KudilogSupabaseClient,
  OutflowRow,
} from "@/lib/supabase/types";
import { ValidationError } from "./errors";
import { requireAuthenticatedUser } from "./profile";

export const CloseoutDateRangeSchema = z
  .object({
    fromDate: CalendarDateSchema.optional(),
    toDate: CalendarDateSchema.optional(),
  })
  .refine(
    (range) =>
      !range.fromDate || !range.toDate || range.fromDate <= range.toDate,
    "fromDate cannot be after toDate",
  );

export type CloseoutDateRange = z.infer<typeof CloseoutDateRangeSchema>;

export async function listUserCloseouts(
  supabase: KudilogSupabaseClient,
  rawRange: unknown = {},
): Promise<DailyCloseoutRow[]> {
  const user = await requireAuthenticatedUser(supabase);

  const parsed = CloseoutDateRangeSchema.safeParse(rawRange);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue?.message ?? "Invalid date range");
  }

  let query = supabase
    .from("daily_closeouts")
    .select("*")
    .eq("user_id", user.id)
    .order("closeout_date", { ascending: true });

  if (parsed.data.fromDate) {
    query = query.gte("closeout_date", parsed.data.fromDate);
  }
  if (parsed.data.toDate) {
    query = query.lte("closeout_date", parsed.data.toDate);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to load closeouts: ${error.message}`);
  }

  return data ?? [];
}

export async function listUserCloseoutInputs(
  supabase: KudilogSupabaseClient,
  rawRange: unknown = {},
): Promise<DailyCloseoutInput[]> {
  const user = await requireAuthenticatedUser(supabase);

  const parsed = CloseoutDateRangeSchema.safeParse(rawRange);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue?.message ?? "Invalid date range");
  }

  let closeoutsQuery = supabase
    .from("daily_closeouts")
    .select("*")
    .eq("user_id", user.id)
    .order("closeout_date", { ascending: true });

  if (parsed.data.fromDate) {
    closeoutsQuery = closeoutsQuery.gte("closeout_date", parsed.data.fromDate);
  }
  if (parsed.data.toDate) {
    closeoutsQuery = closeoutsQuery.lte("closeout_date", parsed.data.toDate);
  }

  const { data: closeoutRows, error: closeoutErr } = await closeoutsQuery;
  if (closeoutErr) {
    throw new Error(`Failed to load closeouts: ${closeoutErr.message}`);
  }

  const rows = closeoutRows ?? [];
  if (rows.length === 0) {
    return [];
  }

  const closeoutIds = rows.map((row) => row.id);

  const [outflowsRes, creditsRes, repaymentsRes] = await Promise.all([
    supabase
      .from("outflows")
      .select("*")
      .eq("user_id", user.id)
      .in("closeout_id", closeoutIds),
    supabase
      .from("credit_entries")
      .select("*")
      .eq("user_id", user.id)
      .in("closeout_id", closeoutIds),
    supabase
      .from("credit_repayments")
      .select("*")
      .eq("user_id", user.id)
      .in("closeout_id", closeoutIds),
  ]);

  if (outflowsRes.error) {
    throw new Error(`Failed to load outflows: ${outflowsRes.error.message}`);
  }
  if (creditsRes.error) {
    throw new Error(`Failed to load credit entries: ${creditsRes.error.message}`);
  }
  if (repaymentsRes.error) {
    throw new Error(
      `Failed to load credit repayments: ${repaymentsRes.error.message}`,
    );
  }

  const outflowsByCloseout = new Map<string, OutflowItem[]>();
  for (const row of (outflowsRes.data ?? []) as OutflowRow[]) {
    const list = outflowsByCloseout.get(row.closeout_id) ?? [];
    list.push({
      id: row.id,
      amountMinor: Number(row.amount_minor),
      tag: row.tag,
      note: row.note,
    });
    outflowsByCloseout.set(row.closeout_id, list);
  }

  const creditsByCloseout = new Map<string, CreditGivenItem[]>();
  for (const row of (creditsRes.data ?? []) as CreditEntryRow[]) {
    const list = creditsByCloseout.get(row.closeout_id) ?? [];
    list.push({
      id: row.id,
      customerName: row.customer_name,
      creditType: row.credit_type,
      amountMinor: Number(row.amount_minor),
      note: row.note,
    });
    creditsByCloseout.set(row.closeout_id, list);
  }

  const repaymentsByCloseout = new Map<string, CreditRepaymentItem[]>();
  for (const row of (repaymentsRes.data ?? []) as CreditRepaymentRow[]) {
    const list = repaymentsByCloseout.get(row.closeout_id) ?? [];
    list.push({
      id: row.id,
      customerName: row.customer_name,
      amountMinor: Number(row.amount_minor),
      paymentChannel: row.payment_channel,
      note: row.note,
    });
    repaymentsByCloseout.set(row.closeout_id, list);
  }

  return rows.map((row) =>
    DailyCloseoutInputSchema.parse({
      closeoutDate: row.closeout_date,
      closingCashMinor: Number(row.closing_cash_minor),
      closingPosMinor: Number(row.closing_pos_minor),
      openingCashMinor:
        row.opening_cash_minor !== null ? Number(row.opening_cash_minor) : null,
      openingPosMinor:
        row.opening_pos_minor !== null ? Number(row.opening_pos_minor) : null,
      isBaseline: row.is_baseline,
      isDayClosed: true,
      outflows: outflowsByCloseout.get(row.id) ?? [],
      creditsGiven: creditsByCloseout.get(row.id) ?? [],
      creditRepayments: repaymentsByCloseout.get(row.id) ?? [],
    }),
  );
}
