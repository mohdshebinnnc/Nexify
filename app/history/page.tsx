"use client";

import { useEffect, useState } from "react";
import Markdown from "@/components/Markdown";
import { readErrorMessage, redirectToSignIn } from "@/lib/client-fetch";
import { languageLabel } from "@/lib/languages";
import { MODE_LABELS } from "@/lib/modes";

interface HistoryItem {
  id: number;
  mode: string;
  language: string;
  code: string;
  result: string;
  createdAt: string;
}

export default function HistoryPage() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const fetchHistory = async () => {
    try {
      const res = await fetch("/api/history");
      if (res.status === 401) return redirectToSignIn();
      if (res.ok) {
        const data = await res.json();
        setHistory(data.history);
      } else {
        setError(await readErrorMessage(res));
      }
    } catch {
      setError("Failed to connect to server");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const handleDelete = async (id: number) => {
    if (!window.confirm("Delete this analysis from your history?")) return;
    setDeleteError("");
    try {
      const res = await fetch("/api/history", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.status === 401) return redirectToSignIn();
      if (res.ok) {
        setHistory((prev) => prev.filter((item) => item.id !== id));
        if (expandedId === id) setExpandedId(null);
      } else {
        setDeleteError(await readErrorMessage(res));
      }
    } catch {
      setDeleteError("Could not reach the server. Please try again.");
    }
  };

  const handleExport = (item: HistoryItem) => {
    const md = `# ${MODE_LABELS[item.mode] || item.mode} Analysis — ${item.language}\n\n**Date:** ${new Date(item.createdAt).toLocaleString()}\n\n## Code\n\n\`\`\`${item.language}\n${item.code}\n\`\`\`\n\n## Result\n\n${item.result}\n`;
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexify-${item.mode}-${item.language}-${item.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-5xl items-center justify-center">
        <div className="flex items-center gap-3 text-muted">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
          Loading history...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-5xl items-center justify-center">
        <div className="rounded-xl border border-error/30 bg-error/10 px-6 py-4 text-error">
          {error}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">Analysis History</h1>
        <span className="text-sm text-muted">{history.length} entries</span>
      </div>
      <p className="-mt-4 mb-6 text-xs text-muted">Your 20 most recent analyses. Analyses are saved automatically while you are signed in.</p>
      {deleteError && (
        <p className="mb-4 rounded-lg border border-error/30 bg-error/10 px-4 py-2 text-sm text-error" role="alert">{deleteError}</p>
      )}

      {history.length === 0 ? (
        <div className="flex h-64 items-center justify-center rounded-xl border border-border bg-card">
          <p className="text-muted">
            No history yet. Run an analysis to see it here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((item) => (
            <div
              key={item.id}
              className="overflow-hidden rounded-xl border border-border bg-card transition-colors hover:bg-card-hover"
            >
              {/* Header */}
              <button
                onClick={() =>
                  setExpandedId(expandedId === item.id ? null : item.id)
                }
                aria-expanded={expandedId === item.id}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left sm:flex-nowrap sm:px-5 sm:py-4"
              >
                <span
                  className={`rounded-md px-2.5 py-0.5 text-xs font-medium ${
                    item.mode === "explain"
                      ? "bg-primary/15 text-primary"
                      : item.mode === "debug"
                        ? "bg-error/15 text-error"
                        : item.mode === "complexity"
                          ? "bg-accent/15 text-accent"
                          : "bg-success/15 text-success"
                  }`}
                >
                  {MODE_LABELS[item.mode] || item.mode}
                </span>
                <span className="rounded-md bg-border/50 px-2 py-0.5 text-xs text-muted">
                  {languageLabel(item.language)}
                </span>
                <span className="order-last w-full truncate font-mono text-sm text-foreground/70 sm:order-none sm:w-auto sm:flex-1">
                  {item.code.split("\n")[0].slice(0, 60)}
                </span>
                <span className="text-xs text-muted">
                  {new Date(item.createdAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
                <svg
                  className={`h-4 w-4 text-muted transition-transform ${
                    expandedId === item.id ? "rotate-180" : ""
                  }`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {/* Expanded content */}
              {expandedId === item.id && (
                <div className="border-t border-border px-5 py-4">
                  <div className="mb-4">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                      Code
                    </h3>
                    <pre className="overflow-x-auto rounded-lg bg-background p-4 font-mono text-sm text-foreground">
                      {item.code}
                    </pre>
                  </div>
                  <div className="mb-4">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
                      Result
                    </h3>
                    <div className="rounded-lg bg-background p-4">
                      <Markdown content={item.result} />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => handleExport(item)}
                      className="rounded-lg border border-border px-4 py-1.5 text-xs text-muted transition-colors hover:bg-card-hover hover:text-foreground"
                    >
                      Export .md
                    </button>
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="rounded-lg border border-error/30 px-4 py-1.5 text-xs text-error transition-colors hover:bg-error/10"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
