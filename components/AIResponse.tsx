"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface AIResponseProps {
  response: string;
  isLoading: boolean;
  mode: string;
}

export default function AIResponse({
  response,
  isLoading,
  mode,
}: AIResponseProps) {
  if (isLoading) {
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
        </div>
        <p className="text-sm text-muted">
          {mode === "explain" && "Paste code and click Run Analysis to get a detailed explanation."}
          {mode === "debug" && "Paste code and click Run Analysis to detect bugs and get fixes."}
          {mode === "improve" && "Paste code and click Run Analysis to get improvement suggestions."}
          {mode === "complexity" && "Paste code and click Run Analysis to get time & space complexity."}
          {mode === "interview" && "Paste code and click Run Analysis to get interview questions."}
        </p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto rounded-xl border border-border bg-card p-6">
      <div className="prose prose-invert max-w-none text-sm leading-relaxed">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            code({ className, children, ...props }) {
              const match = /language-(\w+)/.exec(className || "");
              const isInline = !match;
              return isInline ? (
                <code
                  className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-accent"
                  {...props}
                >
                  {children}
                </code>
              ) : (
                <pre className="overflow-auto rounded-lg bg-background p-4">
                  <code className="font-mono text-xs text-foreground" {...props}>
                    {children}
                  </code>
                </pre>
              );
            },
            pre({ children }) {
              return <>{children}</>;
            },
          }}
        >
          {response}
        </ReactMarkdown>
      </div>
    </div>
  );
}
