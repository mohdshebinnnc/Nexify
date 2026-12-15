/** Shared fakes for provider responses. */

export const delta = (content: string) => JSON.stringify({ choices: [{ delta: { content } }] });

/**
 * Build a fake SSE HTTP response. The body is split into `chunkSize`-byte
 * pieces to prove the parser copes with events split across network reads.
 */
export function sseResponse(
  payloads: string[],
  opts: { chunkSize?: number; failAfterBody?: boolean; status?: number } = {}
): Response {
  const body = payloads.map((p) => `data: ${p}\n\n`).join("");
  const bytes = new TextEncoder().encode(body);
  const size = opts.chunkSize ?? bytes.length;
  let offset = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      // Deliver one chunk per read, like a socket; fail only after all data was read.
      pull(controller) {
        if (offset < bytes.length) {
          controller.enqueue(bytes.slice(offset, offset + size));
          offset += size;
        } else if (opts.failAfterBody) {
          controller.error(new TypeError("terminated"));
        } else {
          controller.close();
        }
      },
    }),
    { status: opts.status ?? 200, headers: { "Content-Type": "text/event-stream" } }
  );
}

export function jsonResponse(body: unknown, status: number, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/** A fetch that never resolves until its signal aborts (for timeout tests). */
export const hangingFetch: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
  });

export async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let out = "";
  for await (const part of gen) out += part;
  return out;
}
