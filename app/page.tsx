"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import AIResponse from "@/components/AIResponse";
import { isAbortError, readErrorMessage, readTextStream } from "@/lib/client-fetch";
import type { ExecutionResult } from "@/lib/execution";
import { MAX_CODE_LENGTH, isRunnableLanguage, languageLabel } from "@/lib/languages";
import { ANALYSIS_MODES, type AnalysisMode } from "@/lib/modes";
import { DEFAULT_CODES } from "@/lib/samples";

const CodeEditor = dynamic(() => import("@/components/CodeEditor"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center rounded-xl border border-border bg-card">
      <p className="text-sm text-muted">Loading editor...</p>
    </div>
  ),
});

type View = "compiler" | "ai";

type RunState =
  | { status: "idle" }
  | { status: "running" }
  | { status: "error"; error: string }
  | { status: "done"; result: ExecutionResult; code: string; language: string };

const TOO_LONG_MESSAGE = `Your code is longer than ${MAX_CODE_LENGTH.toLocaleString("en-US")} characters. Please shorten it.`;

function Spinner() {
  return <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />;
}

function OutputBlock({ title, text, tone }: { title: string; text: string; tone: "ok" | "error" | "muted" }) {
  const color = tone === "ok" ? "text-green-400" : tone === "error" ? "text-red-400" : "text-zinc-400";
  return (
    <section className="mb-4 last:mb-0">
      <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{title}</h3>
      <pre className={`whitespace-pre-wrap break-words font-mono text-sm leading-relaxed ${color}`}>{text}</pre>
    </section>
  );
}

