import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guards";
import { signInErrorMessage, signInNotice } from "@/lib/auth/messages";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import SignInClient from "./sign-in-client";

export const metadata: Metadata = { title: "Sign in · Nexify" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl);

  // Already signed in: go straight to where the user was heading.
  const user = await getSessionUser().catch(() => null);
  if (user) redirect(callbackUrl);

  return (
    <SignInClient
      callbackUrl={callbackUrl}
      initialError={signInErrorMessage(first(params.error), first(params.code))}
      notice={signInNotice(first(params.notice))}
    />
  );
}
