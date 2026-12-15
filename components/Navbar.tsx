"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { useTheme } from "@/components/ThemeProvider";
import { can } from "@/lib/auth/roles";

function initials(name: string | null | undefined, email: string | null | undefined) {
  const source = name?.trim() || email?.split("@")[0] || "?";
  const parts = source.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function UserMenu() {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click and Escape (menu items close it themselves).
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!session?.user) return null;
  const { name, email, role } = session.user;

  const handleSignOut = async () => {
    setSigningOut(true);
    await signOut({ redirectTo: "/" }).catch(() => setSigningOut(false));
  };

  const close = () => setOpen(false);
  const itemClass = "block w-full px-4 py-2 text-left text-sm text-foreground hover:bg-card-hover";

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-lg border border-border py-1 pl-1 pr-2 transition-colors hover:bg-card"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-semibold text-white" aria-hidden>
          {initials(name, email)}
        </span>
        <span className="hidden max-w-[9rem] truncate text-xs text-foreground md:inline">{name || email}</span>
        <span className="sr-only">Account menu</span>
        <svg className="h-3 w-3 text-muted" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </button>

      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-card py-1 shadow-xl">
          <div className="border-b border-border px-4 py-3">
            <p className="truncate text-sm font-medium text-foreground">{name || "Signed in"}</p>
            <p className="truncate text-xs text-muted">{email}</p>
            {role === "ADMIN" && (
              <span className="mt-1.5 inline-block rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                Admin
              </span>
            )}
          </div>
          <Link role="menuitem" href="/dashboard" className={itemClass} onClick={close}>Dashboard</Link>
          <Link role="menuitem" href="/history" className={itemClass} onClick={close}>History</Link>
          <Link role="menuitem" href="/account" className={itemClass} onClick={close}>Account settings</Link>
          {can(role, "admin:users:read") && (
            <Link role="menuitem" href="/admin" className={itemClass} onClick={close}>Manage users</Link>
          )}
          <button
            role="menuitem"
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className={`${itemClass} border-t border-border text-error disabled:opacity-60`}
          >
            {signingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { data: session, status } = useSession();
  const signedIn = Boolean(session?.user);

  return (
    <nav className="fixed top-0 z-50 flex h-16 w-full items-center border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <Image src="/logo.svg" alt="Nexify logo" width={32} height={32} className="rounded-lg" />
          <span className="hidden text-lg font-semibold text-foreground min-[420px]:inline">Nexify</span>
        </Link>
        <div className="flex items-center gap-2 text-sm text-muted sm:gap-4">
          <Link href="/" className="transition-colors hover:text-foreground">
            Editor
          </Link>
          <Link href="/history" className="transition-colors hover:text-foreground">
            History
          </Link>
          {signedIn && (
            <Link href="/dashboard" className="hidden transition-colors hover:text-foreground sm:inline">
              Dashboard
            </Link>
          )}
          <button
            onClick={toggleTheme}
            className="rounded-lg border border-border p-2 transition-colors hover:bg-card"
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            ) : (
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
          </button>
          {signedIn ? (
            <UserMenu />
          ) : status === "loading" ? (
            <span className="h-8 w-16 animate-pulse rounded-lg bg-card" aria-hidden />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/auth/signin"
                className="whitespace-nowrap rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-card"
              >
                Sign in
              </Link>
              <Link
                href="/auth/signup"
                className="hidden whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary-hover sm:inline-block"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
