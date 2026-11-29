import { NextResponse, connection } from "next/server";
import { isRealApiKeyConfigured } from "@/lib/wispr/env";

export interface HealthApiResponse {
  ok: true;
  app: "ArogyaVani";
  wisprFlowApiKeyConfigured: boolean;
  wisprStatusMessage: string;
  optionalGeminiConfigured: boolean;
}

export async function GET(): Promise<NextResponse<HealthApiResponse>> {
  // Defer evaluation to request-time under Next.js 16 Cache Components so Docker
  // runtime environment variables are always inspected accurately.
  await connection();

  const wisprFlowApiKeyConfigured = isRealApiKeyConfigured(
    process.env.WISPR_FLOW_API_KEY,
  );
  const optionalGeminiConfigured = isRealApiKeyConfigured(
    process.env.GEMINI_API_KEY,
  );

  const wisprStatusMessage = wisprFlowApiKeyConfigured
    ? "Wispr Flow Cloud API Connected"
    : "WISPR_FLOW_API_KEY not set — Wispr Flow Desktop/Mobile App Dictation & Browser Voice Active";

  return NextResponse.json(
    {
      ok: true,
      app: "ArogyaVani",
      wisprFlowApiKeyConfigured,
      wisprStatusMessage,
      optionalGeminiConfigured,
    },
    { status: 200 },
  );
}
