import { NextResponse } from "next/server";
import { getEnvironmentReport, hasAdminEmailAllowlistConfigured, isStorageConfiguredForRuntime, toSafeEnvironmentIssueCodes } from "@/lib/env";

export async function GET() {
  const report = getEnvironmentReport();
  const payload = {
    status: report.isValid ? "ok" : "degraded",
    application: "ndambi-memorial",
    databaseConfigured: report.supabaseConfigured,
    storageConfigured: isStorageConfiguredForRuntime(),
    adminDirectoryMode: hasAdminEmailAllowlistConfigured() ? "database-and-allowlist" : "database-only",
    issues: toSafeEnvironmentIssueCodes(report),
  };

  return NextResponse.json(payload, {
    status: report.isValid ? 200 : 503,
    headers: {
      "cache-control": "no-store",
    },
  });
}
