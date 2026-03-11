import { NextRequest, NextResponse } from "next/server";
import { saveSharedSnippet, getSharedSnippet } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import crypto from "crypto";

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
    const rl = rateLimit(ip);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a minute and try again." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    const { mode, language, code, result } = await req.json();

    if (!code || !result) {
      return NextResponse.json(
        { error: "Code and result are required" },
        { status: 400 }
      );
    }

    const id = crypto.randomBytes(6).toString("base64url");

    await saveSharedSnippet(id, mode || "explain", language || "unknown", code, result);

    return NextResponse.json({ id, url: `/share/${id}` });
  } catch (error) {
    console.error("Share API error:", error);
    return NextResponse.json(
      { error: "Failed to create share link" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "ID is required" },
        { status: 400 }
      );
    }

    const snippet = await getSharedSnippet(id);

    if (!snippet) {
      return NextResponse.json(
        { error: "Snippet not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ snippet });
  } catch (error) {
    console.error("Share fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch snippet" },
      { status: 500 }
    );
  }
}
