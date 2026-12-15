"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/auth/FormControls";
import type { Role } from "@/lib/auth/roles";
import { readErrorMessage, redirectToSignIn } from "@/lib/client-fetch";

interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  createdAt: string;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  analyses: number;
}

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";

export default function AdminUsers({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/users")
      .then(async (res) => {
        if (res.status === 401) return redirectToSignIn();
        if (!res.ok) return setError(await readErrorMessage(res));
        setUsers((await res.json()).users);
      })
      .catch(() => setError("Could not reach the server. Please try again."));
  }, []);

  const changeRole = async (user: AdminUser, role: Role) => {
    if (role === user.role) return;
    if (!window.confirm(`Change ${user.email} to ${role === "ADMIN" ? "an administrator" : "a regular member"}?`)) return;
    setRowError(null);
    setSavingId(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (res.status === 401) return redirectToSignIn();
      if (!res.ok) {
        setRowError(await readErrorMessage(res));
        return;
      }
      setUsers((prev) => prev?.map((u) => (u.id === user.id ? { ...u, role } : u)) ?? prev);
    } catch {
      setRowError("Could not reach the server. Please try again.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Users</h1>
        <p className="mt-1 text-sm text-muted">
          Manage roles. Admins can open this page; members can use history, dashboard and sharing. Role changes apply immediately.
        </p>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {rowError && <Alert kind="error">{rowError}</Alert>}

      {!users && !error && (
        <div className="flex items-center gap-3 py-10 text-muted" role="status">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
          Loading users...
        </div>
      )}

      {users && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Analyses</th>
                <th className="px-4 py-3 font-medium">Joined</th>
                <th className="px-4 py-3 font-medium">Last sign-in</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                const locked = u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now();
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{u.name ?? "—"}{isSelf && <span className="ml-2 text-xs text-muted">(you)</span>}</p>
                      <p className="text-xs text-muted">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <label className="sr-only" htmlFor={`role-${u.id}`}>Role for {u.email}</label>
                      <select
                        id={`role-${u.id}`}
                        value={u.role}
                        disabled={isSelf || savingId === u.id}
                        title={isSelf ? "You can't change your own role" : undefined}
                        onChange={(e) => changeRole(u, e.target.value as Role)}
                        className="rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground disabled:opacity-60"
                      >
                        <option value="USER">Member</option>
                        <option value="ADMIN">Admin</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-foreground">{u.analyses}</td>
                    <td className="px-4 py-3 text-muted">{fmt(u.createdAt)}</td>
                    <td className="px-4 py-3 text-muted">{fmt(u.lastLoginAt)}</td>
                    <td className="px-4 py-3">
                      {locked ? (
                        <span className="rounded bg-error/15 px-2 py-0.5 text-xs text-error">Locked (failed sign-ins)</span>
                      ) : (
                        <span className="rounded bg-success/15 px-2 py-0.5 text-xs text-success">Active</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {users.length === 0 && <p className="p-4 text-sm text-muted">No accounts yet.</p>}
        </div>
      )}
    </div>
  );
}
