import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAccount } from "@/lib/auth/accounts";
import { getCurrentUser } from "@/lib/auth/guards";
import AccountActions from "./account-actions";

export const metadata: Metadata = { title: "Account · Nexify" };

function formatDate(date: Date | null) {
  return date
    ? date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC"
    : "Never";
}

export default async function AccountPage() {
  // The proxy already requires a session; this re-checks it against the database.
  const user = await getCurrentUser();
  if (!user) redirect("/auth/signin?callbackUrl=%2Faccount&error=SessionExpired");
  const account = await getAccount(user.id);
  if (!account) redirect("/auth/signin?callbackUrl=%2Faccount&error=SessionExpired");

  const rows: [string, string][] = [
    ["Name", account.name ?? "Not set"],
    ["Email", account.email],
    ["Role", account.role === "ADMIN" ? "Administrator" : "Member"],
    ["Member since", formatDate(account.createdAt)],
    ["Last sign-in", formatDate(account.lastLoginAt)],
    ["Password last changed", account.passwordChangedAt ? formatDate(account.passwordChangedAt) : "Not changed since sign-up"],
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Account</h1>
        <p className="mt-1 text-sm text-muted">Your profile, password and active sessions.</p>
      </div>

      <section className="rounded-xl border border-border bg-card p-5" aria-labelledby="profile-heading">
        <h2 id="profile-heading" className="mb-4 text-sm font-semibold text-foreground">Profile</h2>
        <dl className="divide-y divide-border text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
              <dt className="w-44 shrink-0 text-muted">{label}</dt>
              <dd className="break-all text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <AccountActions email={account.email} name={account.name} />
    </div>
  );
}
