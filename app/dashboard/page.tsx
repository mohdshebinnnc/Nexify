"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { readErrorMessage, redirectToSignIn } from "@/lib/client-fetch";
import { languageLabel } from "@/lib/languages";
import { MODE_LABELS } from "@/lib/modes";

interface DashboardStats {
  totalAnalyses: number;
  totalShared: number;
  byMode: { mode: string; count: number }[];
  byLanguage: { language: string; count: number }[];
  recentActivity: {
    id: number;
    mode: string;
    language: string;
    createdAt: string;
  }[];
}

const MODE_COLORS: Record<string, string> = {
  explain: "bg-blue-500",
  debug: "bg-red-500",
  improve: "bg-green-500",
  complexity: "bg-yellow-500",
  interview: "bg-purple-500",
  convert: "bg-cyan-500",
  testgen: "bg-orange-500",
  document: "bg-pink-500",
  refactor: "bg-indigo-500",
};

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function DashboardPage() {
  // The proxy only lets signed-in users reach this page; the API re-checks.
  const { data: session } = useSession();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/dashboard")
      .then(async (r) => {
        if (r.status === 401) return redirectToSignIn();
        if (r.ok) setStats(await r.json());
        else setError(await readErrorMessage(r));
      })
      .catch(() => setError("Could not reach the server. Please try again."))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        <div className="flex items-center gap-3 text-muted">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
          Loading dashboard...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center p-4">
        <div className="rounded-xl border border-error/30 bg-error/10 px-6 py-4 text-sm text-error" role="alert">
          {error}
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center">
        <div className="text-center text-muted">
          <p className="text-lg font-medium">No data available</p>
          <p className="mt-1 text-sm">Start analyzing code to see your stats!</p>
          <Link href="/" className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm text-white hover:bg-primary-hover">
            Go to Editor
          </Link>
        </div>
      </div>
    );
  }

  const maxModeCount = Math.max(...stats.byMode.map((m) => m.count), 1);
  const maxLangCount = Math.max(...stats.byLanguage.map((l) => l.count), 1);

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="mt-1 text-sm text-muted">
          Welcome back, {session?.user?.name || session?.user?.email || "there"}
        </p>
      </div>

      {/* Stat Cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Total Analyses</p>
          <p className="mt-1 text-3xl font-bold text-foreground">{stats.totalAnalyses}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Modes Used</p>
          <p className="mt-1 text-3xl font-bold text-foreground">{stats.byMode.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Languages</p>
          <p className="mt-1 text-3xl font-bold text-foreground">{stats.byLanguage.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Shared Snippets</p>
          <p className="mt-1 text-3xl font-bold text-foreground">{stats.totalShared}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Analysis by Mode */}
        <div className="rounded-xl border border-border bg-card p-5">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Analyses by Mode</h2>
          {stats.byMode.length === 0 ? (
            <p className="text-sm text-muted">No data yet</p>
          ) : (
            <div className="space-y-3">
              {stats.byMode.map(({ mode, count }) => (
                <div key={mode} className="flex items-center gap-3">
                  <span className="w-20 text-xs font-medium text-muted">
                    {MODE_LABELS[mode] || mode}
                  </span>
                  <div className="flex-1">
                    <div className="h-6 overflow-hidden rounded-full bg-background">
                      <div
                        className={`h-full rounded-full ${MODE_COLORS[mode] || "bg-primary"} flex items-center justify-end pr-2 text-[10px] font-bold text-white transition-all`}
                        style={{ width: `${Math.max((count / maxModeCount) * 100, 8)}%` }}
                      >
                        {count}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Analysis by Language */}
        <div className="rounded-xl border border-border bg-card p-5">
          <h2 className="mb-4 text-sm font-semibold text-foreground">Analyses by Language</h2>
          {stats.byLanguage.length === 0 ? (
            <p className="text-sm text-muted">No data yet</p>
          ) : (
            <div className="space-y-3">
              {stats.byLanguage.map(({ language, count }) => (
                <div key={language} className="flex items-center gap-3">
                  <span className="w-20 text-xs font-medium text-muted">
                    {languageLabel(language)}
                  </span>
                  <div className="flex-1">
                    <div className="h-6 overflow-hidden rounded-full bg-background">
                      <div
                        className="h-full rounded-full bg-primary flex items-center justify-end pr-2 text-[10px] font-bold text-white transition-all"
                        style={{ width: `${Math.max((count / maxLangCount) * 100, 8)}%` }}
                      >
                        {count}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="rounded-xl border border-border bg-card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Recent Activity</h2>
            <Link href="/history" className="text-xs text-primary hover:underline">
              View all history →
            </Link>
          </div>
          {stats.recentActivity.length === 0 ? (
            <p className="text-sm text-muted">No recent activity</p>
          ) : (
            <div className="divide-y divide-border">
              {stats.recentActivity.map((item) => (
                <div key={item.id} className="flex items-center gap-3 py-3">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold text-white ${MODE_COLORS[item.mode] || "bg-primary"}`}
                  >
                    {(MODE_LABELS[item.mode] || item.mode).charAt(0)}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">
                      {MODE_LABELS[item.mode] || item.mode}
                    </p>
                    <p className="text-xs text-muted">{languageLabel(item.language)}</p>
                  </div>
                  <span className="text-xs text-muted">{timeAgo(item.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
