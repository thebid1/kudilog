import { NextResponse } from "next/server";
import { UnauthorizedError, ValidationError } from "@/lib/data/errors";
import {
  getCurrentUserProfile,
  upsertBusinessProfile,
} from "@/lib/data/profile";
import {
  getRateLimitClientKey,
  globalApiRateLimiter,
} from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PROFILE_WRITE_LIMIT = { limit: 30, windowMs: 60_000 };

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 },
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { user, profile } = await getCurrentUserProfile(supabase);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email ?? null,
      },
      profile,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to load profile";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 },
    );
  }

  const rate = globalApiRateLimiter.check(
    getRateLimitClientKey(request, "profile:put"),
    PROFILE_WRITE_LIMIT,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many profile updates. Please slow down." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400 },
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const profile = await upsertBusinessProfile(supabase, body);
    return NextResponse.json({ profile });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to save profile";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
