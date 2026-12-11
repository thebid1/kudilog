import { describe, expect, it, vi } from "vitest";
import { listUserCloseouts } from "@/lib/data/closeouts";
import { UnauthorizedError, ValidationError } from "@/lib/data/errors";
import {
  getCurrentUserProfile,
  upsertBusinessProfile,
} from "@/lib/data/profile";
import type { KudilogSupabaseClient } from "@/lib/supabase/types";

function createMockSupabase(options: {
  userId?: string | null;
  authError?: boolean;
  profileRow?: Record<string, unknown> | null;
  closeoutRows?: Record<string, unknown>[];
}) {
  const eqCalls: Array<{ column: string; value: unknown }> = [];
  const upsertCalls: unknown[] = [];

  const fromMock = vi.fn((table: string) => {
    if (table === "business_profiles") {
      return {
        select: () => ({
          eq: (column: string, value: unknown) => {
            eqCalls.push({ column, value });
            return {
              maybeSingle: async () => ({
                data: options.profileRow ?? null,
                error: null,
              }),
            };
          },
        }),
        upsert: (payload: unknown) => {
          upsertCalls.push(payload);
          return {
            select: () => ({
              single: async () => ({
                data: {
                  ...(payload as Record<string, unknown>),
                  onboarding_completed: false,
                  created_at: "2026-12-02T00:00:00Z",
                  updated_at: "2026-12-02T00:00:00Z",
                },
                error: null,
              }),
            }),
          };
        },
      };
    }

    if (table === "daily_closeouts") {
      const chain = {
        eq: (column: string, value: unknown) => {
          eqCalls.push({ column, value });
          return chain;
        },
        order: () => chain,
        gte: () => chain,
        lte: () => chain,
        then: (
          resolve: (val: { data: unknown[]; error: null }) => unknown,
        ) => {
          resolve({ data: options.closeoutRows ?? [], error: null });
        },
      };
      return {
        select: () => chain,
      };
    }

    throw new Error(`Unexpected table ${table}`);
  });

  const supabase = {
    auth: {
      getUser: async () => ({
        data: {
          user: options.userId
            ? { id: options.userId, email: "shop@example.com" }
            : null,
        },
        error: options.authError ? new Error("Invalid session") : null,
      }),
    },
    from: fromMock,
  } as unknown as KudilogSupabaseClient;

  return { supabase, fromMock, eqCalls, upsertCalls };
}

describe("Stage 2 tenant isolation & data validation", () => {
  it("rejects unauthenticated profile reads and writes before querying tables", async () => {
    const { supabase, fromMock } = createMockSupabase({ userId: null });

    await expect(getCurrentUserProfile(supabase)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(
      upsertBusinessProfile(supabase, { businessName: "Attacker Shop" }),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("forces tenant ID from authenticated user and locks currency to NGN", async () => {
    const { supabase, upsertCalls, eqCalls } = createMockSupabase({
      userId: "user-tenant-123",
    });

    // Attempt to spoof another tenant's id and currency
    const saved = await upsertBusinessProfile(supabase, {
      id: "attacker-other-user",
      currency_code: "USD",
      businessName: "  Amina Provisions  ",
    });

    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0]).toEqual({
      id: "user-tenant-123",
      business_name: "Amina Provisions",
      currency_code: "NGN",
    });
    expect(saved.id).toBe("user-tenant-123");

    await getCurrentUserProfile(supabase);
    expect(eqCalls).toContainEqual({ column: "id", value: "user-tenant-123" });
  });

  it("rejects blank or overlong business names with ValidationError", async () => {
    const { supabase, fromMock } = createMockSupabase({
      userId: "user-tenant-123",
    });

    await expect(
      upsertBusinessProfile(supabase, { businessName: "   " }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      upsertBusinessProfile(supabase, { businessName: "A".repeat(81) }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(fromMock).not.toHaveBeenCalled();
  });

  it("scopes closeout queries to auth user_id and rejects inverted date ranges", async () => {
    const { supabase, eqCalls } = createMockSupabase({
      userId: "user-tenant-456",
      closeoutRows: [],
    });

    await expect(
      listUserCloseouts(supabase, {
        fromDate: "2026-12-10",
        toDate: "2026-12-01",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const rows = await listUserCloseouts(supabase, {
      fromDate: "2026-12-01",
      toDate: "2026-12-10",
    });

    expect(rows).toEqual([]);
    expect(eqCalls).toContainEqual({
      column: "user_id",
      value: "user-tenant-456",
    });
  });
});
