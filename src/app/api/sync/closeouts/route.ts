import { NextResponse } from "next/server";
import { listUserCloseoutInputs } from "@/lib/data/closeouts";
import { UnauthorizedError, ValidationError } from "@/lib/data/errors";
import { applySyncMutationForUser } from "@/lib/data/sync";
import {
  getRateLimitClientKey,
  globalApiRateLimiter,
} from "@/lib/security/rate-limit";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const SYNC_WRITE_LIMIT = { limit: 60, windowMs: 60_000 };
const SYNC_READ_LIMIT = { limit: 40, windowMs: 60_000 };

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 },
    );
  }

  const rate = globalApiRateLimiter.check(
    getRateLimitClientKey(request, "sync:get"),
    SYNC_READ_LIMIT,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sync requests. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  try {
    const url = new URL(request.url);
    const fromDate = url.searchParams.get("fromDate") ?? undefined;
    const toDate = url.searchParams.get("toDate") ?? undefined;

    const supabase = await createSupabaseServerClient();
    const closeouts = await listUserCloseoutInputs(supabase, {
      fromDate,
      toDate,
    });

    return NextResponse.json({ closeouts });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to load closeouts.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 },
    );
  }

  const rate = globalApiRateLimiter.check(
    getRateLimitClientKey(request, "sync:post"),
    SYNC_WRITE_LIMIT,
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sync writes. Please slow down." },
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
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const result = await applySyncMutationForUser(supabase, body);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to apply sync mutation.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
