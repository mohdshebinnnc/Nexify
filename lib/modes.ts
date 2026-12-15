/**
 * AI analysis modes. Each mode maps to POST /api/<mode> and to a prompt in lib/prompts.ts.
 * Shared by the UI (labels) and the server (validation, persistence).
 */
export const ANALYSIS_MODES = [
  { key: "explain", label: "Explain", description: "Step-by-step walkthrough of what the code does" },
  { key: "debug", label: "Debug", description: "Find syntax, logic and runtime errors, with hints and fixes" },
  { key: "improve", label: "Improve", description: "Code-review feedback and an improved version" },
  { key: "complexity", label: "Complexity", description: "Time & space complexity with a derivation" },
  { key: "interview", label: "Interview", description: "Interview questions about your solution" },
  { key: "convert", label: "Convert", description: "Translate to other languages" },
  { key: "testgen", label: "Tests", description: "Generate unit tests" },
  { key: "document", label: "Document", description: "Generate documentation" },
  { key: "refactor", label: "Refactor", description: "Structure and design improvements" },
] as const;

export type AnalysisMode = (typeof ANALYSIS_MODES)[number]["key"];

export const MODE_LABELS: Record<string, string> = Object.fromEntries(
  ANALYSIS_MODES.map((m) => [m.key, m.label])
);

export function isAnalysisMode(value: unknown): value is AnalysisMode {
  return typeof value === "string" && ANALYSIS_MODES.some((m) => m.key === value);
}
