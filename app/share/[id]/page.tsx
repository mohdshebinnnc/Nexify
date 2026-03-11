"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Snippet {
  id: string;
  mode: string;
  language: string;
  code: string;
  result: string;
  created_at: string;
}

const MODE_LABELS: Record<string, string> = {
  explain: "Explain",
  debug: "Debug",
  improve: "Improve",
  complexity: "Complexity",
  interview: "Interview",
  convert: "Convert",
  testgen: "Tests",
  document: "Document",
  refactor: "Refactor",
};

export default function SharePage() {
  const params = useParams();
  const id = params.id as string;
  const [snippet, setSnippet] = useState<Snippet | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function fetchSnippet() {
      try {
        const res = await fetch(`/api/share?id=${encodeURIComponent(id)}`);
        const data = await res.json();
        if (res.ok) {
          setSnippet(data.snippet);
        } else {
          setError(data.error || "Snippet not found");
        }
      } catch {
        setError("Failed to load snippet");
      } finally {
        setLoading(false);
      }
    }
    fetchSnippet();
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-5xl items-center justify-center">
        <div className="flex items-center gap-3 text-muted">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-muted border-t-primary" />
          Loading snippet...
        </div>
      </div>
    );
  }

  if (error || !snippet) {
    return (
      <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-5xl items-center justify-center">
        <div className="rounded-xl border border-error/30 bg-error/10 px-6 py-4 text-center text-error">
          <p className="text-lg font-semibold">Snippet not found</p>
          <p className="mt-1 text-sm opacity-80">
            {error || "This shared link may have expired or doesn't exist."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="mb-6 flex items-center gap-3">
        <span
          className={`rounded-md px-2.5 py-0.5 text-xs font-medium ${
            snippet.mode === "explain"
              ? "bg-primary/15 text-primary"
              : snippet.mode === "debug"
                ? "bg-error/15 text-error"
                : snippet.mode === "complexity"
                  ? "bg-accent/15 text-accent"
                  : "bg-success/15 text-success"
          }`}
        >
          {MODE_LABELS[snippet.mode] || snippet.mode}
        </span>
        <span className="rounded-md bg-border/50 px-2 py-0.5 text-xs text-muted">
          {snippet.language}
        </span>
        <span className="text-xs text-muted">
          Shared on{" "}
          {new Date(snippet.created_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </span>
      </div>

      <div className="space-y-6">
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
            Code
          </h2>
          <pre className="overflow-x-auto rounded-xl border border-border bg-card p-4 font-mono text-sm text-foreground">
            {snippet.code}
          </pre>
        </div>

        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
            AI Analysis
          </h2>
          <div className="prose prose-invert max-w-none rounded-xl border border-border bg-card p-6 text-sm">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {snippet.result}
            </ReactMarkdown>
          </div>
        </div>
      </div>
    </div>
  );
}
