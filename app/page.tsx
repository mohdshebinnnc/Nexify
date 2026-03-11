"use client";

import { useState, useCallback } from "react";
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

type Mode = "explain" | "debug" | "improve" | "complexity" | "interview" | "convert" | "testgen" | "document" | "refactor";
type View = "compiler" | "ai";

const MODES: { key: Mode; label: string; description: string }[] = [
  { key: "explain", label: "Explain", description: "Step-by-step explanation" },
  { key: "debug", label: "Debug", description: "Find and fix bugs" },
  { key: "improve", label: "Improve", description: "Code improvement tips" },
  { key: "complexity", label: "Complexity", description: "Time & space analysis" },
  { key: "interview", label: "Interview", description: "Interview questions" },
  { key: "convert", label: "Convert", description: "Translate to other languages" },
  { key: "testgen", label: "Tests", description: "Generate unit tests" },
  { key: "document", label: "Document", description: "Auto-generate docs" },
  { key: "refactor", label: "Refactor", description: "Architecture improvements" },
];

const DEFAULT_CODES: Record<string, string> = {
  javascript: `// Fibonacci sequence
function fibonacci(n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

console.log(fibonacci(10));
`,
  typescript: `// Fibonacci sequence
function fibonacci(n: number): number {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

console.log(fibonacci(10));
`,
  python: `# Fibonacci sequence
def fibonacci(n):
    if n <= 1:
        return n
    return fibonacci(n - 1) + fibonacci(n - 2)

print(fibonacci(10))
`,
  java: `// Fibonacci sequence
public class Main {
    public static int fibonacci(int n) {
        if (n <= 1) return n;
        return fibonacci(n - 1) + fibonacci(n - 2);
    }

    public static void main(String[] args) {
        System.out.println(fibonacci(10));
    }
}
`,
  c: `// Fibonacci sequence
#include <stdio.h>

int fibonacci(int n) {
    if (n <= 1) return n;
    return fibonacci(n - 1) + fibonacci(n - 2);
}

int main() {
    printf("%d\\n", fibonacci(10));
    return 0;
}
`,
  cpp: `// Fibonacci sequence
#include <iostream>
using namespace std;

int fibonacci(int n) {
    if (n <= 1) return n;
    return fibonacci(n - 1) + fibonacci(n - 2);
}

int main() {
    cout << fibonacci(10) << endl;
    return 0;
}
`,
  go: `// Fibonacci sequence
package main

import "fmt"

func fibonacci(n int) int {
    if n <= 1 {
        return n
    }
    return fibonacci(n-1) + fibonacci(n-2)
}

func main() {
    fmt.Println(fibonacci(10))
}
`,
  rust: `// Fibonacci sequence
fn fibonacci(n: u32) -> u32 {
    if n <= 1 {
        return n;
    }
    fibonacci(n - 1) + fibonacci(n - 2)
}

fn main() {
    println!("{}", fibonacci(10));
}
`,
  html: `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Hello World</title>
</head>
<body>
    <h1>Hello, World!</h1>
    <p>Welcome to Nexify.</p>
</body>
</html>
`,
  css: `/* Basic styling */
body {
    font-family: Arial, sans-serif;
    background-color: #0f0f13;
    color: #e4e4e7;
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
    margin: 0;
}

h1 {
    font-size: 2rem;
    color: #6366f1;
}
`,
};

