"use client";

import Link from "next/link";

export default function Navbar() {
  return (
    <nav className="fixed top-0 z-50 flex h-16 w-full items-center border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-bold text-white">
            N
          </div>
          <span className="text-lg font-semibold text-foreground">Nexify</span>
        </Link>
        <div className="flex items-center gap-6 text-sm text-muted">
          <Link
            href="/"
            className="transition-colors hover:text-foreground"
          >
            Editor
          </Link>
          <Link
            href="/history"
            className="transition-colors hover:text-foreground"
          >
            History
          </Link>
          <span className="hidden sm:inline">AI Coding Tutor</span>
        </div>
      </div>
    </nav>
  );
}
