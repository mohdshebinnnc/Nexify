"use client";

import { signOut } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Field,
  PasswordInput,
  PasswordRequirements,
  Spinner,
  primaryButtonClass,
} from "@/components/auth/FormControls";
import { passwordProblems } from "@/lib/auth/password-policy";
import { readErrorMessage, redirectToSignIn } from "@/lib/client-fetch";

interface SessionInfo {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  userAgent: string | null;
  current: boolean;
}

/** "Chrome on macOS" from a user-agent string; good enough to recognise a device. */
function describeDevice(ua: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl|node|undici|python|postman/i.test(ua)
              ? "Script or API client"
              : "Browser";
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} on ${os}` : browser;
}

function timeAgo(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return `${Math.floor(hrs / 24)} d ago`;
}

function ChangePasswordForm({
  email,
  name,
  onChanged,
}: {
  email: string;
  name: string | null;
  onChanged: () => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!current) return setError("Enter your current password.");
    const problems = passwordProblems(next, { email, name });
    if (problems.length) return setError(problems[0]);
    if (next !== confirm) return setError("The new passwords don't match.");
    if (next === current) return setError("Your new password must be different from the current one.");

    setPending(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      if (res.status === 401) return redirectToSignIn();
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      setSuccess((await res.json()).message);
      setCurrent("");
      setNext("");
      setConfirm("");
      onChanged();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5" aria-labelledby="password-heading">
      <h2 id="password-heading" className="text-sm font-semibold text-foreground">Change password</h2>
      <p className="mb-4 mt-1 text-xs text-muted">Your other devices will be signed out. This one stays signed in.</p>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Alert kind="error">{error}</Alert>}
        {success && <Alert kind="success">{success}</Alert>}
        <Field label="Current password" htmlFor="current-password">
          <PasswordInput id="current-password" value={current} onChange={setCurrent} autoComplete="current-password" disabled={pending} />
        </Field>
        <Field label="New password" htmlFor="new-password" hint={<PasswordRequirements password={next} context={{ email, name }} />}>
          <PasswordInput id="new-password" value={next} onChange={setNext} autoComplete="new-password" disabled={pending} />
        </Field>
        <Field
          label="Confirm new password"
          htmlFor="confirm-password"
          hint={confirm && confirm !== next ? <p className="text-xs text-error">The new passwords don&apos;t match.</p> : null}
        >
          <PasswordInput
            id="confirm-password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            disabled={pending}
            invalid={Boolean(confirm) && confirm !== next}
          />
        </Field>
        <button type="submit" disabled={pending} className={`${primaryButtonClass} sm:w-auto`}>
          {pending && <Spinner />}
          {pending ? "Changing password..." : "Change password"}
        </button>
      </form>
    </section>
  );
}

function Sessions({ reloadKey }: { reloadKey: number }) {
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/account/sessions");
      if (res.status === 401) return redirectToSignIn();
      if (!res.ok) return setError(await readErrorMessage(res));
      setSessions((await res.json()).sessions);
    } catch {
      setError("Could not load your sessions. Please try again.");
    }
  }, []);

  useEffect(() => {
    // Load on mount, and again after a password change signs other devices out.
    load();
  }, [load, reloadKey]);

  const signOutOne = async (session: SessionInfo) => {
    setError(null);
    setNotice(null);
    setBusy(session.id);
    try {
      const res = await fetch(`/api/account/sessions/${session.id}`, { method: "DELETE" });
      if (res.status === 401) return redirectToSignIn();
      if (!res.ok) return setError(await readErrorMessage(res));
      if (session.current) {
        await signOut({ redirectTo: "/" });
        return;
      }
      setNotice(`${describeDevice(session.userAgent)} was signed out.`);
      await load();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const signOutOthers = async () => {
    if (!window.confirm("Sign out of Nexify on every other device?")) return;
    setError(null);
    setNotice(null);
    setBusy("others");
    try {
      const res = await fetch("/api/account/sessions", { method: "DELETE" });
      if (res.status === 401) return redirectToSignIn();
      if (!res.ok) return setError(await readErrorMessage(res));
      const { signedOutSessions } = await res.json();
      setNotice(
        signedOutSessions
          ? `Signed out of ${signedOutSessions} other session${signedOutSessions === 1 ? "" : "s"}.`
          : "No other devices were signed in."
      );
      await load();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const others = sessions?.filter((s) => !s.current).length ?? 0;

  return (
    <section className="rounded-xl border border-border bg-card p-5" aria-labelledby="sessions-heading">
      <h2 id="sessions-heading" className="text-sm font-semibold text-foreground">Where you&apos;re signed in</h2>
      <p className="mb-4 mt-1 text-xs text-muted">
        Don&apos;t recognise a device, or used a shared computer? Sign it out here. It loses access immediately.
      </p>
      <div className="space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        {notice && <Alert kind="success">{notice}</Alert>}
        {!sessions && !error && <p className="text-sm text-muted">Loading sessions...</p>}
        {sessions && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {describeDevice(s.userAgent)}
                    {s.current && (
                      <span className="ml-2 rounded bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-success">
                        This device
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted">
                    Signed in {new Date(s.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    {" · "}last active {timeAgo(s.lastSeenAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => signOutOne(s)}
                  disabled={busy !== null}
                  className="rounded-md border border-border px-3 py-1 text-xs text-muted transition-colors hover:bg-card-hover hover:text-foreground disabled:opacity-60"
                >
                  {busy === s.id ? "Signing out..." : s.current ? "Sign out" : "Sign out device"}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={signOutOthers}
          disabled={busy !== null || others === 0}
          className="flex items-center gap-2 rounded-lg border border-error/40 px-4 py-2 text-sm font-medium text-error transition-colors hover:bg-error/10 disabled:opacity-50"
        >
          {busy === "others" && <Spinner />}
          Sign out of all other devices
        </button>
      </div>
    </section>
  );
}

export default function AccountActions({ email, name }: { email: string; name: string | null }) {
  const [reloadKey, setReloadKey] = useState(0);
  return (
    <>
      <ChangePasswordForm email={email} name={name} onChanged={() => setReloadKey((k) => k + 1)} />
      <Sessions reloadKey={reloadKey} />
    </>
  );
}