function ExecutionOutput({
  run,
  language,
  onExplainError,
}: {
  run: RunState;
  language: string;
  onExplainError: () => void;
}) {
  if (run.status === "running") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-muted" role="status">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-green-500" />
        <span className="text-sm">Compiling and running your code on Wandbox...</span>
        <span className="text-xs text-muted/70">Go and Rust can take up to a minute when the service is busy.</span>
      </div>
    );
  }

  if (run.status === "error") {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <p className="max-w-md rounded-lg border border-error/30 bg-error/10 px-4 py-3 text-center text-sm text-error" role="alert">
          {run.error}
        </p>
      </div>
    );
  }

  if (run.status === "done") {
    const r = run.result;
    const failed = r.exitCode !== 0 || Boolean(r.signal);
    const nothingPrinted = !r.stdout && !r.stderr && !r.compileOutput;
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-[#14141f] px-4 py-2 text-xs">
          <span className="rounded bg-green-600/20 px-1.5 py-0.5 font-semibold text-green-400">Real output</span>
          <span className="text-zinc-400">{r.compiler}</span>
          <span className={failed ? "font-semibold text-red-400" : "text-zinc-400"}>
            exit code {r.exitCode ?? "?"}
            {r.signal ? ` · ${r.signal}` : ""}
          </span>
          <span className="text-zinc-500">{(r.durationMs / 1000).toFixed(1)}s</span>
          {run.code !== undefined && run.language !== language && (
            <span className="text-amber-400">(from your previous language)</span>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-[#1a1a2e] p-4">
          {r.compileOutput && (
            <OutputBlock
              title={r.compileFailed ? "Compilation failed" : "Compiler messages"}
              text={r.compileOutput}
              tone={r.compileFailed ? "error" : "muted"}
            />
          )}
          {r.stdout && <OutputBlock title="Output (stdout)" text={r.stdout} tone="ok" />}
          {r.stderr && <OutputBlock title="Errors (stderr)" text={r.stderr} tone="error" />}
          {nothingPrinted && (
            <OutputBlock
              title="Output"
              text={
                failed
                  ? "The program exited with an error and printed nothing."
                  : "The program finished successfully but printed nothing. If it reads input, add it in the Input tab."
              }
              tone="muted"
            />
          )}
          {failed && (
            <button
              type="button"
              onClick={onExplainError}
              className="mt-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
            >
              ✦ Explain this error with the AI tutor
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-muted">
      <svg className="h-12 w-12 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
      {isRunnableLanguage(language) ? (
        <span className="text-sm">
          Click <strong>▶ Run</strong> to compile and execute your code.
        </span>
      ) : (
        <span className="text-sm">
          {languageLabel(language)} can&apos;t be executed here. Use <strong>AI Analysis</strong> instead.
        </span>
      )}
    </div>
  );
}

export default function Home() {
  const [code, setCode] = useState(DEFAULT_CODES.javascript);
  const [language, setLanguage] = useState("javascript");
  const [mode, setMode] = useState<AnalysisMode>("explain");
  const [response, setResponse] = useState("");
  const [aiError, setAiError] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [run, setRun] = useState<RunState>({ status: "idle" });
  const [stdin, setStdin] = useState("");
  const [view, setView] = useState<View>("compiler");
  const [ioTab, setIoTab] = useState<"input" | "output">("output");
  const analyzeAbort = useRef<AbortController | null>(null);

  useEffect(() => () => analyzeAbort.current?.abort(), []);

  const canRun = isRunnableLanguage(language);
  const runMatchesCode = run.status === "done" && run.code === code && run.language === language;

  const handleLanguageChange = (lang: string) => {
    const untouched = !code.trim() || Object.values(DEFAULT_CODES).includes(code);
    if (
      untouched ||
      window.confirm(
        `Replace your code with the ${languageLabel(lang)} starter program?\n\nChoose Cancel to keep your code and only change the language.`
      )
    ) {
      setCode(DEFAULT_CODES[lang] ?? "");
    }
    setLanguage(lang);
  };

  const handleRun = async () => {
    if (!code.trim() || run.status === "running") return;
    setIoTab("output");
    if (code.length > MAX_CODE_LENGTH) {
      setRun({ status: "error", error: TOO_LONG_MESSAGE });
      return;
    }
    const snapshot = { code, language };
    setRun({ status: "running" });
    try {
      const res = await fetch("/api/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language, stdin }),
      });
      if (!res.ok) {
        setRun({ status: "error", error: await readErrorMessage(res) });
        return;
      }
      const result = (await res.json()) as ExecutionResult;
      setRun({ status: "done", result, ...snapshot });
    } catch {
      setRun({ status: "error", error: "Could not reach the server. Check your connection and try again." });
    }
  };

  const handleAnalyze = async (targetMode: AnalysisMode = mode) => {
    if (!code.trim()) return;
    analyzeAbort.current?.abort();
    setView("ai");
    setMode(targetMode);
    setResponse("");
    setModel(null);
    if (code.length > MAX_CODE_LENGTH) {
      setAiError(TOO_LONG_MESSAGE);
      return;
    }
    setAiError(null);
    setIsLoading(true);

    const controller = new AbortController();
    analyzeAbort.current = controller;
    // Debug mode receives the real run result when it belongs to the current code.
    const execution =
      targetMode === "debug" && runMatchesCode && run.status === "done"
        ? {
            compiler: run.result.compiler,
            exitCode: run.result.exitCode,
            stdout: run.result.stdout,
            stderr: run.result.stderr,
            compileOutput: run.result.compileOutput,
          }
        : undefined;

    try {
      const res = await fetch(`/api/${targetMode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language, execution }),
        signal: controller.signal,
      });
      if (!res.ok) {
        setAiError(await readErrorMessage(res));
        return;
      }
      setModel(res.headers.get("x-nexify-model"));
      await readTextStream(res, (text) => {
        if (analyzeAbort.current === controller) setResponse(text);
      });
    } catch (err) {
      if (!isAbortError(err)) {
        setAiError("Could not reach the server. Check your connection and try again.");
      }
    } finally {
      if (analyzeAbort.current === controller) {
        analyzeAbort.current = null;
        setIsLoading(false);
      }
    }
  };

  const handleModeChange = (key: AnalysisMode) => {
    if (key === mode) return;
    analyzeAbort.current?.abort();
    analyzeAbort.current = null;
    setIsLoading(false);
    setMode(key);
    setResponse("");
    setAiError(null);
  };

  const modeInfo = ANALYSIS_MODES.find((m) => m.key === mode);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-3 p-3 sm:p-6 lg:h-[calc(100dvh-4rem)]">
      {/* Toolbar: view toggle + primary action */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-border" role="tablist" aria-label="Workspace view">
          <button
            type="button"
            role="tab"
            aria-selected={view === "compiler"}
            onClick={() => setView("compiler")}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              view === "compiler" ? "bg-green-600 text-white" : "bg-card text-muted hover:text-foreground"
            }`}
          >
            ▶ Compiler
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "ai"}
            onClick={() => setView("ai")}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              view === "ai" ? "bg-primary text-white" : "bg-card text-muted hover:text-foreground"
            }`}
          >
            ✦ AI Analysis
          </button>
        </div>

        <span className="hidden text-xs text-muted md:inline">
          {view === "compiler"
            ? "Runs your code on a real compiler (Wandbox)."
            : "AI tutor feedback. Predictions, not executed output."}
        </span>

        <div className="ml-auto flex gap-2">
          {view === "compiler" && canRun && (
            <button
              type="button"
              onClick={handleRun}
              disabled={run.status === "running" || !code.trim()}
              className="rounded-lg bg-green-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {run.status === "running" ? (
                <span className="flex items-center gap-2">
                  <Spinner />
                  Running...
                </span>
              ) : (
                "▶ Run"
              )}
            </button>
          )}
          {view === "ai" && (
            <button
              type="button"
              onClick={() => handleAnalyze()}
              disabled={isLoading || !code.trim()}
              className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <Spinner />
                  Analyzing...
                </span>
              ) : (
                "Run Analysis"
              )}
            </button>
          )}
        </div>
      </div>

      {/* AI mode selector */}
      {view === "ai" && (
        <div className="flex flex-col gap-1">
          <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Analysis mode">
            {ANALYSIS_MODES.map(({ key, label, description }) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={mode === key}
                title={description}
                onClick={() => handleModeChange(key)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
                  mode === key
                    ? "border border-primary bg-primary/10 text-primary"
                    : "border border-transparent text-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">
            {modeInfo?.description}
            {mode === "debug" &&
              (runMatchesCode
                ? " · Your last real run result will be included."
                : canRun
                  ? " · Tip: run the code first so the tutor can explain the real error."
                  : "")}
          </p>
        </div>
      )}

      {/* Editor + right panel */}
      <div className="grid grid-cols-1 gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-2">
        <div className="h-[55vh] min-h-[320px] lg:h-auto lg:min-h-0">
          <CodeEditor code={code} onChange={setCode} language={language} onLanguageChange={handleLanguageChange} />
        </div>

        <div className="h-[60vh] min-h-[320px] lg:h-auto lg:min-h-0">
          {view === "compiler" ? (
            <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card">
              <div className="flex items-center border-b border-border" role="tablist" aria-label="Program input and output">
                {(["input", "output"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={ioTab === tab}
                    onClick={() => setIoTab(tab)}
                    className={`relative px-5 py-2.5 text-sm font-semibold capitalize transition-colors ${
                      ioTab === tab ? "text-foreground" : "text-muted hover:text-foreground"
                    }`}
                  >
                    {tab}
                    {ioTab === tab && <span className="absolute bottom-0 left-0 h-0.5 w-full bg-green-500" />}
                    {tab === "output" && run.status === "done" && ioTab !== "output" && (
                      <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-green-500" />
                    )}
                    {tab === "input" && stdin && ioTab !== "input" && (
                      <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-muted" />
                    )}
                  </button>
                ))}
                <div className="ml-auto pr-3">
                  {ioTab === "output" && (run.status === "done" || run.status === "error") && (
                    <button
                      type="button"
                      onClick={() => setRun({ status: "idle" })}
                      className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-background hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                  {ioTab === "input" && stdin && (
                    <button
                      type="button"
                      onClick={() => setStdin("")}
                      className="rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-background hover:text-foreground"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col">
                {ioTab === "input" ? (
                  <div className="flex h-full flex-col p-4">
                    <p className="mb-2 text-xs text-muted">
                      Text sent to your program&apos;s standard input. Your code must read it (input(), scanf, cin, Scanner, etc.).
                    </p>
                    <textarea
                      value={stdin}
                      onChange={(e) => setStdin(e.target.value)}
                      placeholder={"Enter your input here...\n\nExample:\n5\nhello world\n10 20 30"}
                      spellCheck={false}
                      aria-label="Program input"
                      className="flex-1 resize-none rounded-lg border border-border bg-background p-3 font-mono text-sm text-foreground placeholder:text-muted/40 focus:border-green-500 focus:outline-none focus:ring-1 focus:ring-green-500/30"
                    />
                  </div>
                ) : (
                  <ExecutionOutput run={run} language={language} onExplainError={() => handleAnalyze("debug")} />
                )}
              </div>
            </div>
          ) : (
            <AIResponse
              response={response}
              isLoading={isLoading}
              error={aiError}
              mode={mode}
              code={code}
              language={language}
              model={model}
            />
          )}
        </div>
      </div>
    </div>
  );
}
