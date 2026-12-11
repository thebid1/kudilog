import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getSanitizedDeploymentStatus,
  validatePublicRuntimeEnv,
} from "@/lib/security/env";

describe("public runtime environment validation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses safe public defaults without enabling an unauthenticated app mode", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_NAME", "");
    vi.stubEnv("NEXT_PUBLIC_DEFAULT_CURRENCY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const env = validatePublicRuntimeEnv({});

    expect(env).toMatchObject({
      appName: "Kudilog",
      defaultCurrency: "NGN",
      supabaseConfigured: false,
    });
    expect(getSanitizedDeploymentStatus()).toEqual({
      appName: "Kudilog",
      currency: "NGN",
    });
  });

  it("accepts a complete HTTPS Supabase configuration", () => {
    expect(
      validatePublicRuntimeEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
      }),
    ).toMatchObject({
      supabaseConfigured: true,
      supabaseUrl: "https://project.supabase.co",
      supabaseAnonKey: "public-anon-key",
    });
  });

  it("reads Next.js public environment variables when no override is supplied", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-anon-key");

    expect(validatePublicRuntimeEnv()).toMatchObject({
      supabaseConfigured: true,
      supabaseUrl: "https://project.supabase.co",
      supabaseAnonKey: "public-anon-key",
    });
  });

  it("rejects partial or insecure Supabase configuration", () => {
    expect(() =>
      validatePublicRuntimeEnv({
        NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
      }),
    ).toThrow("must be set together");

    expect(() =>
      validatePublicRuntimeEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://project.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "public-anon-key",
      }),
    ).toThrow("must use HTTPS");
  });

  it("rejects non-NGN currency configuration", () => {
    expect(() =>
      validatePublicRuntimeEnv({ NEXT_PUBLIC_DEFAULT_CURRENCY: "USD" }),
    ).toThrow();
  });
});
