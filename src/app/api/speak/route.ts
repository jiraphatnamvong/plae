import { GoogleGenAI, Modality } from "@google/genai";
import { NextResponse } from "next/server";
import {
  isAbortError,
  isLanguage,
  isRateLimitError,
  sanitizeErrorMessage,
} from "@/lib/api-helpers";
import { GeminiProvider } from "@/lib/providers/gemini";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const DEFAULT_TTS_MODEL = "gemini-3.8-flash-lite-tts";
const DEFAULT_TTS_VOICE = "Charon";
const MAX_TTS_CHARS = 500;
const DEFAULT_PCM_SAMPLE_RATE = 24_000;

function parsePcmSampleRate(mimeType: string): number {
  const match = /rate=(\d+)/i.exec(mimeType);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 8_000 && parsed <= 96_000) {
      return parsed;
    }
  }
  return DEFAULT_PCM_SAMPLE_RATE;
}

function pcmToWavBuffer(
  pcmBytes: Buffer,
  sampleRate: number,
  channels = 1,
  bitsPerSample = 16,
): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBytes.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBytes.length, 40);

  return Buffer.concat([header, pcmBytes]);
}

export async function POST(request: Request): Promise<Response> {
  const rl = checkRateLimit("speak", getClientIp(request), {
    limit: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many audio requests. Please wait ${rl.retryAfterSec}s and try again.`,
        retryAfter: rl.retryAfterSec,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSec) },
      },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object." },
      { status: 400 },
    );
  }

  const { text, lang } = body as Record<string, unknown>;

  if (typeof text !== "string") {
    return NextResponse.json(
      { error: "Field 'text' must be a string." },
      { status: 400 },
    );
  }

  const trimmedText = text.trim();
  if (!trimmedText) {
    return NextResponse.json(
      { error: "Field 'text' cannot be empty." },
      { status: 400 },
    );
  }

  if (trimmedText.length > MAX_TTS_CHARS) {
    return NextResponse.json(
      {
        error: `Field 'text' must be at most ${MAX_TTS_CHARS} characters for AI voice playback.`,
      },
      { status: 400 },
    );
  }

  if (!isLanguage(lang)) {
    return NextResponse.json(
      { error: "Field 'lang' must be 'th' or 'en'." },
      { status: 400 },
    );
  }

  const gemini = new GeminiProvider();
  if (!gemini.isConfigured()) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not configured. Add it to .env.local and restart the dev server.",
      },
      { status: 503 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  const model = process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL;
  const voice = process.env.GEMINI_TTS_VOICE?.trim() || DEFAULT_TTS_VOICE;

  try {
    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    const response = await ai.models.generateContent({
      model,
      contents: trimmedText,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voice,
            },
          },
        },
        abortSignal: request.signal,
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find(
      (part) =>
        typeof part.inlineData?.data === "string" &&
        part.inlineData.data.length > 0,
    );

    if (!audioPart?.inlineData?.data) {
      throw new Error("Gemini returned no audio data.");
    }

    const rawMime = audioPart.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000";
    const rawBuffer = Buffer.from(audioPart.inlineData.data, "base64");
    const isRawPcm =
      /audio\/l16/i.test(rawMime) || /audio\/pcm/i.test(rawMime);

    const outputBuffer = isRawPcm
      ? pcmToWavBuffer(rawBuffer, parsePcmSampleRate(rawMime))
      : rawBuffer;
    const outputMime = isRawPcm ? "audio/wav" : rawMime.split(";")[0].trim();

    return new Response(new Uint8Array(outputBuffer), {
      status: 200,
      headers: {
        "Content-Type": outputMime,
        "Content-Length": String(outputBuffer.length),
        "Cache-Control": "no-store",
        "X-TTS-Model": model,
        "X-TTS-Voice": voice,
      },
    });
  } catch (err) {
    if (request.signal.aborted || isAbortError(err)) {
      return new Response(null, { status: 499 });
    }
    const rateLimited = isRateLimitError(err);
    const rawMessage =
      err instanceof Error ? err.message : "Failed to synthesize speech.";
    const message = sanitizeErrorMessage(rawMessage);
    return NextResponse.json(
      {
        error: rateLimited
          ? "Rate limit exceeded. Please wait a moment and try again."
          : message || "Failed to synthesize speech.",
      },
      rateLimited
        ? { status: 429, headers: { "Retry-After": "15" } }
        : { status: 500 },
    );
  }
}
