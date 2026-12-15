"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import Markdown, { CopyButton } from "@/components/Markdown";
import { isAbortError, readErrorMessage, readTextStream } from "@/lib/client-fetch";
import { ANALYSIS_MODES, type AnalysisMode } from "@/lib/modes";

interface AIResponseProps {
  response: string;
  isLoading: boolean;
  error: string | null;
  mode: AnalysisMode;
  code: string;
  language: string;
  model: string | null;
}

interface FollowUp {
  role: "user" | "assistant";
  content: string;
  error?: boolean;
}

function ShareButton({ mode, language, code, result }: { mode: string; language: string; code: string; result: string }) {
  const { status: sessionStatus } = useSession();
  const [status, setStatus] = useState<"idle" | "sharing" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  // Share links are stored permanently, so creating one needs an account.
  if (sessionStatus === "unauthenticated") {
    return (
      <Link
        href="/auth/signin"
        className="rounded-md border border-border px-2 py-1 text-xs text-muted transition-colors hover:bg-card-hover hover:text-foreground"
        title="Sharing needs a free account"
      >
        Sign in to share
      </Link>
    );
  }

  const handleShare = async () => {
    setStatus("sharing");
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, language, code, result }),
      });
      if (!res.ok) {
        setMessage(
          res.status === 401 ? "Your session has expired. Sign in again to share." : await readErrorMessage(res)
        );
        setStatus("error");
      } else {
        const data = await res.json();
        const url = `${window.location.origin}${data.url}`;
        setMessage(url);
        await navigator.clipboard.writeText(url).catch(() => {});
        setStatus("done");
      }
    } catch {
      setMessage("Could not reach the server.");
      setStatus("error");
    }
    setTimeout(() => setStatus("idle"), 3000);
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      disabled={status === "sharing"}
      className="rounded-md border border-border px-2 py-1 text-xs text-muted transition-colors hover:bg-card-hover hover:text-foreground disabled:opacity-50"
      title={message || "Create a public link to this analysis"}
    >
      {status === "sharing" ? "Sharing..." : status === "done" ? "Link copied!" : status === "error" ? "Share failed" : "Share"}
    </button>
  );
}

function LoadingDots() {
  return (
    <div className="flex gap-1 py-2" aria-hidden>
      <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:0ms]" />
      <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:150ms]" />
      <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:300ms]" />
    </div>
  );
}

export default function AIResponse({ response, isLoading, error, mode, code, language, model }: AIResponseProps) {
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [followUpInput, setFollowUpInput] = useState("");
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [prevResponse, setPrevResponse] = useState(response);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followUpAbort = useRef<AbortController | null>(null);

  // A new analysis starts a new conversation (state reset during render, per React docs).
  if (response !== prevResponse) {
    setPrevResponse(response);
    if (!response) {
      setFollowUps([]);
      setFollowUpInput("");
    }
  }

  useEffect(() => {
    if (!response) followUpAbort.current?.abort();
  }, [response]);

  useEffect(() => () => followUpAbort.current?.abort(), []);

  useEffect(() => {
    if (scrollRef.current && followUps.length > 0) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [followUps, isFollowUpLoading]);

  const handleFollowUp = async () => {
    const question = followUpInput.trim();
    if (!question || isFollowUpLoading || isLoading) return;

    const history = followUps.filter((f) => !f.error);
    const messages = [
      { role: "assistant" as const, content: response },
      ...history.map(({ role, content }) => ({ role, content })),
      { role: "user" as const, content: question },
    ];

    setFollowUpInput("");
    setFollowUps((prev) => [...prev, { role: "user", content: question }]);
    setIsFollowUpLoading(true);
    const controller = new AbortController();
    followUpAbort.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language, mode, messages }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const message = await readErrorMessage(res);
        setFollowUps((prev) => [...prev, { role: "assistant", content: `**Error:** ${message}`, error: true }]);
        return;
      }
      setFollowUps((prev) => [...prev, { role: "assistant", content: "" }]);
      await readTextStream(res, (text) =>
        setFollowUps((prev) => {
          const updated = [...prev];
          updated[updated.length - 1] = { role: "assistant", content: text };
          return updated;
        })
      );
    } catch (err) {
      if (isAbortError(err)) return;
      setFollowUps((prev) => [
        ...prev,
        { role: "assistant", content: "**Error:** Could not reach the server. Check your connection and try again.", error: true },
      ]);
    } finally {
      setIsFollowUpLoading(false);
    }
  };

  const modeInfo = ANALYSIS_MODES.find((m) => m.key === mode);

  if (error && !response) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-error/30 bg-card p-6 text-center">
        <span className="text-3xl" aria-hidden>⚠️</span>
        <p className="max-w-md text-sm text-error" role="alert">{error}</p>
      </div>
    );
  }

  if (isLoading && !response) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-border bg-card p-6" role="status">
        <LoadingDots />
        <p className="text-sm text-muted">The AI tutor is analyzing your code...</p>
        <p className="mt-1 text-xs text-muted/70">Reasoning models may think for a few seconds before answering.</p>
      </div>
    );
  }

  if (!response) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-border bg-card p-6 text-center">
        <p className="text-base font-semibold text-foreground">{modeInfo?.label}</p>
        <p className="mt-1 max-w-sm text-sm text-muted">{modeInfo?.description}.</p>
        <p className="mt-4 text-xs text-muted/80">Click <strong>Run Analysis</strong> to start.</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="rounded-md bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">AI-generated</span>
          <span className="truncate text-xs text-muted" title="AI output is a prediction. Use the Compiler tab to see real program output.">
            {model ? `${model} · ` : ""}not executed. May contain mistakes.
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!isLoading && <ShareButton mode={mode} language={language} code={code} result={response} />}
          <CopyButton text={response} label="Copy All" />
        </div>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-auto p-4 sm:p-6" aria-live="polite" aria-busy={isLoading}>
        <Markdown content={response} />
        {isLoading && <LoadingDots />}

        {followUps.length > 0 && (
          <div className="mt-6 space-y-4 border-t border-border pt-4">
            {followUps.map((msg, i) =>
              msg.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-xl rounded-br-sm bg-primary/15 px-4 py-2 text-sm text-foreground">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={i} className={msg.error ? "text-error" : ""}>
                  <Markdown content={msg.content} />
                </div>
              )
            )}
            {isFollowUpLoading && followUps[followUps.length - 1]?.role === "user" && <LoadingDots />}
          </div>
        )}
      </div>

      <div className="border-t border-border px-3 py-3 sm:px-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleFollowUp();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={followUpInput}
            onChange={(e) => setFollowUpInput(e.target.value)}
            placeholder={isLoading ? "Wait for the analysis to finish..." : "Ask a follow-up question..."}
            disabled={isFollowUpLoading || isLoading}
            maxLength={5000}
            aria-label="Follow-up question"
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isFollowUpLoading || isLoading || !followUpInput.trim()}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
