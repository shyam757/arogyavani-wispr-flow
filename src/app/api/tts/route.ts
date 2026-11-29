import type { NextRequest } from "next/server";

const MAX_TTS_TEXT_LENGTH = 1200;
const CHUNK_CHAR_LIMIT = 165;

/**
 * Splits longer clinical readback text into natural sentence/clause chunks <= 165 chars
 * so upstream neural TTS endpoints never truncate multi-sentence summaries.
 */
function splitTextIntoTtsChunks(text: string, maxLen: number): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const rawSentences = normalized.split(/(?<=[.!?।,])\s+/u);
  const chunks: string[] = [];
  let current = "";

  for (const piece of rawSentences) {
    if (!piece) continue;
    if (!current) {
      if (piece.length <= maxLen) {
        current = piece;
      } else {
        // Hard-wrap an unusually long clause on whitespace
        const words = piece.split(" ");
        let sub = "";
        for (const w of words) {
          if (sub && sub.length + 1 + w.length > maxLen) {
            chunks.push(sub);
            sub = w;
          } else {
            sub = sub ? `${sub} ${w}` : w;
          }
        }
        if (sub) current = sub;
      }
      continue;
    }

    if (current.length + 1 + piece.length <= maxLen) {
      current = `${current} ${piece}`;
    } else {
      chunks.push(current);
      current = piece;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

async function fetchSingleChunkMp3(
  chunk: string,
  isMalayalam: boolean,
): Promise<Uint8Array> {
  const encoded = encodeURIComponent(chunk);
  const candidateUrls = isMalayalam
    ? [
        `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ml&q=${encoded}`,
      ]
    : [
        `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&tld=co.in&q=${encoded}`,
        `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en-IN&q=${encoded}`,
      ];

  let lastError: Error | null = null;

  for (const url of candidateUrls) {
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Referer: "https://translate.google.com/",
        },
        signal: AbortSignal.timeout(6500),
      });

      if (response.ok) {
        const arrayBuf = await response.arrayBuffer();
        if (arrayBuf.byteLength > 64) {
          return new Uint8Array(arrayBuf);
        }
      }
      lastError = new Error(`TTS upstream returned HTTP ${response.status}`);
    } catch (err) {
      lastError =
        err instanceof Error ? err : new Error("TTS upstream network failure");
    }
  }

  throw lastError ?? new Error("Unable to synthesize TTS chunk");
}

/**
 * Zero-key server TTS proxy (`GET /api/tts?lang=en-IN|ml&text=...`).
 * Synthesizes natural Indian-English female (`tld=co.in`) and Malayalam (`tl=ml`)
 * neural speech without any API key, enabling authentic Malayalam voice readback
 * even on Windows/macOS machines without an OS `ml-IN` voice pack installed.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const { searchParams } = request.nextUrl;
  const rawLang = (searchParams.get("lang") ?? "en-IN").trim().toLowerCase();
  const rawText = (searchParams.get("text") ?? "")
    .trim()
    .slice(0, MAX_TTS_TEXT_LENGTH);

  if (!rawText) {
    return Response.json(
      { ok: false, error: "Query parameter 'text' is required." },
      { status: 400 },
    );
  }

  const isMalayalam = rawLang.startsWith("ml");
  const chunks = splitTextIntoTtsChunks(rawText, CHUNK_CHAR_LIMIT);

  try {
    const buffers: Uint8Array[] = [];
    let totalBytes = 0;

    for (const chunk of chunks) {
      const buf = await fetchSingleChunkMp3(chunk, isMalayalam);
      buffers.push(buf);
      totalBytes += buf.byteLength;
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const buf of buffers) {
      combined.set(buf, offset);
      offset += buf.byteLength;
    }

    return new Response(combined, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(totalBytes),
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return Response.json(
      {
        ok: false,
        fallback: "browser_speech_synthesis",
        message:
          "Cloud neural TTS unreachable (offline); fall back to browser speechSynthesis.",
      },
      { status: 503 },
    );
  }
}
