import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

const WANDBOX_API = "https://wandbox.org/api/compile.json";

// Map our language names to Wandbox compiler names
const COMPILER_MAP: Record<string, string> = {
  javascript: "nodejs-20.17.0",
  python: "cpython-head",
  java: "openjdk-jdk-22+36",
  c: "gcc-head-c",
  cpp: "gcc-head",
  go: "go-1.23.2",
  rust: "rust-1.82.0",
};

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

    const { code, language, stdin } = await req.json();

    if (!code || typeof code !== "string") {
      return NextResponse.json(
        { error: "Code is required" },
        { status: 400 }
      );
    }

    if (code.length > 15000) {
      return NextResponse.json(
        { error: "Code is too long. Please limit to 15,000 characters." },
        { status: 400 }
      );
    }

    const compiler = COMPILER_MAP[language];
    if (!compiler) {
      return NextResponse.json(
        { error: `Execution not supported for ${language}. Supported: ${Object.keys(COMPILER_MAP).join(", ")}` },
        { status: 400 }
      );
    }

    const response = await fetch(WANDBOX_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ compiler, code, stdin: stdin || "" }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "Code execution service unavailable" },
        { status: 502 }
      );
    }

    const data = await response.json();

    return NextResponse.json({
      output: data.program_output || "",
      error: data.program_error || data.compiler_error || "",
      exitCode: data.status ? parseInt(data.status) : null,
      signal: data.signal || null,
    });
  } catch (error) {
    console.error("Execute API error:", error);
    return NextResponse.json(
      { error: "Failed to execute code" },
      { status: 500 }
    );
  }
}
