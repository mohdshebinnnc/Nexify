import type { Metadata } from "next";
import { redirect } from "next/navigation";
import AccessDenied from "@/components/auth/AccessDenied";
import { getCurrentUser } from "@/lib/auth/guards";
import { can } from "@/lib/auth/roles";
import AdminUsers from "./admin-users";

export const metadata: Metadata = { title: "Admin · Nexify" };

export default async function AdminPage() {
  // Checked against the database, not the session token: a demoted admin
  // loses access immediately.
  const user = await getCurrentUser();
  if (!user) redirect("/auth/signin?callbackUrl=%2Fadmin&error=SessionExpired");
  if (!can(user.role, "admin:users:read")) {
    return <AccessDenied message="This area is for administrators. Your account doesn't have the admin role." />;
  }
  return <AdminUsers currentUserId={user.id} />;
}
