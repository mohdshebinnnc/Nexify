import { NextResponse, type NextRequest } from "next/server";
import { setUserRole } from "@/lib/auth/accounts";
import { requireUser } from "@/lib/auth/guards";
import { isUserId, parseRoleUpdate } from "@/lib/auth/validation";
import { NO_STORE, assertSameOrigin, errorResponse, jsonError, readJson } from "@/lib/http";

/** Admins only: change another account's role. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const admin = await requireUser("admin:users:update");
    const { id } = await ctx.params;
    if (!isUserId(id)) return jsonError("User not found.", 404, undefined, "NOT_FOUND");
    // Prevents an admin from accidentally removing the last admin (themselves).
    if (id === admin.id) return jsonError("You can't change your own role.", 400, undefined, "SELF_ROLE_CHANGE");

    const { role } = parseRoleUpdate(await readJson(req));
    const user = await setUserRole(id, role);
    console.info(`[admin] ${admin.id} set role of ${id} to ${role}`);
    return NextResponse.json({ user }, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error, "role change");
  }
}
