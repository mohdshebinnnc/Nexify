import { NextResponse } from "next/server";
import { listUsers } from "@/lib/auth/accounts";
import { requireUser } from "@/lib/auth/guards";
import { NO_STORE, errorResponse } from "@/lib/http";

/** Admins only: the most recent accounts with their role and activity. */
export async function GET() {
  try {
    await requireUser("admin:users:read");
    return NextResponse.json({ users: await listUsers() }, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "user list");
  }
}
