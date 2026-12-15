import Link from "next/link";

/** Shown when a signed-in user opens a page their role does not allow. */
export default function AccessDenied({ message }: { message: string }) {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-md items-center justify-center p-4">
      <div className="w-full rounded-xl border border-border bg-card p-6 text-center sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-error">403 · Access denied</p>
        <h1 className="mt-2 text-xl font-bold text-foreground">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-sm text-muted">{message}</p>
        <Link href="/" className="mt-6 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover">
          Back to the editor
        </Link>
      </div>
    </div>
  );
}
