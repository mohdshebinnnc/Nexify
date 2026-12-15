"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // Clipboard API is unavailable on insecure origins or when permission is denied.
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="rounded-md border border-border bg-card px-2 py-1 text-xs text-muted transition-colors hover:bg-card-hover hover:text-foreground"
    >
      {state === "copied" ? "Copied!" : state === "failed" ? "Copy failed" : label}
    </button>
  );
}

/**
 * Renders AI Markdown (GFM). react-markdown does not render raw HTML, so model
 * output cannot inject markup or scripts.
 */
export default function Markdown({ content }: { content: string }) {
  return (
    <div className="prose prose-sm max-w-none leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const text = String(children);
            // Fenced blocks either carry a language class or span multiple lines.
            const isBlock = /language-/.test(className || "") || text.includes("\n");
            if (!isBlock) {
              return (
                <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-accent" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <div className="not-prose group relative my-3">
                <div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <CopyButton text={text.replace(/\n$/, "")} />
                </div>
                <pre className="overflow-auto rounded-lg border border-border bg-background p-4">
                  <code className={`font-mono text-xs leading-relaxed text-foreground ${className ?? ""}`} {...props}>
                    {children}
                  </code>
                </pre>
              </div>
            );
          },
          pre({ children }) {
            return <>{children}</>;
          },
          a({ children, href }) {
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
