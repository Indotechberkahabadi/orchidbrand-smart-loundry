import { ChatMessage } from "./types";

export const AIVENE_MODELS = [
  "hosted/glm-5.3-flash",
  "hosted/deepseek-v4.1-flash",
  "hosted/glm-5.3",
  "hosted/deepseek-v4.1-flash-1017",
];

/**
 * Panggil Aivene AI Gateway (OpenAI-Compatible endpoint)
 */
export async function callAiveneAPI(
  apiKey: string,
  modelName: string,
  systemInstruction: string,
  userMessage: string,
  history: ChatMessage[] = []
): Promise<string> {
  const url = "https://api.aivene.com/v1/chat/completions";

  const messages = [
    { role: "system", content: systemInstruction },
    ...history.slice(-6).map((msg) => ({
      role: msg.role === "assistant" || msg.role === "model" ? "assistant" : "user",
      content: msg.content,
    })),
    { role: "user", content: userMessage },
  ];

  const payload = {
    model: modelName,
    messages,
    temperature: 0.7,
    max_tokens: 2048,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "User-Agent": "CleaniqueApp/1.0",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000), redirect: "error",
  });

  if (!res.ok) {
    throw new Error(`Aivene API error [HTTP ${res.status}]`);
  }

  const json: any = await res.json();
  const choiceMessage = json?.choices?.[0]?.message;
  const text = choiceMessage?.content || choiceMessage?.reasoning;
  if (!text || !String(text).trim()) {
    throw new Error(`Respons kosong dari Aivene (${modelName})`);
  }
  return String(text);
}

/**
 * Helper memanggil Aivene dengan rantai model tercepat lebih dulu
 */
export async function callAiveneWithFallback(
  apiKey: string,
  systemInstruction: string,
  userMessage: string,
  history: ChatMessage[] = []
): Promise<{ text: string; modelName: string }> {
  let lastErr: Error | null = null;

  for (const model of AIVENE_MODELS) {
    try {
      const text = await callAiveneAPI(
        apiKey,
        model,
        systemInstruction,
        userMessage,
        history
      );
      if (text && text.trim()) {
        return {
          text: text.trim(),
          modelName: `aivene/${model}`,
        };
      }
    } catch (err: any) {
      lastErr = err;
      console.warn(`[Aivene Provider] Model ${model} gagal:`, err.message);
    }
  }

  throw lastErr || new Error("Gagal mendapatkan respon dari Aivene Gateway");
}
