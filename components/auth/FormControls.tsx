"use client";

import { useId, useState } from "react";
import { PASSWORD_MIN_LENGTH, passwordProblems, type PasswordContext } from "@/lib/auth/password-policy";

export const inputClass =
  "w-full rounded-lg border border-border bg-background px-4 py-2.5 text-sm text-foreground placeholder-muted outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60 aria-[invalid=true]:border-error";

export const primaryButtonClass =
  "flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60";

export function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden />;
}

export function Alert({ kind, children }: { kind: "error" | "success" | "info"; children: React.ReactNode }) {
  const styles = {
    error: "border-error/30 bg-error/10 text-error",
    success: "border-success/30 bg-success/10 text-success",
    info: "border-border bg-background text-muted",
  }[kind];
  return (
    <div className={`rounded-lg border px-4 py-3 text-sm ${styles}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {hint}
    </div>
  );
}

/** Password input with a show/hide toggle. */
export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        disabled={disabled}
        required
        maxLength={256}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`${inputClass} pr-16`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-muted hover:text-foreground"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}

/** Live feedback against the same rules the server enforces. */
export function PasswordRequirements({ password, context }: { password: string; context: PasswordContext }) {
  const id = useId();
  const problems = password ? passwordProblems(password, context) : [];
  const longEnough = Array.from(password.normalize("NFKC")).length >= PASSWORD_MIN_LENGTH;
  const others = problems.filter((p) => !p.startsWith("Use at least"));
  return (
    <ul id={id} className="space-y-1 text-xs" aria-live="polite">
      <li className={longEnough ? "text-success" : "text-muted"}>
        {longEnough ? "✓" : "•"} At least {PASSWORD_MIN_LENGTH} characters
      </li>
      {others.map((p) => (
        <li key={p} className="text-error">
          • {p}
        </li>
      ))}
      {!password && <li className="text-muted">• Not a common password, and not your name or email</li>}
    </ul>
  );
}
