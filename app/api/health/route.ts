import { NextResponse } from "next/server";
import { describeAIConfig } from "@/lib/ai/config";
import { pingDatabase } from "@/lib/db";

/**
 * Health check for uptime monitors and local setup verification.
 * Reports whether the database is reachable and whether an AI provider key is
 * configured. Never returns secrets.
 */
export async function GET() {
  const database = (await pingDatabase()) ? "ok" : "error";
  const ai = describeAIConfig();
  const ok = database === "ok" && ai.configured;
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", database, ai },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
