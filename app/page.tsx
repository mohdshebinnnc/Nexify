"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import AIResponse from "@/components/AIResponse";

const CodeEditor = dynamic(() => import("@/components/CodeEditor"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center rounded-xl border border-border bg-card">
      <p className="text-sm text-muted">Loading editor...</p>
    </div>
  ),
});

type Mode = "explain" | "debug" | "complexity" | "interview";

const MODES: { key: Mode; label: string; description: string }[] = [
  { key: "explain", label: "Explain", description: "Step-by-step explanation" },
  { key: "debug", label: "Debug", description: "Find and fix bugs" },
  { key: "complexity", label: "Complexity", description: "Time & space analysis" },
  { key: "interview", label: "Interview", description: "Interview questions" },
];

const DEFAULT_CODE = `// Paste your code here or start typing
function fibonacci(n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

console.log(fibonacci(10));
`;

export default function Home() {
  const [code, setCode] = useState(DEFAULT_CODE);
  const [language, setLanguage] = useState("javascript");
  const [mode, setMode] = useState<Mode>("explain");
  const [response, setResponse] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleAnalyze = async () => {
    if (!code.trim()) return;

    setIsLoading(true);
    setResponse("");

    try {
      const res = await fetch(`/api/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });

      const data = await res.json();

      if (!res.ok) {
        setResponse(`**Error:** ${data.error || "Something went wrong"}`);
        return;
      }

      // Each route returns a different key
      const result =
        data.explanation || data.analysis || data.questions || "";
      setResponse(result);
    } catch {
      setResponse("**Error:** Failed to connect to the server.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-7xl flex-col gap-4 p-4 sm:p-6">
      {/* Mode Selector */}
      <div className="flex flex-wrap items-center gap-2">
        {MODES.map(({ key, label, description }) => (
          <button
            key={key}
            onClick={() => {
              setMode(key);
              setResponse("");
            }}
            className={`rounded-lg border px-4 py-2 text-sm transition-all ${
              mode === key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted hover:border-primary/50 hover:text-foreground"
            }`}
          >
            <span className="font-medium">{label}</span>
            <span className="ml-2 hidden text-xs opacity-70 sm:inline">
              {description}
            </span>
          </button>
        ))}

        <button
          onClick={handleAnalyze}
          disabled={isLoading || !code.trim()}
          className="ml-auto rounded-lg bg-primary px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? "Analyzing..." : "Run Analysis"}
        </button>
      </div>

      {/* Editor + Response */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-2">
        <CodeEditor
          code={code}
          onChange={setCode}
          language={language}
          onLanguageChange={setLanguage}
        />
        <AIResponse response={response} isLoading={isLoading} mode={mode} />
      </div>
    </div>
  );
}
