"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useState } from "react";
import {
  Alert,
  Field,
  PasswordInput,
  PasswordRequirements,
  Spinner,
  inputClass,
  primaryButtonClass,
} from "@/components/auth/FormControls";
import { passwordProblems } from "@/lib/auth/password-policy";
import { NAME_MAX_LENGTH, parseEmail } from "@/lib/auth/validation";
import { readErrorMessage } from "@/lib/client-fetch";

export default function SignUpClient({ callbackUrl }: { callbackUrl: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<React.ReactNode>(null);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const signInHref = `/auth/signin${callbackUrl !== "/" ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`;
  const emailValid = parseEmail(email) !== null;
  const mismatch = confirm.length > 0 && confirm !== password;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);

    // Same rules as the server, checked first for instant feedback.
    if (!emailValid) return setError("Enter a valid email address.");
    const problems = passwordProblems(password, { email, name });
    if (problems.length) return setError(problems[0]);
    if (password !== confirm) return setError("The passwords don't match.");

    setPending(true);
    try {
      const res = await fetch("/api/account/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || undefined, email: email.trim(), password }),
      });
      if (!res.ok) {
        const message = await readErrorMessage(res);
        setError(
          res.status === 409 ? (
            <>
              {message}{" "}
              <Link href={signInHref} className="font-medium underline">
                Go to sign in
              </Link>
            </>
          ) : (
            message
          )
        );
        setPending(false);
        return;
      }

      const result = await signIn("credentials", { email: email.trim(), password, redirect: false });
      if (!result || result.error) {
        // The account exists; only the automatic sign-in failed.
        setError(
          <>
            Your account was created, but we couldn&apos;t sign you in automatically.{" "}
            <Link href={signInHref} className="font-medium underline">
              Sign in
            </Link>
          </>
        );
        setPending(false);
        return;
      }
      window.location.assign(callbackUrl);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setPending(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md items-center justify-center p-4">
      <div className="w-full space-y-6 rounded-xl border border-border bg-card p-6 sm:p-8">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground">Create your account</h1>
          <p className="mt-2 text-sm text-muted">Save your analysis history, see your dashboard and share results.</p>
        </div>

        {error && <Alert kind="error">{error}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Field label="Name (optional)" htmlFor="name">
            <input
              id="name"
              type="text"
              autoComplete="name"
              maxLength={NAME_MAX_LENGTH}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={pending}
              className={inputClass}
              placeholder="Ada Lovelace"
            />
          </Field>
          <Field
            label="Email"
            htmlFor="email"
            hint={submitted && !emailValid ? <p className="text-xs text-error">Enter a valid email address.</p> : null}
          >
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={pending}
              aria-invalid={(submitted && !emailValid) || undefined}
              className={inputClass}
              placeholder="you@example.com"
            />
          </Field>
          <Field
            label="Password"
            htmlFor="password"
            hint={<PasswordRequirements password={password} context={{ email, name }} />}
          >
            <PasswordInput
              id="password"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              disabled={pending}
              invalid={submitted && passwordProblems(password, { email, name }).length > 0}
            />
          </Field>
          <Field
            label="Confirm password"
            htmlFor="confirm"
            hint={mismatch ? <p className="text-xs text-error">The passwords don&apos;t match.</p> : null}
          >
            <PasswordInput
              id="confirm"
              value={confirm}
              onChange={setConfirm}
              autoComplete="new-password"
              disabled={pending}
              invalid={mismatch}
            />
          </Field>
          <button type="submit" disabled={pending} className={primaryButtonClass}>
            {pending && <Spinner />}
            {pending ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="text-center text-sm text-muted">
          Already have an account?{" "}
          <Link href={signInHref} className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </p>
        <p className="text-center text-xs text-muted">
          Or{" "}
          <Link href="/" className="underline hover:text-foreground">
            continue as a guest
          </Link>{" "}
          without saving anything.
        </p>
      </div>
    </div>
  );
}
