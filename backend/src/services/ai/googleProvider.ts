import { GoogleGenAI } from "@google/genai";
import type { ChatMessage } from "./types";

const GOOGLE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
] as const;

export async function callGoogleGemini(
  apiKey: string,
  systemInstruction: string,
  userMessage: string,
  history: ChatMessage[] = []
) {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 12000, retryOptions: { attempts: 1 } },
  });

  const contents = [
    ...history.slice(-6).map((msg) => ({
      role: msg.role === "assistant" || msg.role === "model" ? ("model" as const) : ("user" as const),
      parts: [{ text: msg.content }],
    })),
    { role: "user" as const, parts: [{ text: userMessage }] },
  ];

  let lastError: Error | null = null;
  for (const model of GOOGLE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          maxOutputTokens: 1024,
          temperature: 0.35,
        },
      });
      if (response.text?.trim()) {
        return {
          text: response.text.trim(),
          modelName: `google/${model}`,
        };
      }
      lastError = new Error(`Respons kosong dari ${model}`);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError || new Error("Gagal menghubungi Google Gemini");
}
