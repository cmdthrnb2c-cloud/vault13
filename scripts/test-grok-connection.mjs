import nextEnv from "@next/env";
import { performance } from "node:perf_hooks";

nextEnv.loadEnvConfig(process.cwd());

const provider = process.env.AI_PROVIDER?.trim() ?? "";
const apiKey = process.env.AI_API_KEY?.trim() ?? "";
const baseUrl = process.env.AI_BASE_URL?.trim() ?? "";
const model = process.env.AI_MODEL?.trim() ?? "";

function safeError(value) {
  return String(value)
    .replaceAll(apiKey, "[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 400);
}

function endpoint() {
  try {
    const url = new URL(baseUrl);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "api.x.ai" ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) return null;

    return `${url.origin}${url.pathname.replace(/\/+$/, "")}/chat/completions`;
  } catch {
    return null;
  }
}

async function main() {
  const missing = [
    ["AI_PROVIDER", provider],
    ["AI_API_KEY", apiKey],
    ["AI_BASE_URL", baseUrl],
    ["AI_MODEL", model],
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length) {
    console.log("HTTP status: not sent");
    console.log(`Missing variables: ${missing.join(", ")}`);
    return;
  }

  const url = endpoint();

  if (!url) {
    console.log("HTTP status: invalid endpoint");
    return;
  }

  const start = performance.now();

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: "Reply with exactly VAULT13_GROK_CONNECTED",
          },
        ],
      }),
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    });

    const responseText = await response.text();
    const elapsed = Math.round(performance.now() - start);

    console.log(`Provider: ${provider}`);
    console.log(`Model: ${model}`);
    console.log(`HTTP status: ${response.status}`);
    console.log(`Response time: ${elapsed} ms`);

    if (!response.ok) {
      let message = "No error detail returned";

      try {
        const payload = JSON.parse(responseText);
        message = payload?.error?.message ??
          payload?.error ??
          payload?.message ??
          message;
      } catch {}

      console.log(`API error: ${safeError(message)}`);
      console.log("Expected response received: no");
      return;
    }

    const payload = JSON.parse(responseText);
    const content = payload?.choices?.[0]?.message?.content;
    const success = typeof content === "string" &&
      content.trim() === "VAULT13_GROK_CONNECTED";

    console.log(`Expected response received: ${success ? "yes" : "no"}`);
  } catch (error) {
    const elapsed = Math.round(performance.now() - start);
    console.log(`Response time: ${elapsed} ms`);
    console.log(`Connection error: ${safeError(error?.message ?? "Unknown error")}`);
    console.log("Expected response received: no");
  }
}

main().catch(() => {
  console.log("Diagnostic failed. No credentials were printed.");
});
