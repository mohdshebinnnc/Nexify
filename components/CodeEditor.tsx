"use client";

import Editor from "@monaco-editor/react";
import { useTheme } from "@/components/ThemeProvider";
import { LANGUAGES, MAX_CODE_LENGTH } from "@/lib/languages";

interface CodeEditorProps {
  code: string;
  onChange: (value: string) => void;
  language: string;
  onLanguageChange: (lang: string) => void;
}

export default function CodeEditor({ code, onChange, language, onLanguageChange }: CodeEditorProps) {
  const { theme } = useTheme();
  const tooLong = code.length > MAX_CODE_LENGTH;
  const nearLimit = code.length > MAX_CODE_LENGTH * 0.8;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
        <span className="text-sm font-medium text-muted">Code Editor</span>
        <div className="flex items-center gap-3">
          {nearLimit && (
            <span className={`text-xs ${tooLong ? "font-semibold text-error" : "text-muted"}`} aria-live="polite">
              {code.length.toLocaleString("en-US")} / {MAX_CODE_LENGTH.toLocaleString("en-US")}
            </span>
          )}
          <label className="sr-only" htmlFor="language-select">Language</label>
          <select
            id="language-select"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="rounded-md border border-border bg-background px-3 py-1 text-sm text-foreground outline-none focus:border-primary"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <Editor
          height="100%"
          language={language}
          value={code}
          theme={theme === "dark" ? "vs-dark" : "light"}
          onChange={(value) => onChange(value ?? "")}
          loading={<p className="p-4 text-sm text-muted">Loading editor...</p>}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            fontFamily: "var(--font-geist-mono), monospace",
            padding: { top: 16 },
            scrollBeyondLastLine: false,
            wordWrap: "on",
            automaticLayout: true,
            tabSize: language === "python" ? 4 : 2,
          }}
        />
      </div>
    </div>
  );
}
