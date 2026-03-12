"use client";

import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface AIResponseProps {
  response: string;
  isLoading: boolean;
  mode: string;
  code?: string;
  language?: string;
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      onClick={handleCopy}
      className="rounded-md border border-border px-2 py-1 text-xs text-muted transition-colors hover:bg-card-hover hover:text-foreground"
    >
      {copied ? "Copied!" : label}
    </button>
  );
}

function ShareButton({ mode, language, code, result }: { mode: string; language: string; code: string; result: string }) {
  const [status, setStatus] = useState<"idle" | "sharing" | "done">("idle");
  const [shareUrl, setShareUrl] = useState("");

  const handleShare = async () => {
    setStatus("sharing");
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, language, code, result }),
      });
      const data = await res.json();
      if (res.ok) {
        const url = `${window.location.origin}${data.url}`;
        setShareUrl(url);
        await navigator.clipboard.writeText(url);
        setStatus("done");
        setTimeout(() => setStatus("idle"), 3000);
      } else {
        setStatus("idle");
      }
    } catch {
      setStatus("idle");
    }
  };

  return (
    <button
      onClick={handleShare}
      disabled={status === "sharing"}
      className="rounded-md border border-border px-2 py-1 text-xs text-muted transition-colors hover:bg-card-hover hover:text-foreground disabled:opacity-50"
      title={shareUrl || "Share this analysis"}
    >
      {status === "sharing" ? "Sharing..." : status === "done" ? "Link copied!" : "Share"}
    </button>
  );
}

export default function AIResponse({
  response,
  isLoading,
  mode,
  code = "",
  language = "",
}: AIResponseProps) {
  const [followUps, setFollowUps] = useState<{ role: "user" | "model"; text: string }[]>([]);
  const [followUpInput, setFollowUpInput] = useState("");
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Reset follow-ups when main response changes
  useEffect(() => {
    setFollowUps([]);
    setFollowUpInput("");
  }, [response]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [followUps, isFollowUpLoading]);

  const handleFollowUp = async () => {
    const question = followUpInput.trim();
    if (!question || isFollowUpLoading) return;

    setFollowUpInput("");
    setFollowUps((prev) => [...prev, { role: "user", text: question }]);
    setIsFollowUpLoading(true);

    // Build Gemini chat history from initial response + follow-ups
    const history = [
      { role: "user" as const, parts: [{ text: `Analyze this ${language} code:\n\`\`\`${language}\n${code}\n\`\`\`` }] },
      { role: "model" as const, parts: [{ text: response }] },
      ...followUps.map((f) => ({
        role: f.role as "user" | "model",
        parts: [{ text: f.text }],
      })),
    ];

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history, message: question }),
      });

      if (!res.ok) {
        const data = await res.json();
        setFollowUps((prev) => [...prev, { role: "model", text: `**Error:** ${data.error}` }]);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) return;

      const decoder = new TextDecoder();
      let accumulated = "";
      // Add a placeholder for streaming
      setFollowUps((prev) => [...prev, { role: "model", text: "" }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setFollowUps((prev) => {
          const updated = [...prev];
          updated[updated.length - 1] = { role: "model", text: accumulated };
          return updated;
        });
      }
    } catch {
      setFollowUps((prev) => [...prev, { role: "model", text: "**Error:** Failed to get response." }]);
    } finally {
      setIsFollowUpLoading(false);
    }
  };
  if (isLoading && !response) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-border bg-card p-6">
        <div className="mb-4 flex gap-1">
          <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:0ms]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:150ms]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:300ms]" />
        </div>
        <p className="text-sm text-muted">Analyzing your code...</p>
      </div>
    );
  }

  if (!response) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-border bg-card p-6 text-center">
        <div className="mb-3 text-4xl text-muted">
          {mode === "explain" && "?"}
          {mode === "debug" && "!"}
          {mode === "improve" && "+"}
          {mode === "complexity" && "O"}
          {mode === "interview" && "Q"}
          {mode === "convert" && "\u21c4"}
          {mode === "testgen" && "\u2714"}
          {mode === "document" && "\u2709"}
          {mode === "refactor" && "\u2692"}
        </div>
        <p className="text-sm text-muted">
          {mode === "explain" && "Paste code and click Run Analysis to get a detailed explanation."}
          {mode === "debug" && "Paste code and click Run Analysis to detect bugs and get fixes."}
          {mode === "improve" && "Paste code and click Run Analysis to get improvement suggestions."}
          {mode === "complexity" && "Paste code and click Run Analysis to get time & space complexity."}
          {mode === "interview" && "Paste code and click Run Analysis to get interview questions."}
          {mode === "convert" && "Paste code and click Run Analysis to convert it to other languages."}
          {mode === "testgen" && "Paste code and click Run Analysis to generate unit tests."}
          {mode === "document" && "Paste code and click Run Analysis to auto-generate documentation."}
          {mode === "refactor" && "Paste code and click Run Analysis to get refactoring suggestions."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-4 py-2">
        <span className="text-sm font-medium text-muted">AI Response</span>
        <div className="flex items-center gap-2">
          <ShareButton mode={mode} language={language} code={code} result={response} />
          <CopyButton text={response} label="Copy All" />
        </div>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-auto p-6">
        {/* Main AI Response */}
        <div className="prose prose-invert max-w-none text-sm leading-relaxed">
          <MarkdownContent content={response} />
        </div>

        {/* Follow-up Messages */}
        {followUps.length > 0 && (
          <div className="mt-6 space-y-4 border-t border-border pt-4">
            {followUps.map((msg, i) => (
              <div key={i} className={msg.role === "user" ? "flex justify-end" : ""}>
                {msg.role === "user" ? (
                  <div className="max-w-[80%] rounded-xl rounded-br-sm bg-primary/15 px-4 py-2 text-sm text-foreground">
                    {msg.text}
                  </div>
                ) : (
                  <div className="prose prose-invert max-w-none text-sm leading-relaxed">
                    <MarkdownContent content={msg.text} />
                  </div>
                )}
              </div>
            ))}
            {isFollowUpLoading && followUps[followUps.length - 1]?.role === "user" && (
              <div className="flex gap-1 py-2">
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:0ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:150ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-primary [animation-delay:300ms]" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Follow-up Input */}
      <div className="border-t border-border px-4 py-3">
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
            placeholder="Ask a follow-up question..."
            disabled={isFollowUpLoading}
            className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isFollowUpLoading || !followUpInput.trim()}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}

function MarkdownContent({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code({ className, children, ...props }) {
          const match = /language-(\w+)/.exec(className || "");
          const isInline = !match;
          const codeText = String(children).replace(/\n$/, "");
          return isInline ? (
            <code
              className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-accent"
              {...props}
            >
              {children}
            </code>
          ) : (
            <div className="group relative">
              <div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100">
                <CopyButton text={codeText} />
              </div>
              <pre className="overflow-auto rounded-lg bg-background p-4">
                <code className="font-mono text-xs text-foreground" {...props}>
                  {children}
                </code>
              </pre>
            </div>
          );
        },
        pre({ children }) {
          return <>{children}</>;
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