export default function Home() {
  const [code, setCode] = useState(DEFAULT_CODES["javascript"]);
  const [language, setLanguage] = useState("javascript");
  const [mode, setMode] = useState<Mode>("explain");
  const [response, setResponse] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [execOutput, setExecOutput] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [stdin, setStdin] = useState("");
  const [view, setView] = useState<View>("compiler");
  const [ioTab, setIoTab] = useState<"input" | "output">("output");

  const handleLanguageChange = useCallback((lang: string) => {
    setLanguage(lang);
    setCode(DEFAULT_CODES[lang] || `// Write your ${lang} code here\n`);
  }, []);

  const RUNNABLE = ["javascript", "python", "java", "c", "cpp", "go", "rust"];

  const handleRun = async () => {
    if (!code.trim()) return;
    setIsRunning(true);
    setExecOutput(null);
    setIoTab("output");
    try {
      const res = await fetch("/api/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language, stdin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExecOutput(`Error: ${data.error}`);
      } else {
        let output = "";
        if (data.output) output += data.output;
        if (data.error) output += (output ? "\n" : "") + data.error;
        if (!output) output = "(no output)";
        setExecOutput(output);
      }
    } catch {
      setExecOutput("Error: Failed to connect to execution service.");
    } finally {
      setIsRunning(false);
    }
  };

  const handleAnalyze = async () => {
    if (!code.trim()) return;
    setView("ai");
    setIsLoading(true);
    setResponse("");

    try {
      const res = await fetch(`/api/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language }),
      });

      if (!res.ok) {
        const data = await res.json();
        setResponse(`**Error:** ${data.error || "Something went wrong"}`);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setResponse("**Error:** Streaming not supported.");
        return;
      }

      const decoder = new TextDecoder();
      let accumulated = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setResponse(accumulated);
      }
    } catch {
      setResponse("**Error:** Failed to connect to the server.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-4rem)] max-w-7xl flex-col gap-3 p-4 sm:p-6">
      {/* Top Bar: View Tabs + Mode Selector + Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {/* View Toggle */}
        <div className="mr-2 flex overflow-hidden rounded-lg border border-border">
          <button
            onClick={() => setView("compiler")}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              view === "compiler"
                ? "bg-green-600 text-white"
                : "bg-card text-muted hover:text-foreground"
            }`}
          >
            ▶ Compiler
          </button>
          <button
            onClick={() => setView("ai")}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              view === "ai"
                ? "bg-primary text-white"
                : "bg-card text-muted hover:text-foreground"
            }`}
          >
            ✦ AI Analysis
          </button>
        </div>

        {/* AI Mode Selector (only when AI view) */}
        {view === "ai" && (
          <>
            {MODES.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => {
                  setMode(key);
                  setResponse("");
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
                  mode === key
                    ? "border border-primary bg-primary/10 text-primary"
                    : "border border-transparent text-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </>
        )}

        {/* Action Buttons */}
        <div className="ml-auto flex gap-2">
          {view === "compiler" && RUNNABLE.includes(language) && (
            <button
              onClick={handleRun}
              disabled={isRunning || !code.trim()}
              className="rounded-lg bg-green-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isRunning ? (
                <span className="flex items-center gap-2">
                  <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Running...
                </span>
              ) : (
                "▶ Run"
              )}
            </button>
          )}
          {view === "ai" && (
            <button
              onClick={handleAnalyze}
              disabled={isLoading || !code.trim()}
              className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Analyzing...
                </span>
              ) : (
                "Run Analysis"
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Content: Editor + Right Panel */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Left: Code Editor */}
        <CodeEditor
          code={code}
          onChange={setCode}
          language={language}
          onLanguageChange={handleLanguageChange}
        />

        {/* Right Panel */}
        {view === "compiler" ? (
          /* ========= COMPILER VIEW: Input/Output like Programiz ========= */
          <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card">
            {/* I/O Tab Header */}
            <div className="flex items-center border-b border-border">
              <button
                onClick={() => setIoTab("input")}
                className={`relative px-5 py-2.5 text-sm font-semibold transition-colors ${
                  ioTab === "input"
                    ? "text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                Input
                {ioTab === "input" && (
                  <span className="absolute bottom-0 left-0 h-0.5 w-full bg-green-500" />
                )}
              </button>
              <button
                onClick={() => setIoTab("output")}
                className={`relative px-5 py-2.5 text-sm font-semibold transition-colors ${
                  ioTab === "output"
                    ? "text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                Output
                {ioTab === "output" && (
                  <span className="absolute bottom-0 left-0 h-0.5 w-full bg-green-500" />
                )}
                {execOutput !== null && ioTab !== "output" && (
                  <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-green-500" />
                )}
              </button>
              <div className="ml-auto pr-3">
                {ioTab === "output" && execOutput !== null && (
                  <button
                    onClick={() => setExecOutput(null)}
                    className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-background hover:text-foreground"
                  >
                    Clear
                  </button>
                )}
                {ioTab === "input" && stdin && (
                  <button
                    onClick={() => setStdin("")}
                    className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-background hover:text-foreground"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* I/O Content */}
            <div className="flex-1 overflow-hidden">
              {ioTab === "input" ? (
                <div className="flex h-full flex-col p-4">
                  <p className="mb-2 text-xs text-muted">
                    Provide input for your program (stdin). Each line is read separately.
                  </p>
                  <textarea
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    placeholder={"Enter your input here...\n\nExample:\n5\nhello world\n10 20 30"}
                    spellCheck={false}
                    className="flex-1 resize-none rounded-lg border border-border bg-background p-3 font-mono text-sm text-foreground placeholder:text-muted/40 focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500/30"
                  />
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  {isRunning ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted">
                      <div className="h-8 w-8 animate-spin rounded-full border-3 border-muted border-t-green-500" />
                      <span className="text-sm">Executing your code...</span>
                    </div>
                  ) : execOutput !== null ? (
                    <div className="flex-1 overflow-auto bg-[#1a1a2e] p-4">
                      <pre className="font-mono text-sm leading-relaxed text-green-400 whitespace-pre-wrap">{execOutput}</pre>
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 text-muted">
                      <svg className="h-12 w-12 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span className="text-sm">Click <strong>▶ Run</strong> to execute your code</span>
                      {!RUNNABLE.includes(language) && (
                        <span className="text-xs text-error">
                          {language} is not supported for execution
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ========= AI VIEW ========= */
          <AIResponse response={response} isLoading={isLoading} mode={mode} code={code} language={language} />
        )}
      </div>
    </div>
  );
}
