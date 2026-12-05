import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL =
  process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

let cachedClient: GoogleGenAI | null = null;

/** Server-only Gemini client reading strictly from `process.env.GEMINI_API_KEY`. */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY in server environment");
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

/**
 * Execute a stateless, non-stored (`store: false`) Gemini Interactions API call
 * enforcing structured JSON output and Zod validation.
 */
export async function runStructuredGeminiInteraction<T>(params: {
  systemInstruction: string;
  input: string;
  jsonSchema: Record<string, unknown>;
  zodSchema: { parse: (input: unknown) => T };
  model?: string;
}): Promise<T> {
  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: params.model ?? DEFAULT_GEMINI_MODEL,
    system_instruction: params.systemInstruction,
    input: params.input,
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: params.jsonSchema,
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error("Gemini returned empty structured output");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Gemini returned non-JSON output: ${text.slice(0, 120)}`);
  }

  return params.zodSchema.parse(parsed);
}
