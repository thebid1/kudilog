import { createHash } from "node:crypto";
import { SyncMutationRequestSchema } from "@/lib/offline/sync-manager";
import type { SyncTransportResult } from "@/lib/offline/types";
import type { KudilogSupabaseClient } from "@/lib/supabase/types";
import { ValidationError } from "./errors";
import { requireAuthenticatedUser } from "./profile";

function deriveChildUuid(
  parentMutationId: string,
  childGroup: "outflows" | "credit_entries" | "credit_repayments",
  index: number,
): string {
  const digest = createHash("sha256")
    .update(`${parentMutationId}:${childGroup}:${index}`)
    .digest();

  const bytes = Uint8Array.from(digest.subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function applySyncMutationForUser(
  supabase: KudilogSupabaseClient,
  rawBody: unknown,
): Promise<SyncTransportResult> {
  const user = await requireAuthenticatedUser(supabase);

  const parsed = SyncMutationRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue?.message ?? "Invalid sync mutation payload.");
  }

  const mutation = parsed.data;

  // Idempotency check for upsert mutations keyed by (user_id, client_mutation_id)
  if (mutation.operation === "upsert") {
    const { data: existingMutation, error: checkError } = await supabase
      .from("daily_closeouts")
      .select("id")
      .eq("user_id", user.id)
      .eq("client_mutation_id", mutation.clientMutationId)
      .maybeSingle();

    if (checkError) {
      throw new Error(`Failed idempotency check: ${checkError.message}`);
    }

    if (existingMutation) {
      return {
        status: "deduplicated",
        closeoutDate: mutation.closeoutDate,
        clientMutationId: mutation.clientMutationId,
      };
    }

    const payload = mutation.payload;
    if (!payload) {
      throw new ValidationError("Missing closeout payload.");
    }

    const { data: upsertedRow, error: upsertError } = await supabase
      .from("daily_closeouts")
      .upsert(
        {
          user_id: user.id,
          closeout_date: payload.closeoutDate,
          closing_cash_minor: payload.closingCashMinor,
          closing_pos_minor: payload.closingPosMinor,
          opening_cash_minor: payload.openingCashMinor ?? null,
          opening_pos_minor: payload.openingPosMinor ?? null,
          is_baseline: payload.isBaseline,
          notes: null,
          client_mutation_id: mutation.clientMutationId,
        },
        { onConflict: "user_id,closeout_date" },
      )
      .select("id")
      .single();

    if (upsertError || !upsertedRow) {
      throw new Error(
        `Failed to sync closeout: ${upsertError?.message ?? "Unknown error"}`,
      );
    }

    const closeoutId = upsertedRow.id;

    // Replace child items atomically per closeout_id using deterministic child UUIDs
    const { error: delOutflowsErr } = await supabase
      .from("outflows")
      .delete()
      .eq("user_id", user.id)
      .eq("closeout_id", closeoutId);
    if (delOutflowsErr) {
      throw new Error(`Failed clearing outflows: ${delOutflowsErr.message}`);
    }

    if (payload.outflows.length > 0) {
      const { error: insOutflowsErr } = await supabase.from("outflows").insert(
        payload.outflows.map((item, idx) => ({
          user_id: user.id,
          closeout_id: closeoutId,
          outflow_date: payload.closeoutDate,
          amount_minor: item.amountMinor,
          tag: item.tag,
          note: item.note ?? null,
          client_mutation_id: deriveChildUuid(
            mutation.clientMutationId,
            "outflows",
            idx,
          ),
        })),
      );
      if (insOutflowsErr) {
        throw new Error(`Failed inserting outflows: ${insOutflowsErr.message}`);
      }
    }

    const { error: delCreditsErr } = await supabase
      .from("credit_entries")
      .delete()
      .eq("user_id", user.id)
      .eq("closeout_id", closeoutId);
    if (delCreditsErr) {
      throw new Error(`Failed clearing credits: ${delCreditsErr.message}`);
    }

    if (payload.creditsGiven.length > 0) {
      const { error: insCreditsErr } = await supabase
        .from("credit_entries")
        .insert(
          payload.creditsGiven.map((item, idx) => ({
            user_id: user.id,
            closeout_id: closeoutId,
            entry_date: payload.closeoutDate,
            customer_name: item.customerName,
            credit_type: item.creditType,
            amount_minor: item.amountMinor,
            note: item.note ?? null,
            client_mutation_id: deriveChildUuid(
              mutation.clientMutationId,
              "credit_entries",
              idx,
            ),
          })),
        );
      if (insCreditsErr) {
        throw new Error(`Failed inserting credits: ${insCreditsErr.message}`);
      }
    }

    const { error: delRepayErr } = await supabase
      .from("credit_repayments")
      .delete()
      .eq("user_id", user.id)
      .eq("closeout_id", closeoutId);
    if (delRepayErr) {
      throw new Error(`Failed clearing repayments: ${delRepayErr.message}`);
    }

    if (payload.creditRepayments.length > 0) {
      const { error: insRepayErr } = await supabase
        .from("credit_repayments")
        .insert(
          payload.creditRepayments.map((item, idx) => ({
            user_id: user.id,
            closeout_id: closeoutId,
            repayment_date: payload.closeoutDate,
            customer_name: item.customerName,
            amount_minor: item.amountMinor,
            payment_channel: item.paymentChannel,
            note: item.note ?? null,
            client_mutation_id: deriveChildUuid(
              mutation.clientMutationId,
              "credit_repayments",
              idx,
            ),
          })),
        );
      if (insRepayErr) {
        throw new Error(`Failed inserting repayments: ${insRepayErr.message}`);
      }
    }

    return {
      status: "applied",
      closeoutDate: mutation.closeoutDate,
      clientMutationId: mutation.clientMutationId,
    };
  }

  // Delete operation for closeoutDate scoped strictly by user_id
  const { error: deleteError } = await supabase
    .from("daily_closeouts")
    .delete()
    .eq("user_id", user.id)
    .eq("closeout_date", mutation.closeoutDate);

  if (deleteError) {
    throw new Error(`Failed deleting closeout: ${deleteError.message}`);
  }

  return {
    status: "applied",
    closeoutDate: mutation.closeoutDate,
    clientMutationId: mutation.clientMutationId,
  };
}
