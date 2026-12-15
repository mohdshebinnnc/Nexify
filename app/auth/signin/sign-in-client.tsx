"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useState } from "react";
import { Alert, Field, PasswordInput, Spinner, inputClass, primaryButtonClass } from "@/components/auth/FormControls";
import { signInErrorMessage } from "@/lib/auth/messages";

export default function SignInClient({
  callbackUrl,
  initialError,
  notice,
}: {
  callbackUrl: string;
  initialError: string | null;
  notice: string | null;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [pending, setPending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setPending(true);
    try {
      const result = await signIn("credentials", { email: email.trim(), password, redirect: false });
      if (!result || result.error) {
        setError(signInErrorMessage(result?.error ?? "CredentialsSignin", result?.code));
        setPassword("");
        setPending(false);
        return;
      }
      // Full navigation so the server renders with the new session cookie.
      window.location.assign(callbackUrl);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setPending(false);
    }
  };

  const signUpHref = `/auth/signup${callbackUrl !== "/" ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md items-center justify-center p-4">
      <div className="w-full space-y-6 rounded-xl border border-border bg-card p-6 sm:p-8">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground">Sign in to Nexify</h1>
          <p className="mt-2 text-sm text-muted">Pick up where you left off: your history, dashboard and shared links.</p>
        </div>

        {notice && <Alert kind="success">{notice}</Alert>}
        {error && <Alert kind="error">{error}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="email">
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoFocus
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={pending}
              className={inputClass}
              placeholder="you@example.com"
            />
          </Field>
          <Field label="Password" htmlFor="password">
            <PasswordInput
              id="password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              disabled={pending}
            />
          </Field>
          <button type="submit" disabled={pending} className={primaryButtonClass}>
            {pending && <Spinner />}
            {pending ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="text-center text-sm text-muted">
          New to Nexify?{" "}
          <Link href={signUpHref} className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </p>

        <div className="border-t border-border pt-4 text-center">
          <Link href="/" className="text-sm font-medium text-foreground hover:text-primary">
            Continue as a guest →
          </Link>
          <p className="mt-1 text-xs text-muted">
            Guests can analyze and run code. Sign in to save history and share analyses.
          </p>
        </div>
      </div>
    </div>
  );
}
