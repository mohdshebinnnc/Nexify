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

type Mode = "explain" | "debug" | "improve" | "complexity" | "interview";

const MODES: { key: Mode; label: string; description: string }[] = [
  { key: "explain", label: "Explain", description: "Step-by-step explanation" },
  { key: "debug", label: "Debug", description: "Find and fix bugs" },
  { key: "improve", label: "Improve", description: "Code improvement tips" },
  { key: "complexity", label: "Complexity", description: "Time & space analysis" },
  { key: "interview", label: "Interview", description: "Interview questions" },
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

  const handleLanguageChange = useCallback((lang: string) => {
    setLanguage(lang);
    setCode(DEFAULT_CODES[lang] || `// Write your ${lang} code here\n`);
  }, []);

  const handleAnalyze = async () => {
    if (!code.trim()) return;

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
          onLanguageChange={handleLanguageChange}
        />
        <AIResponse response={response} isLoading={isLoading} mode={mode} />
      </div>
    </div>
  );
}
