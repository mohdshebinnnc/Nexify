import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guards";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import SignUpClient from "./sign-up-client";

export const metadata: Metadata = { title: "Create an account · Nexify" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl);

  const user = await getSessionUser().catch(() => null);
  if (user) redirect(callbackUrl);

  return <SignUpClient callbackUrl={callbackUrl} />;
}
