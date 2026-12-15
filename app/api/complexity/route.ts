import { createStreamingRoute } from "@/lib/stream-helpers";

// Streaming AI responses can take longer than the default serverless limit.
export const maxDuration = 60;

export const POST = createStreamingRoute("complexity");
