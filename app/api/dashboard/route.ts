import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/guards";
import { getDashboardStats } from "@/lib/db";
import { NO_STORE, errorResponse } from "@/lib/http";

export async function GET() {
  try {
    const user = await requireUser("dashboard:read");
    const stats = await getDashboardStats(user.id);
    return NextResponse.json(stats, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "dashboard");
  }
}
