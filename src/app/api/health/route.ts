import { NextResponse } from "next/server";
import { KUDILOG_APP_VERSION } from "@/lib/pwa/reminders";
import { getSanitizedDeploymentStatus } from "@/lib/security/env";

export async function GET() {
  const status = getSanitizedDeploymentStatus();

  return NextResponse.json(
    {
      ok: true,
      appName: status.appName,
      version: KUDILOG_APP_VERSION,
      currency: status.currency,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
