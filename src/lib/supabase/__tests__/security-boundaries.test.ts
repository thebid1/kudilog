import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isAuthPath,
  isProtectedPath,
  sanitizeNextPath,
} from "@/lib/supabase/proxy";

describe("Stage 2 auth routing & RLS migration boundaries", () => {
  it("sanitizes post-login redirect paths against open redirects", () => {
    expect(sanitizeNextPath(undefined)).toBe("/account");
    expect(sanitizeNextPath("/account")).toBe("/account");
    expect(sanitizeNextPath("/account?tab=profile")).toBe(
      "/account?tab=profile",
    );
    expect(sanitizeNextPath("//evil.example.com")).toBe("/account");
    expect(sanitizeNextPath("https://evil.example.com")).toBe("/account");
  });

  it("classifies protected and auth routes accurately", () => {
    expect(isProtectedPath("/account")).toBe(true);
    expect(isProtectedPath("/account/settings")).toBe(true);
    expect(isProtectedPath("/")).toBe(false);
    expect(isProtectedPath("/closeout")).toBe(true);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/auth/callback")).toBe(false);
    expect(isProtectedPath("/api/profile")).toBe(false);
    expect(isAuthPath("/login")).toBe(true);
    expect(isAuthPath("/account")).toBe(false);
  });

  it("enables RLS and auth.uid() tenant policies across all 5 tables in initial migration", () => {
    const migrationPath = path.resolve(
      process.cwd(),
      "supabase/migrations/20261202000001_initial_schema.sql",
    );
    const sql = fs.readFileSync(migrationPath, "utf8");

    const tables = [
      "business_profiles",
      "daily_closeouts",
      "outflows",
      "credit_entries",
      "credit_repayments",
    ];

    for (const table of tables) {
      expect(sql).toContain(
        `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`,
      );
    }

    // Child tables verify parent closeout ownership
    expect(sql).toContain("WHERE dc.id = closeout_id AND dc.user_id = auth.uid()");
    // Currency strictly constrained to NGN
    expect(sql).toContain("CHECK (currency_code = 'NGN')");
  });
});
