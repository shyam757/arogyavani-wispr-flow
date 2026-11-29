import { NextResponse } from "next/server";
import { WARD_HOUSEHOLDS } from "@/data/ward-households";
import { buildWisprDictionaryContext } from "@/lib/clinical/formulary";
import {
  evaluateClinicalTriage,
  validatePhysiologicalBounds,
} from "@/lib/clinical/guardrails";
import {
  detectWisprVoiceActionCommand,
  parseClinicalVisitTranscript,
} from "@/lib/clinical/parser";
import { isRealApiKeyConfigured } from "@/lib/wispr/env";
import type {
  GuardrailIssue,
  ParsedClinicalVisit,
  TriageResult,
  WisprVoiceActionCommand,
} from "@/types/clinical";

const DEFAULT_WISPR_FLOW_API_URL =
  "https://platform-api.wisprflow.ai/api/v1/dash/api";

export interface WisprTranscribeRequestBody {
  audioBase64?: string;
  currentPatientName?: string;
  textboxContents?: string;
}

export type WisprTranscribeResponse =
  | {
      ok: true;
      inputSource: "wispr_flow_api";
      transcript: string;
      voiceCommand: WisprVoiceActionCommand | null;
      parsedVisit: ParsedClinicalVisit;
      guardrailIssues: GuardrailIssue[];
      triage: TriageResult;
    }
  | {
      ok: false;
      errorCode: "KEY_NOT_SET" | "INVALID_AUDIO" | "UPSTREAM_API_ERROR";
      message: string;
    };

function stripDataUrlPrefix(audioBase64: string): string {
  const commaIdx = audioBase64.indexOf(",");
  if (audioBase64.startsWith("data:") && commaIdx !== -1) {
    return audioBase64.slice(commaIdx + 1).trim();
  }
  return audioBase64.trim();
}

export async function POST(
  request: Request,
): Promise<NextResponse<WisprTranscribeResponse>> {
  let body: WisprTranscribeRequestBody = {};
  try {
    body = (await request.json()) as WisprTranscribeRequestBody;
  } catch {
    body = {};
  }

  // Zero-Key Graceful Fallback: never crash when WISPR_FLOW_API_KEY is unset
  const rawApiKey = process.env.WISPR_FLOW_API_KEY;
  if (!isRealApiKeyConfigured(rawApiKey)) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: "KEY_NOT_SET",
        message:
          "WISPR_FLOW_API_KEY is not set on the server. Use the Wispr Flow Desktop/Mobile app directly in the dictation box, Browser Mic, or Quick-Test Voice Scenarios.",
      },
      { status: 200 },
    );
  }

  const rawAudio = body.audioBase64 ? stripDataUrlPrefix(body.audioBase64) : "";
  if (!rawAudio) {
    return NextResponse.json(
      {
        ok: false,
        errorCode: "INVALID_AUDIO",
        message:
          "No 16kHz Base64 WAV audio payload provided in audioBase64.",
      },
      { status: 200 },
    );
  }

  const dictionaryContext = buildWisprDictionaryContext(WARD_HOUSEHOLDS);
  const currentPatient = body.currentPatientName?.trim();
  if (currentPatient && !dictionaryContext.includes(currentPatient)) {
    dictionaryContext.unshift(currentPatient);
  }

  const apiUrl =
    process.env.WISPR_FLOW_API_URL?.trim() || DEFAULT_WISPR_FLOW_API_URL;
  const trimmedKey = rawApiKey!.trim();
  const authHeader = trimmedKey.toLowerCase().startsWith("bearer ")
    ? trimmedKey
    : `Bearer ${trimmedKey}`;

  const wisprPayload = {
    audio: rawAudio,
    language: ["ml", "en"],
    context: {
      app: {
        name: "ArogyaVani ASHA Clinical Intake",
        type: "other",
      },
      dictionary_context: dictionaryContext,
      textbox_contents: body.textboxContents || "",
    },
  };

  try {
    const upstreamRes = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify(wisprPayload),
    });

    if (!upstreamRes.ok) {
      const errText = await upstreamRes.text().catch(() => "");
      return NextResponse.json(
        {
          ok: false,
          errorCode: "UPSTREAM_API_ERROR",
          message: `Wispr Flow API returned HTTP ${upstreamRes.status}${errText ? `: ${errText.slice(0, 180)}` : ""}. Falling back to direct Wispr Flow OS dictation or Browser Voice.`,
        },
        { status: 200 },
      );
    }

    const data = (await upstreamRes.json()) as {
      text?: string;
      transcript?: string;
      data?: { text?: string; transcript?: string };
    };

    const transcript = (
      data.text ??
      data.transcript ??
      data.data?.text ??
      data.data?.transcript ??
      ""
    ).trim();

    const voiceCommand = detectWisprVoiceActionCommand(transcript);
    const parsedVisit = parseClinicalVisitTranscript(transcript);
    const guardrailIssues = validatePhysiologicalBounds(parsedVisit);
    const triage = evaluateClinicalTriage(parsedVisit);

    return NextResponse.json(
      {
        ok: true,
        inputSource: "wispr_flow_api",
        transcript,
        voiceCommand,
        parsedVisit,
        guardrailIssues,
        triage,
      },
      { status: 200 },
    );
  } catch (error) {
    const errMessage =
      error instanceof Error ? error.message : "Network request failed";
    return NextResponse.json(
      {
        ok: false,
        errorCode: "UPSTREAM_API_ERROR",
        message: `Could not reach Wispr Flow REST API (${errMessage}). Use Wispr Flow Desktop/Mobile App Dictation or Browser Mic.`,
      },
      { status: 200 },
    );
  }
}
