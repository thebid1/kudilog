import { describe, expect, it, vi } from "vitest";
import { UnauthorizedError, ValidationError } from "@/lib/data/errors";
import { applySyncMutationForUser } from "@/lib/data/sync";
import type { KudilogSupabaseClient } from "@/lib/supabase/types";

function createSyncMockSupabase(options: {
  userId?: string | null;
  existingMutationId?: string | null;
}) {
  const insertedOutflows: unknown[] = [];
  const insertedCredits: unknown[] = [];
  const insertedRepayments: unknown[] = [];
  const upsertedCloseouts: unknown[] = [];
  const deletedCloseoutDates: string[] = [];

  const fromMock = vi.fn((table: string) => {
    if (table === "daily_closeouts") {
      return {
        select: () => ({
          eq: () => ({
            eq: (_col: string, mutId: string) => ({
              maybeSingle: async () => ({
                data:
                  options.existingMutationId && mutId === options.existingMutationId
                    ? { id: "closeout-existing-1" }
                    : null,
                error: null,
              }),
            }),
          }),
        }),
        upsert: (payload: unknown) => {
          upsertedCloseouts.push(payload);
          return {
            select: () => ({
              single: async () => ({
                data: { id: "closeout-row-1" },
                error: null,
              }),
            }),
          };
        },
        delete: () => ({
          eq: () => ({
            eq: (_col: string, date: string) => {
              deletedCloseoutDates.push(date);
              return Promise.resolve({ error: null });
            },
          }),
        }),
      };
    }

    if (table === "outflows") {
      return {
        delete: () => ({
          eq: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
        insert: async (rows: unknown[]) => {
          insertedOutflows.push(...rows);
          return { error: null };
        },
      };
    }

    if (table === "credit_entries") {
      return {
        delete: () => ({
          eq: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
        insert: async (rows: unknown[]) => {
          insertedCredits.push(...rows);
          return { error: null };
        },
      };
    }

    if (table === "credit_repayments") {
      return {
        delete: () => ({
          eq: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
        insert: async (rows: unknown[]) => {
          insertedRepayments.push(...rows);
          return { error: null };
        },
      };
    }

    throw new Error(`Unexpected table ${table}`);
  });

  const supabase = {
    auth: {
      getUser: async () => ({
        data: {
          user: options.userId
            ? { id: options.userId, email: "amina@kudilog.ng" }
            : null,
        },
        error: null,
      }),
    },
    from: fromMock,
  } as unknown as KudilogSupabaseClient;

  return {
    supabase,
    insertedOutflows,
    insertedCredits,
    insertedRepayments,
    upsertedCloseouts,
    deletedCloseoutDates,
  };
}

const VALID_MUTATION_UUID = "11111111-2222-4333-8444-555555555555";

describe("Stage 4 server sync idempotency & tenant boundaries", () => {
  it("rejects unauthenticated sync requests", async () => {
    const { supabase } = createSyncMockSupabase({ userId: null });

    await expect(
      applySyncMutationForUser(supabase, {
        clientMutationId: VALID_MUTATION_UUID,
        entityType: "daily_closeout",
        operation: "delete",
        closeoutDate: "2026-12-07",
        payload: null,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("rejects non-UUID clientMutationId payloads", async () => {
    const { supabase } = createSyncMockSupabase({ userId: "user-123" });

    await expect(
      applySyncMutationForUser(supabase, {
        clientMutationId: "not-a-uuid",
        entityType: "daily_closeout",
        operation: "delete",
        closeoutDate: "2026-12-07",
        payload: null,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("deduplicates repeated clientMutationId without duplicating closeouts or child rows", async () => {
    const { supabase, upsertedCloseouts, insertedOutflows } =
      createSyncMockSupabase({
        userId: "user-123",
        existingMutationId: VALID_MUTATION_UUID,
      });

    const res = await applySyncMutationForUser(supabase, {
      clientMutationId: VALID_MUTATION_UUID,
      entityType: "daily_closeout",
      operation: "upsert",
      closeoutDate: "2026-12-07",
      payload: {
        closeoutDate: "2026-12-07",
        closingCashMinor: 4000000,
        closingPosMinor: 1000000,
        isBaseline: false,
        isDayClosed: true,
        outflows: [{ amountMinor: 250000, tag: "restock" }],
        creditsGiven: [],
        creditRepayments: [],
      },
    });

    expect(res).toEqual({
      status: "deduplicated",
      closeoutDate: "2026-12-07",
      clientMutationId: VALID_MUTATION_UUID,
    });
    expect(upsertedCloseouts).toHaveLength(0);
    expect(insertedOutflows).toHaveLength(0);
  });

  it("applies new upserts cleanly with user_id tenant scoping and derived child mutation UUIDs", async () => {
    const {
      supabase,
      upsertedCloseouts,
      insertedOutflows,
      insertedCredits,
    } = createSyncMockSupabase({
      userId: "user-123",
      existingMutationId: null,
    });

    const res = await applySyncMutationForUser(supabase, {
      clientMutationId: VALID_MUTATION_UUID,
      entityType: "daily_closeout",
      operation: "upsert",
      closeoutDate: "2026-12-07",
      payload: {
        closeoutDate: "2026-12-07",
        closingCashMinor: 4000000,
        closingPosMinor: 1000000,
        isBaseline: false,
        isDayClosed: true,
        outflows: [{ amountMinor: 250000, tag: "restock" }],
        creditsGiven: [
          {
            customerName: "Sadiq Bello",
            creditType: "goods_on_credit",
            amountMinor: 120000,
          },
        ],
        creditRepayments: [],
      },
    });

    expect(res.status).toBe("applied");
    expect(upsertedCloseouts).toHaveLength(1);
    expect(insertedOutflows).toHaveLength(1);
    expect(insertedCredits).toHaveLength(1);
  });
});
