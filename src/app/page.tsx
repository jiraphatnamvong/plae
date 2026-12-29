"use client";

import { useState, type FormEvent } from "react";
import type { Direction, RegisterMode, TranslateResult } from "@/lib/providers/types";

export default function HomePage() {
  const [direction, setDirection] = useState<Direction>("th-to-en");
  const [mode, setMode] = useState<RegisterMode>("written");
  const [text, setText] = useState("");
  const [result, setResult] = useState<TranslateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      setError("Please enter text to translate.");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed, direction, mode }),
      });

      const data = (await response.json()) as Partial<TranslateResult> & {
        error?: string;
      };

      if (!response.ok) {
        setError(data.error ?? `Request failed (${response.status}).`);
        return;
      }

      if (
        typeof data.translation === "string" &&
        typeof data.provider === "string" &&
        typeof data.model === "string"
      ) {
        setResult({
          translation: data.translation,
          provider: data.provider,
          model: data.model,
        });
      } else {
        setError("Received an unexpected response format from the server.");
      }
    } catch {
      setError("Could not reach /api/translate. Is the server running?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          TH ↔ EN Natural Translator
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Step 1 — Skeleton &amp; API Ping
        </p>
      </header>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="flex flex-wrap gap-4">
          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
            {(
              [
                ["th-to-en", "Thai → English"],
                ["en-to-th", "English → Thai"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setDirection(value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  direction === value
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
            {(
              [
                ["written", "Written"],
                ["spoken", "Spoken"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  mode === value
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="source-text"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Source text
          </label>
          <textarea
            id="source-text"
            rows={5}
            maxLength={3000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              direction === "th-to-en"
                ? "พิมพ์ข้อความภาษาไทยที่นี่..."
                : "Type English text here..."
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
          />
          <p className="mt-1 text-right text-xs text-slate-500">
            {text.length} / 3000
          </p>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Translating..." : "Translate"}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {result && (
        <section className="mt-6 rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <p className="whitespace-pre-wrap text-base leading-relaxed text-slate-900">
            {result.translation}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            {result.provider} · {result.model}
          </p>
        </section>
      )}
    </main>
  );
}
