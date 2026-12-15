/**
 * Single source of truth for the languages Nexify supports.
 * Shared by the editor (client), request validation and the execution engine (server).
 */
export const LANGUAGES = [
  { id: "javascript", label: "JavaScript", runnable: true },
  { id: "typescript", label: "TypeScript", runnable: true },
  { id: "python", label: "Python", runnable: true },
  { id: "java", label: "Java", runnable: true },
  { id: "c", label: "C", runnable: true },
  { id: "cpp", label: "C++", runnable: true },
  { id: "go", label: "Go", runnable: true },
  { id: "rust", label: "Rust", runnable: true },
  { id: "html", label: "HTML", runnable: false },
  { id: "css", label: "CSS", runnable: false },
] as const;

export type LanguageId = (typeof LANGUAGES)[number]["id"];
export type RunnableLanguageId = Extract<
  (typeof LANGUAGES)[number],
  { runnable: true }
>["id"];

export const LANGUAGE_IDS: readonly LanguageId[] = LANGUAGES.map((l) => l.id);

export function isLanguageId(value: unknown): value is LanguageId {
  return typeof value === "string" && (LANGUAGE_IDS as readonly string[]).includes(value);
}

export function isRunnableLanguage(value: unknown): value is RunnableLanguageId {
  return LANGUAGES.some((l) => l.id === value && l.runnable);
}

export function languageLabel(id: string): string {
  return LANGUAGES.find((l) => l.id === id)?.label ?? id;
}

/** Limits shared by client-side checks and server-side validation. */
export const MAX_CODE_LENGTH = 15_000;
export const MAX_STDIN_LENGTH = 10_000;
