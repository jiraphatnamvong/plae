import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const GOLDEN_PATH = resolve(__dirname, "../data/golden-test-set.json");
const EVAL_URL = process.env.EVAL_URL ?? "http://127.0.0.1:3099/api/translate";
const PAUSE_MS = 250;
const REQUEST_TIMEOUT_MS = 30_000;

const PREAMBLE_RE = /^(?:translation\s*:|here\s+is\b|sure\b|คำแปล\s*:)/i;
const POLITE_PARTICLE_RE = /(?:ครับ|ค่ะ|นะคะ|นะค่ะ|คะ(?=[\s.,!?;:…)"'”’]|$))/;

function sleep(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

function isWrappedInQuotes(text) {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  return (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith("“") && trimmed.endsWith("”")) ||
    (trimmed.startsWith("‘") && trimmed.endsWith("’"))
  );
}

function formatMeta(testCase) {
  const parts = [testCase.direction, testCase.mode];
  const toneParts = [testCase.spokenTone, testCase.politeEnding].filter(Boolean);
  if (toneParts.length > 0) {
    parts.push(toneParts.join("/"));
  }
  return parts.join(" | ");
}

function formatMultiline(value, indent = "           ") {
  return value.replace(/\r?\n/g, `\n${indent}`);
}

function checkHygiene(testCase, translation) {
  const issues = [];
  const trimmed = translation.trim();

  if (trimmed.length === 0) {
    issues.push("Translation is empty");
    return issues;
  }

  const preambleMatch = trimmed.match(PREAMBLE_RE);
  if (preambleMatch) {
    issues.push(`Unexpected preamble: "${preambleMatch[0]}"`);
  }

  if (!isWrappedInQuotes(testCase.input) && isWrappedInQuotes(trimmed)) {
    issues.push("Output is wrapped in surrounding quotes");
  }

  if (translation.includes("```")) {
    issues.push("Output contains markdown code fences");
  }

  const forbidPoliteParticles =
    testCase.direction === "en-to-th" &&
    (testCase.mode === "written" ||
      (testCase.mode === "spoken" && testCase.spokenTone === "casual"));

  if (forbidPoliteParticles) {
    const particleMatch = trimmed.match(POLITE_PARTICLE_RE);
    if (particleMatch) {
      issues.push(`Forbidden polite particle found: "${particleMatch[0]}"`);
    }
  }

  if (Array.isArray(testCase.mustNotMatch)) {
    for (const pattern of testCase.mustNotMatch) {
      let re;
      try {
        re = new RegExp(pattern, "i");
      } catch (err) {
        issues.push(`Invalid mustNotMatch regex /${pattern}/: ${err.message}`);
        continue;
      }
      const match = trimmed.match(re);
      if (match) {
        issues.push(`Matched mustNotMatch /${pattern}/i: "${match[0]}"`);
      }
    }
  }

  return issues;
}

async function runCase(testCase) {
  const payload = {
    text: testCase.input,
    direction: testCase.direction,
    mode: testCase.mode,
  };
  if (testCase.spokenTone != null) {
    payload.spokenTone = testCase.spokenTone;
  }
  if (testCase.politeEnding != null) {
    payload.politeEnding = testCase.politeEnding;
  }

  const start = performance.now();
  let response;
  let body;
  try {
    response = await fetch(EVAL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const raw = await response.text();
    try {
      body = JSON.parse(raw);
    } catch {
      body = { error: `Non-JSON response: ${raw.slice(0, 200)}` };
    }
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      ok: false,
      latencyMs,
      output: "",
      meta: "",
      issues: [`Request failed: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  const latencyMs = Math.round(performance.now() - start);
  const issues = [];

  if (response.status !== 200) {
    const errorMsg = typeof body?.error === "string" ? body.error : "Unknown error";
    issues.push(`HTTP ${response.status}: ${errorMsg}`);
    return {
      ok: false,
      latencyMs,
      output: "",
      meta: "",
      issues,
    };
  }

  const translation = typeof body?.translation === "string" ? body.translation : "";
  const providerMeta =
    body?.provider || body?.model
      ? [body.provider, body.model].filter(Boolean).join(" / ")
      : "";

  issues.push(...checkHygiene(testCase, translation));

  return {
    ok: issues.length === 0,
    latencyMs,
    output: translation,
    meta: providerMeta,
    issues,
  };
}

async function main() {
  const raw = await readFile(GOLDEN_PATH, "utf8");
  const testCases = JSON.parse(raw);

  if (!Array.isArray(testCases) || testCases.length === 0) {
    throw new Error(`Expected non-empty array in ${GOLDEN_PATH}`);
  }

  console.log(`Evaluating ${testCases.length} golden cases against ${EVAL_URL}\n`);

  let passed = 0;
  let totalLatencyMs = 0;

  for (let i = 0; i < testCases.length; i++) {
    const testCase = testCases[i];
    const result = await runCase(testCase);
    totalLatencyMs += result.latencyMs;
    if (result.ok) passed += 1;

    const status = result.ok ? "PASS" : "FAIL";
    const latencyLabel = result.meta
      ? `${result.latencyMs} ms (${result.meta})`
      : `${result.latencyMs} ms`;

    console.log(`[${status}] ${testCase.id} (${formatMeta(testCase)})`);
    console.log(`  Input:   ${formatMultiline(testCase.input)}`);
    console.log(`  Output:  ${result.output ? formatMultiline(result.output) : "(none)"}`);
    console.log(`  Focus:   ${testCase.focus}`);
    console.log(`  Latency: ${latencyLabel}`);
    if (result.issues.length > 0) {
      console.log("  Issues:");
      for (const issue of result.issues) {
        console.log(`    - ${issue}`);
      }
    }
    console.log("");

    if (i < testCases.length - 1) {
      await sleep(PAUSE_MS);
    }
  }

  const avgLatencyMs = Math.round(totalLatencyMs / testCases.length);
  console.log("─".repeat(60));
  console.log(`Passed: ${passed} / ${testCases.length}`);
  console.log(`Average latency: ${avgLatencyMs} ms`);

  process.exitCode = passed === testCases.length ? 0 : 1;
}

main().catch((err) => {
  console.error(`Eval failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
